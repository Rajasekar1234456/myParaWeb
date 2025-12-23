import api from '../config/api'

export interface LoginRequest {
  email: string
  password: string
}

export interface RegisterRequest {
  email: string
  password: string
  full_name: string
  mobile: string
}

export interface AuthResponse {
  access_token: string
  token_type: string
  user: User
  // Guest user fields (for Google OAuth)
  session_id?: string
  remaining_questions?: number
  access_type?: string
  trial_expires_at?: string
  usage_limit?: number
}

export interface User {
  id: string
  email: string
  full_name: string
  mobile: string
  subscription: {
    plan: string
    status: string
    current_period_end?: string
  }
  created_at: string
  is_active: boolean
}

class AuthService {
  private TOKEN_KEY = 'auth_token'
  private USER_KEY = 'auth_user'

  async login(credentials: LoginRequest): Promise<AuthResponse> {
    try {
      //console.log('🔐 Attempting login with:', { email: credentials.email })
      
      const response = await api.post('/api/v1/auth/login', credentials)
      //console.log('✅ Login response received')
      
      const authData = response.data

      // Store authentication data securely
      this.setToken(authData.access_token)
      this.setUser(authData.user)

      return authData
    } catch (error: any) {
      console.error('❌ Login error:', error)
      
      // Clear any stale auth data on login failure
      this.clearAuth()
      
      throw new Error(error.response?.data?.detail || 'Login failed')
    }
  }

  async register(userData: RegisterRequest): Promise<any> {
    try {
      /*console.log('🆕 Attempting registration with:', { 
        email: userData.email, 
        full_name: userData.full_name,
        mobile: userData.mobile 
      })*/
      
      const response = await api.post('/api/v1/auth/register', userData)
      //console.log('✅ Registration successful')
      
      return response.data
    } catch (error: any) {
      //console.error('❌ Registration error:', error)
      
      if (error.code === 'ERR_NETWORK') {
        throw new Error('Cannot connect to server. Please check if the backend is running.')
      }
      
      throw new Error(error.response?.data?.detail || 'Registration failed')
    }
  }

  async googleAuth(credential: string): Promise<AuthResponse> {
    try {
      //console.log('🔐 Attempting Google OAuth...')
      
      const response = await api.post('/api/v1/auth/google', {
        credential
      })
      
      //console.log('✅ Google OAuth successful')
      
      const authData = response.data

      // Store authentication data securely
      this.setToken(authData.access_token)
      this.setUser(authData.user)

      return authData
    } catch (error: any) {
      console.error('❌ Google OAuth error:', error)
      
      // Clear any stale auth data on failure
      this.clearAuth()
      
      // Extract error message with better handling
      let errorMessage = 'Google sign-in failed'
      
      if (error.response?.data?.detail) {
        errorMessage = error.response.data.detail
      } else if (error.message) {
        errorMessage = error.message
      }
      
      // Check for specific error types
      if (errorMessage.includes('invalid_id') || 
          errorMessage.includes('Invalid client ID') ||
          errorMessage.includes('Invalid Google client ID')) {
        errorMessage = 'Google sign-in configuration error. Please contact support.'
      }
      
      throw new Error(errorMessage)
    }
  }

  async logout(): Promise<void> {
    try {
      const token = this.getToken()
      if (token) {
        //console.log('🚪 Sending logout request to backend')
        await api.post('/api/v1/auth/logout', {}, {
          headers: { Authorization: `Bearer ${token}` }
        })
        //console.log('✅ Backend logout successful')
      }
    } catch (error) {
      //console.warn('⚠️ Backend logout failed:', error)
    } finally {
      this.performCompleteLogout()
    }
  }

  private performCompleteLogout(): void {
    //console.log('🧹 Performing complete logout cleanup')
    
    // 1. Clear localStorage
    this.clearAuth()
    
    // 2. Clear sessionStorage 
    try {
      sessionStorage.clear()
      localStorage.clear()
    } catch (error) {
      console.warn('Failed to clear sessionStorage:', error)
    }
    
    // 3. Clear any cookies (if you use them)
    try {
      document.cookie.split(";").forEach(cookie => {
        const eqPos = cookie.indexOf("=")
        const name = eqPos > -1 ? cookie.substr(0, eqPos).trim() : cookie.trim()
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;domain=${window.location.hostname}`
      })
    } catch (error) {
      console.warn('Failed to clear cookies:', error)
    }
    
    // 4. Clean URL parameters
    try {
      const url = new URL(window.location.href)
      const paramsToRemove = ['session_id', 'user_id', 'token', 'auth']
      let urlChanged = false
      
      paramsToRemove.forEach(param => {
        if (url.searchParams.has(param)) {
          url.searchParams.delete(param)
          urlChanged = true
        }
      })
      
      if (urlChanged) {
        window.history.replaceState({}, '', url.toString())
      }
    } catch (error) {
      console.warn('Failed to clean URL:', error)
    }
    
    //console.log('✅ Complete logout cleanup finished')
  }

  async getCurrentUser(): Promise<User> {
    try {
      const token = this.getToken()
      if (!token) {
        throw new Error('No authentication token')
      }

      //console.log('👤 Fetching current user')
      const response = await api.get('/api/v1/auth/me', {
        headers: { Authorization: `Bearer ${token}` }
      })

      const user = response.data
      this.setUser(user)
      //console.log('✅ Current user fetched')
      return user
    } catch (error: any) {
      console.error('❌ Get current user error:', error)
      
      if (error.response?.status === 401) {
        //console.log('🚨 Token invalid, performing logout')
        this.performCompleteLogout()
      }
      throw new Error(error.response?.data?.detail || 'Failed to get user')
    }
  }

  async refreshToken(): Promise<string> {
    try {
      const token = this.getToken()
      if (!token) {
        throw new Error('No token to refresh')
      }

      //console.log('🔄 Refreshing token')
      const response = await api.post('/api/v1/auth/refresh', {}, {
        headers: { Authorization: `Bearer ${token}` }
      })

      const newToken = response.data.access_token
      this.setToken(newToken)
      //console.log('✅ Token refreshed')
      return newToken
    } catch (error: any) {
      //console.error('❌ Token refresh error:', error)
      this.performCompleteLogout()
      throw new Error(error.response?.data?.detail || 'Token refresh failed')
    }
  }

  setToken(token: string): void {
    localStorage.setItem(this.TOKEN_KEY, token)
  }

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY)
  }

  setUser(user: User): void {
    localStorage.setItem(this.USER_KEY, JSON.stringify(user))
  }

  getUser(): User | null {
    try {
      const userData = localStorage.getItem(this.USER_KEY)
      return userData ? JSON.parse(userData) : null
    } catch (error) {
      console.warn('Failed to parse user data:', error)
      return null
    }
  }

  isAuthenticated(): boolean {
    const token = this.getToken()
    const user = this.getUser()
    return !!(token && user && this.validateToken())
  }

  clearAuth(): void {
    localStorage.removeItem(this.TOKEN_KEY)
    localStorage.removeItem(this.USER_KEY)
    //console.log('🗑️ Auth data cleared from localStorage')
  }

  validateToken(): boolean {
    try {
      const token = this.getToken()
      if (!token) return false
      
      // Basic JWT validation (you can enhance this)
      const payload = JSON.parse(atob(token.split('.')[1]))
      const exp = payload.exp * 1000 // Convert to milliseconds
      
      return Date.now() < exp
    } catch (error) {
      console.warn('Token validation failed:', error)
      return false
    }
  }

  // Simplified setup - no interceptors here since they're in api.ts
  setupInterceptors(): void {
    //console.log('🔧 Auth service initialized')
    // Note: Interceptors are now handled in api.ts for better separation of concerns
  }
}

export const authService = new AuthService()
authService.setupInterceptors()