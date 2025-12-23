import api from '../config/api'
import { authService } from './auth.service'
import { guestAuthService } from './guestAuth.service'

const NGROK = { 'ngrok-skip-browser-warning': 'true' }

export interface NewSessionResponse {
  email: string
  session_id: string
  remaining_questions: number
  is_guest: boolean
}

class CommonService {
  /**
   * Create a new session on the backend.
   * Now properly supports both authenticated users and guest users
   * @param emailOrMobile - Can be either an email address or mobile number
   */
  async createNewSession(
    emailOrMobile: string,
    opts: {
      token?: string
      guestHeaders?: Record<string, string>
      timeoutMs?: number
      signal?: AbortSignal
      baseUrl?: string
    } = {}
  ): Promise<NewSessionResponse> {
    const {
      token,
      guestHeaders = {},
      timeoutMs = 15_000,
      signal,
      baseUrl = '/api/v1/auth',
    } = opts

    try {
      // Build headers - the API interceptor will handle auth, but we can pass explicit headers too
      const headers: Record<string, string> = { ...NGROK }
      
      if (token) {
        headers.Authorization = `Bearer ${token}`
        //console.log('🔐 Using explicit Bearer token for session creation')
      } else if (Object.keys(guestHeaders).length > 0) {
        Object.assign(headers, guestHeaders)
        //console.log('👤 Using explicit guest headers for session creation:', guestHeaders)
      }

      //console.log('🆕 Creating new session for:', emailOrMobile)

      // Build request body: send email or mobile based on identifier type
      const isEmail = emailOrMobile.includes('@');
      const requestBody = isEmail
        ? { email: emailOrMobile.toLowerCase().trim() }
        : { mobile: emailOrMobile.trim() };

      const { data } = await api.post<NewSessionResponse>(
        `${baseUrl}/common/new-session`,
        requestBody,
        {
          headers,
          timeout: timeoutMs,
          signal,
        }
      )

      // Validate response shape
      if (
        !data ||
        typeof data.email !== 'string' ||
        typeof data.session_id !== 'string' ||
        typeof data.remaining_questions !== 'number' ||
        typeof data.is_guest !== 'boolean'
      ) {
        console.error('❌ Invalid response from server:', data)
        throw new Error('Invalid response from server.')
      }

      /*console.log('✅ New session created successfully:', {
        email: data.email,
        session_id: data.session_id,
        remaining_questions: data.remaining_questions,
        is_guest: data.is_guest
      })*/

      return data
    } catch (error: any) {
      console.error('❌ Failed to create new session:', error)
      
      if (error.code === 'ERR_NETWORK') {
        throw new Error('Cannot connect to server. Please check your connection.')
      }

      // Enhanced error handling for guest users
      const status = error.response?.status
      const detail = error.response?.data?.detail

      if (status === 403) {
        if (detail?.includes('limit')) {
          throw new Error('Usage limit reached for this account.')
        } else if (detail?.includes('not found')) {
          throw new Error('Guest session expired. Please verify your email again.')
        }
      } else if (status === 401) {
        throw new Error('Authentication failed. Please verify your email again.')
      }

      throw new Error(detail || 'Failed to create new session')
    }
  }

  /**
   * Helper method to get appropriate headers for API calls
   */
  getApiHeaders(): Record<string, string> {
    const headers: Record<string, string> = { ...NGROK }
    
    const isAuthenticated = authService.isAuthenticated()
    const guestUser = guestAuthService.getGuestUser()
    
    if (isAuthenticated) {
      const token = authService.getToken()
      if (token && authService.validateToken()) {
        headers.Authorization = `Bearer ${token}`
      }
    } else if (guestUser?.is_guest) {
      const guestHeaders = guestAuthService.getGuestHeaders()
      Object.assign(headers, guestHeaders)
    }
    
    return headers
  }
}

export const commonService = new CommonService()