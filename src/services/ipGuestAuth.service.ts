import api from '../config/api'

const NGROK = { 'ngrok-skip-browser-warning': 'true' }

export interface IPGuestAuthResponse {
    success: boolean
    session_id: string
    guest_identifier: string
    remaining_questions: number
    is_guest: boolean
}

export interface IPGuestStatus {
    exists: boolean
    guest_identifier?: string
    remaining_questions: number
    questions_used?: number
    created_at?: string
    last_activity?: string
}

export interface IncrementUsageResponse {
    success: boolean
    remaining_questions: number
    questions_used: number
}

class IPGuestAuthService {
    private IP_GUEST_USER_KEY = 'ip_guest_user'

    async createSession(recaptchaToken: string): Promise<IPGuestAuthResponse> {
        try {
            const { data } = await api.post(
                '/api/v1/auth/ip-guest/create-session',
                { recaptcha_token: recaptchaToken },
                { headers: NGROK }
            )

            // Persist the guest user
            this.setIPGuestUser({
                session_id: data.session_id,
                guest_identifier: data.guest_identifier,
                remaining_questions: data.remaining_questions,
                is_guest: true,
            })
            localStorage.setItem('session_id', data.session_id)
            sessionStorage.setItem('session_id', data.session_id)

            return data
        } catch (error: any) {
            if (error.code === 'ERR_NETWORK') {
                throw new Error('Cannot connect to server. Please check your connection.')
            }
            throw new Error(error.response?.data?.detail || 'Failed to create guest session')
        }
    }

    async incrementUsage(guestIdentifier: string, sessionId: string): Promise<IncrementUsageResponse> {
        try {
            const { data } = await api.post(
                '/api/v1/auth/ip-guest/increment-usage',
                { 
                    guest_identifier: guestIdentifier,
                    session_id: sessionId
                },
                { headers: NGROK }
            )

            // Update local state with server response
            const current = this.getIPGuestUser()
            if (current && current.guest_identifier === guestIdentifier) {
                this.updateIPGuestUser({ remaining_questions: data.remaining_questions })
            }
            return data
        } catch (error: any) {
            if (error.response?.status === 404) throw new Error('Guest session not found')
            throw new Error(error.response?.data?.detail || 'Failed to update usage')
        }
    }

    async getGuestStatus(guestIdentifier: string): Promise<IPGuestStatus> {
        const { data } = await api.get(
            `/api/v1/auth/ip-guest/status/${encodeURIComponent(guestIdentifier)}`,
            { headers: NGROK }
        )
        return data
    }

    // Local storage methods
    setIPGuestUser(guest: {
        session_id: string
        guest_identifier: string
        remaining_questions: number
        is_guest: boolean
    }) {
        localStorage.setItem(this.IP_GUEST_USER_KEY, JSON.stringify(guest))
    }

    getIPGuestUser():
        | { session_id: string; guest_identifier: string; remaining_questions: number; is_guest: boolean }
        | null {
        try {
            const raw = localStorage.getItem(this.IP_GUEST_USER_KEY)
            return raw ? JSON.parse(raw) : null
        } catch {
            return null
        }
    }

    updateIPGuestUser(updates: { remaining_questions?: number; session_id?: string }) {
        const cur = this.getIPGuestUser()
        if (!cur) return
        this.setIPGuestUser({ ...cur, ...updates })
    }

    clearIPGuestUser() {
        localStorage.removeItem(this.IP_GUEST_USER_KEY)
        localStorage.removeItem('session_id')
    }

    isIPGuestAuthenticated(): boolean {
        const g = this.getIPGuestUser()
        return !!(g?.is_guest && g?.session_id && g?.guest_identifier)
    }

    canAskQuestion(): boolean {
        const g = this.getIPGuestUser()
        return !g || g.remaining_questions > 0
    }

    getRemainingQuestions(): number {
        return this.getIPGuestUser()?.remaining_questions ?? 3
    }

    getGuestIdentifier(): string | null {
        return this.getIPGuestUser()?.guest_identifier ?? null
    }

    getGuestSessionId(): string | null {
        return this.getIPGuestUser()?.session_id ?? null
    }

    getIPGuestHeaders(): Record<string, string> {
        const g = this.getIPGuestUser()
        return g?.is_guest
            ? { 
                'X-Guest-Identifier': g.guest_identifier, 
                'X-Guest-Session-ID': g.session_id 
              }
            : {}
    }

    // Generate a simple guest identifier based on browser fingerprint
    generateGuestIdentifier(): string {
        // Simple browser fingerprint based on available properties
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        ctx?.fillText('Browser fingerprint', 10, 10)
        const canvasFingerprint = canvas.toDataURL()
        
        const fingerprint = [
            navigator.userAgent,
            navigator.language,
            screen.width + 'x' + screen.height,
            new Date().getTimezoneOffset(),
            canvasFingerprint.slice(-20) // Last 20 chars of canvas fingerprint
        ].join('|')
        
        // Simple hash function
        let hash = 0
        for (let i = 0; i < fingerprint.length; i++) {
            const char = fingerprint.charCodeAt(i)
            hash = ((hash << 5) - hash) + char
            hash = hash & hash // Convert to 32-bit integer
        }
        
        return Math.abs(hash).toString(36).substring(0, 16)
    }
}

export const ipGuestAuthService = new IPGuestAuthService()
