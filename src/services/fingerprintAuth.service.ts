import FingerprintJS from '@fingerprintjs/fingerprintjs'
import api from '../config/api'

const NGROK = { 'ngrok-skip-browser-warning': 'true' }

export interface FingerprintAuthResponse {
    fingerprint_id: string
    session_id: string
    remaining_questions: number
    is_fingerprint: boolean
    access_type: string
    linked_email?: string | null  // If user upgraded to trial
}

export interface FingerprintIncrementUsageResponse {
    success: boolean
    remaining_questions: number
    questions_used: number
}

export interface FingerprintStatus {
    exists: boolean
    fingerprint_id?: string
    remaining_questions: number
    created_at?: string
    last_activity?: string
}

class FingerprintAuthService {
    private FINGERPRINT_USER_KEY = 'fingerprint_user'
    private fpPromise: Promise<any> | null = null
    private authPromise: Promise<FingerprintAuthResponse> | null = null

    constructor() {
        // Initialize FingerprintJS
        this.fpPromise = FingerprintJS.load()
    }

    async getVisitorId(): Promise<string> {
        /**
         * Get browser fingerprint (visitor ID)
         * This is a unique identifier based on browser/device characteristics
         */
        try {
            const fp = await this.fpPromise
            const result = await fp?.get()
            return result?.visitorId || ''
        } catch (error) {
            console.error('Failed to get fingerprint:', error)
            // Fallback to a session-based identifier
            let fallbackId = sessionStorage.getItem('fallback_fingerprint_id')
            if (!fallbackId) {
                fallbackId = 'fallback_' + Math.random().toString(36).substring(2, 15)
                sessionStorage.setItem('fallback_fingerprint_id', fallbackId)
            }
            return fallbackId
        }
    }

    async authenticate(): Promise<FingerprintAuthResponse> {
        /**
         * Authenticate user with fingerprint ID
         * Creates or retrieves fingerprint user session
         * 
         * DEDUPLICATION: If multiple calls happen simultaneously, 
         * they all share the same promise to prevent duplicate API calls
         */
        
        // If authentication is already in progress, return the existing promise
        if (this.authPromise) {
            //console.log('🔄 Fingerprint auth already in progress, reusing existing request')
            return this.authPromise
        }

        // Create new authentication promise
        this.authPromise = (async () => {
            try {
                const fingerprint_id = await this.getVisitorId()
                
                //console.log('🚀 Making fingerprint auth API call:', fingerprint_id.substring(0, 8))
                
                const { data } = await api.post(
                    '/api/v1/auth/fingerprint/auth',
                    { fingerprint_id },
                    { headers: NGROK }
                )

                // Persist the fingerprint user
                const fpUser = {
                    fingerprint_id: data.fingerprint_id,
                    session_id: data.session_id,
                    remaining_questions: data.remaining_questions,
                    is_fingerprint: true,
                    access_type: data.access_type || 'free',
                    linked_email: data.linked_email || null
                }
                
                /*console.log('💾 Storing fingerprint user:', {
                    fingerprint_id: fpUser.fingerprint_id.substring(0, 8),
                    has_linked_email: !!fpUser.linked_email,
                    linked_email: fpUser.linked_email
                })*/
                
                this.setFingerprintUser(fpUser)

                // Store in session storage for immediate use
                sessionStorage.setItem('session_id', data.session_id)
                sessionStorage.setItem('user_id', data.fingerprint_id)
                localStorage.setItem('session_id', data.session_id)
                localStorage.setItem('user_id', data.fingerprint_id)

                return data
            } catch (error: any) {
                if (error.code === 'ERR_NETWORK') {
                    throw new Error('Cannot connect to server. Please check your connection.')
                }
                throw new Error(error.response?.data?.detail || 'Failed to authenticate with fingerprint')
            } finally {
                // Clear the promise after completion (success or failure)
                // This allows a new authentication attempt if needed
                this.authPromise = null
            }
        })()

        return this.authPromise
    }

    /**
     * Create a NEW session for fingerprint user (for "New Session" button)
     * This will generate a new session_id and check usage limits
     */
    async createNewSession(): Promise<FingerprintAuthResponse> {
        const fingerprint_id = await this.getVisitorId()
        
        //console.log('🆕 Creating new session for fingerprint user:', fingerprint_id.substring(0, 8))
        
        const { data } = await api.post(
            '/api/v1/auth/fingerprint/new-session',
            { fingerprint_id },
            { headers: NGROK }
        )

        // Update stored fingerprint user with new session
        const fpUser = {
            fingerprint_id: data.fingerprint_id,
            session_id: data.session_id,
            remaining_questions: data.remaining_questions,
            is_fingerprint: true,
            access_type: data.access_type || 'free',
            linked_email: data.linked_email || null
        }
        
        /*console.log('💾 Storing new session:', {
            fingerprint_id: fpUser.fingerprint_id.substring(0, 8),
            session_id: fpUser.session_id.substring(0, 8),
            has_linked_email: !!fpUser.linked_email
        })*/
        
        this.setFingerprintUser(fpUser)

        // Update session storage
        sessionStorage.setItem('session_id', data.session_id)
        sessionStorage.setItem('user_id', data.fingerprint_id)
        localStorage.setItem('session_id', data.session_id)
        localStorage.setItem('user_id', data.fingerprint_id)

        //console.log('✅ New session created:', data.session_id.substring(0, 8))
        return data
    }

    async incrementUsage(): Promise<FingerprintIncrementUsageResponse> {
        try {
            const fingerprint_id = await this.getVisitorId()
            
            const { data } = await api.post(
                '/api/v1/auth/fingerprint/increment-usage',
                { fingerprint_id },
                { headers: NGROK }
            )

            // Update local state
            const current = this.getFingerprintUser()
            if (current && current.fingerprint_id === fingerprint_id) {
                this.updateFingerprintUser({ remaining_questions: data.remaining_questions })
            }
            
            return data
        } catch (error: any) {
            if (error.response?.status === 404) {
                throw new Error('Fingerprint session not found')
            }
            throw new Error(error.response?.data?.detail || 'Failed to update usage')
        }
    }

    async getStatus(fingerprint_id: string): Promise<FingerprintStatus> {
        const { data } = await api.get(
            `/api/v1/auth/fingerprint/status/${encodeURIComponent(fingerprint_id)}`,
            { headers: NGROK }
        )
        return data
    }

    async upgradeToTrial(email: string): Promise<void> {
        /**
         * Link fingerprint ID to email when user upgrades to trial
         * This enables session history merging
         */
        try {
            const fingerprint_id = await this.getVisitorId()
            
            await api.post(
                '/api/v1/auth/fingerprint/upgrade-to-trial',
                { fingerprint_id, email: email.toLowerCase() },
                { headers: NGROK }
            )
        } catch (error: any) {
            throw new Error(error.response?.data?.detail || 'Failed to upgrade to trial')
        }
    }

    // ---------- Local storage management ----------
    setFingerprintUser(user: {
        fingerprint_id: string
        session_id: string
        remaining_questions: number
        is_fingerprint: boolean
        access_type: string
        linked_email?: string | null
    }) {
        const userData = JSON.stringify(user)
        // ✅ ALWAYS update BOTH localStorage AND sessionStorage
        localStorage.setItem(this.FINGERPRINT_USER_KEY, userData)
        sessionStorage.setItem(this.FINGERPRINT_USER_KEY, userData)
        
        /*console.log('💾 Synced fingerprint_user to both storages:', {
            fingerprint_id: user.fingerprint_id.substring(0, 8),
            session_id: user.session_id.substring(0, 8),
            remaining_questions: user.remaining_questions
        })*/
    }

    getFingerprintUser(): {
        fingerprint_id: string
        session_id: string
        remaining_questions: number
        is_fingerprint: boolean
        access_type: string
        linked_email?: string | null
    } | null {
        try {
            const raw = localStorage.getItem(this.FINGERPRINT_USER_KEY)
            return raw ? JSON.parse(raw) : null
        } catch {
            return null
        }
    }

    updateFingerprintUser(updates: {
        remaining_questions?: number
        session_id?: string
        access_type?: string
        linked_email?: string | null
    }) {
        const cur = this.getFingerprintUser()
        if (!cur) return
        
        // This will automatically sync to both localStorage AND sessionStorage
        this.setFingerprintUser({ ...cur, ...updates })
        
        if (updates.remaining_questions !== undefined) {
            //console.log('🔄 Updated remaining_questions:', updates.remaining_questions)
        }
    }

    clearFingerprintUser() {
        // ✅ ALWAYS clear from BOTH localStorage AND sessionStorage
        localStorage.removeItem(this.FINGERPRINT_USER_KEY)
        sessionStorage.removeItem(this.FINGERPRINT_USER_KEY)
        sessionStorage.removeItem('fallback_fingerprint_id')
        //console.log('🧹 Cleared fingerprint_user from both storages')
    }

    isFingerprintAuthenticated(): boolean {
        const fp = this.getFingerprintUser()
        return !!(fp?.is_fingerprint && fp?.session_id)
    }

    canAskQuestion(): boolean {
        const fp = this.getFingerprintUser()
        if (!fp) return true
        return fp.remaining_questions > 0
    }

    getRemainingQuestions(): number {
        return this.getFingerprintUser()?.remaining_questions ?? 3
    }

    getFingerprintId(): string | null {
        return this.getFingerprintUser()?.fingerprint_id ?? null
    }

    getFingerprintSessionId(): string | null {
        return this.getFingerprintUser()?.session_id ?? null
    }

    getFingerprintHeaders(): Record<string, string> {
        const fp = this.getFingerprintUser()
        return fp?.is_fingerprint
            ? {
                'X-Fingerprint-ID': fp.fingerprint_id,
                'X-Fingerprint-Session-ID': fp.session_id
              }
            : {}
    }
}

export const fingerprintAuthService = new FingerprintAuthService()

