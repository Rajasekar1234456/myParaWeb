import api from '../config/api'

const NGROK = { 'ngrok-skip-browser-warning': 'true' }

export interface GuestUserInventoryRequest{ 
    iden?: string
    access_type?: string  // "free" or "trial"
}
export interface VerifyOTPRequest { email: string; otp: string }

export interface GuestAuthResponse {
    email: string
    session_id: string
    remaining_questions: number
    is_guest: boolean
    access_type?: string
    trial_expires_at?: string
    usage_limit?: number
}

export interface GuestStatus {
    exists: boolean
    email?: string
    remaining_questions: number
    created_at?: string
    last_activity?: string
    access_type?: string
    trial_expires_at?: string
    usage_limit?: number
    questions_used?: number
}

export interface IncrementUsageResponse {
    success: boolean
    remaining_questions: number
    questions_used: number
}

class GuestAuthService {
    private GUEST_USER_KEY = 'guest_user'
    private statusPromise: Promise<GuestStatus> | null = null  // Deduplication for getGuestStatus

    async guestUserInventory(emailOrMobile: string, accessType: string = 'free'): Promise<{ success: boolean; message: string; existing_trial_user?: boolean }> {
        try {
            // Detect if input is email or mobile (email contains @, mobile doesn't)
            const isEmail = emailOrMobile.includes('@');
            const payload = isEmail 
                ? { email: emailOrMobile.toLowerCase(), access_type: accessType }
                : { mobile: emailOrMobile.trim(), access_type: accessType };
            
            const { data } = await api.post(
                '/api/v1/auth/guest/inventory',
                payload,
                { headers: NGROK }
            )
            return data
        } catch (error: any) {
            if (error.code === 'ERR_NETWORK') {
                throw new Error('Cannot connect to server. Please check your connection.')
            }
            // Check for trial expired error
            if (error.response?.data?.detail?.includes('trial has ended')) {
                throw new Error('TRIAL_ENDED')
            }
            throw new Error(error.response?.data?.detail || 'Failed to initialize guest user')
        }
    }

    async operateInventory(primaryIdentifier: string, _otp: string, email?: string | null, mobile?: string | null, subscriptionData?: { uuid: string; start_time: string; end_time: string } | null): Promise<GuestAuthResponse> {
        try {
            // NOTE: OTP is verified by V2 API (/v2/auth/attach) before this is called
            // This endpoint only operates on guest user inventory (create/update)
            // OTP parameter is kept for backward compatibility but not sent to backend
            
            // CRITICAL: Always prefer email as primary identifier if available
            // Build payload: if email is provided, use it; otherwise use mobile or primaryIdentifier
            let payload: { email?: string; mobile?: string; uuid?: string; trial_starts_at?: string; trial_expires_at?: string };
            
            if (email) {
                // Email is available (from /me response or original input) - use as primary
                payload = { email: email.toLowerCase() };
                // If mobile is also available, include it (for storing both)
                if (mobile) {
                    payload.mobile = mobile.trim();
                }
            } else if (mobile) {
                // Only mobile available
                payload = { mobile: mobile.trim() };
            } else {
                // Fallback to primaryIdentifier (shouldn't happen but safety check)
                const isEmail = primaryIdentifier.includes('@');
                payload = isEmail
                    ? { email: primaryIdentifier.toLowerCase() }
                    : { mobile: primaryIdentifier.trim() };
            }
            
            // Add subscription data if available
            if (subscriptionData) {
                payload.uuid = subscriptionData.uuid;
                payload.trial_starts_at = subscriptionData.start_time;
                payload.trial_expires_at = subscriptionData.end_time;
            }
            
            const { data } = await api.post(
                '/api/v1/auth/guest/inventory',
                payload,
                { headers: NGROK }
            )

            // CRITICAL: Always use email as user_id if available, otherwise use mobile
            const userId = data.email || email || mobile || primaryIdentifier;
            
            // Persist the guest (always use email as primary identifier)
            this.setGuestUser({
                email: userId, // Store email/mobile in email field for backward compatibility
                session_id: data.session_id,
                remaining_questions: data.remaining_questions,
                is_guest: true,
                access_type: data.access_type,
                trial_expires_at: data.trial_expires_at,
                usage_limit: data.usage_limit
            })
            localStorage.setItem('session_id', data.session_id)
            sessionStorage.setItem('session_id', data.session_id)

            // CRITICAL: Always use email as user_id when available
            localStorage.setItem('user_id', userId)
            sessionStorage.setItem('user_id', userId)

            return data
        } catch (error: any) {
            if (error.code === 'ERR_NETWORK') {
                throw new Error('Cannot connect to server. Please check your connection.')
            }
            throw new Error(error.response?.data?.detail || 'Invalid verification code')
        }
    }

    async incrementUsage(emailOrMobile: string): Promise<IncrementUsageResponse> {
        try {
            // Build request body: send email or mobile based on identifier type
            const isEmail = emailOrMobile.includes('@');
            const requestBody = isEmail
                ? { email: emailOrMobile.toLowerCase().trim() }
                : { mobile: emailOrMobile.trim() };

            const { data } = await api.post(
                '/api/v1/auth/guest/increment-usage',
                requestBody,
                { headers: NGROK }
            )

            // reflect server value locally
            const current = this.getGuestUser()
            if (current) {
                const currentIdentifier = current.email || '';
                const isCurrentEmail = currentIdentifier.includes('@');
                const matches = isCurrentEmail 
                    ? currentIdentifier.toLowerCase() === emailOrMobile.toLowerCase()
                    : currentIdentifier === emailOrMobile.trim();
                
                if (matches) {
                    this.updateGuestUser({ remaining_questions: data.remaining_questions })
                }
            }
            return data
        } catch (error: any) {
            // Check for trial expired error
            if (error.response?.data?.detail === 'TRIAL_EXPIRED') {
                throw new Error('TRIAL_EXPIRED')
            }
            if (error.response?.status === 404) throw new Error('Guest session not found')
            throw new Error(error.response?.data?.detail || 'Failed to update usage')
        }
    }

    async getGuestStatus(email: string): Promise<GuestStatus> {
        // ✅ REQUEST DEDUPLICATION: If already fetching, return existing promise
        if (this.statusPromise) {
            //console.log('🔄 Deduplicating getGuestStatus call for:', email)
            return this.statusPromise
        }

        //console.log('📡 Fetching guest status from database for:', email)
        this.statusPromise = api.get(
            `/api/v1/auth/guest/status/${encodeURIComponent(email)}`,
            { headers: NGROK }
        ).then(response => {
            this.statusPromise = null  // Clear after completion
            return response.data
        }).catch(error => {
            this.statusPromise = null  // Clear on error too
            throw error
        })

        return this.statusPromise
    }

    // ---------- local (localStorage) + sessionStorage ----------
    setGuestUser(guest: {
        email: string; session_id: string; remaining_questions: number; is_guest: boolean;
        access_type?: string; trial_expires_at?: string; usage_limit?: number
    }) {
        const userData = JSON.stringify(guest)
        // ✅ Store in BOTH localStorage and sessionStorage
        localStorage.setItem(this.GUEST_USER_KEY, userData)
        sessionStorage.setItem(this.GUEST_USER_KEY, userData)
        /*console.log('💾 Synced guest_user to both storages:', {
            email: guest.email,
            session_id: guest.session_id.substring(0, 8),
            remaining_questions: guest.remaining_questions,
            access_type: guest.access_type
        })*/
    }

    getGuestUser():
        | { email: string; session_id: string; remaining_questions: number; is_guest: boolean;
            access_type?: string; trial_expires_at?: string; usage_limit?: number }
        | null {
        try {
            // ✅ Try localStorage first, then sessionStorage
            const raw = localStorage.getItem(this.GUEST_USER_KEY) || sessionStorage.getItem(this.GUEST_USER_KEY)
            return raw ? JSON.parse(raw) : null
        } catch {
            return null
        }
    }

    updateGuestUser(updates: { remaining_questions?: number; session_id?: string; access_type?: string; trial_expires_at?: string; usage_limit?: number }) {
        const cur = this.getGuestUser()
        if (!cur) return
        this.setGuestUser({ ...cur, ...updates })  // This now syncs to both storages
        if (updates.remaining_questions !== undefined) {
            //console.log('🔄 Updated remaining_questions in both storages:', updates.remaining_questions)
        }
    }

    clearGuestUser() {
        // Get email before clearing to remove sync flag
        const guestUser = this.getGuestUser()
        const email = guestUser?.email
        
        // ✅ Clear from BOTH localStorage and sessionStorage
        localStorage.removeItem(this.GUEST_USER_KEY)
        localStorage.removeItem('session_id')
        localStorage.removeItem('user_id')
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')

        sessionStorage.removeItem(this.GUEST_USER_KEY)
        sessionStorage.removeItem(`guest_synced_${sessionStorage.getItem('user_id')}`)
        sessionStorage.removeItem('session_id')
        sessionStorage.removeItem('user_id')
        
        // Clear sync flag
        if (email) {
            sessionStorage.removeItem(`guest_synced_${email}`)
        }
        
        //console.log('🧹 Cleared guest_user from both storages')
    }

    isGuestAuthenticated(): boolean {
        const g = this.getGuestUser()
        return !!(g?.is_guest && g?.session_id)
    }

    canAskQuestion(): boolean {
        const g = this.getGuestUser()
        if (!g) return true
        
        // Check trial expiry
        if (g.access_type === 'trial' && g.trial_expires_at) {
            const expiryDate = new Date(g.trial_expires_at)
            if (new Date() > expiryDate) {
                return false
            }
            return true  // Trial users have unlimited questions during trial
        }
        
        // Free users check remaining questions
        return g.remaining_questions > 0
    }
    
    isTrialExpired(): boolean {
        const g = this.getGuestUser()
        if (!g || g.access_type !== 'trial' || !g.trial_expires_at) {
            /*console.log('⏰ isTrialExpired - early return false:', {
                hasGuest: !!g,
                accessType: g?.access_type,
                hasExpiry: !!g?.trial_expires_at
            })*/
            return false
        }
        
        const expiryDate = new Date(g.trial_expires_at)
        const now = new Date()
        const isExpired = now > expiryDate
        
        /*console.log('⏰ isTrialExpired - detailed check:', {
            trial_expires_at: g.trial_expires_at,
            expiryDate: expiryDate.toISOString(),
            now: now.toISOString(),
            isExpired
        })*/
        
        return isExpired
    }
    
    getTrialDaysRemaining(): number {
        const g = this.getGuestUser()
        if (!g || g.access_type !== 'trial' || !g.trial_expires_at) return 0
        
        const expiryDate = new Date(g.trial_expires_at)
        const now = new Date()
        const diffTime = expiryDate.getTime() - now.getTime()
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
        return Math.max(0, diffDays)
    }

    getRemainingQuestions(): number {
        return this.getGuestUser()?.remaining_questions ?? 3
    }

    getGuestEmail(): string | null {
        return this.getGuestUser()?.email ?? null
    }

    getGuestSessionId(): string | null {
        return this.getGuestUser()?.session_id ?? null
    }

    getGuestHeaders(): Record<string, string> {
        const g = this.getGuestUser()
        return g?.is_guest
            ? { 'X-Guest-Email': g.email, 'X-Guest-Session-ID': g.session_id }
            : {}
    }

    // Validation helpers
    validateEmail(email: string): boolean {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    }

    validateOTP(otp: string): boolean {
        // OTP must be exactly 6 characters containing only capital letters and numbers
        return /^[A-Z0-9]{6}$/.test(otp.trim().toUpperCase())
    }
}

export const guestAuthService = new GuestAuthService()
