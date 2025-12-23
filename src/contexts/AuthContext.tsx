import React, { createContext, useContext, useState, useEffect } from 'react'
import type { ReactNode } from 'react'
import { authService } from '../services/auth.service'
import type { User } from '../services/auth.service'
import toast from 'react-hot-toast'
import { useQueryClient } from 'react-query'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { AUTH_LOGOUT_EVENT } from '../constants'

interface AuthContextType {
  user: User | null
  isAuthenticated: boolean
  isLoading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string, full_name: string, mobile: string) => Promise<void>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

interface AuthProviderProps {
  children: ReactNode
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // Initialize auth state on mount
  useEffect(() => {
    initializeAuth()
  }, [])

  // Listen for storage events to sync logout across tabs
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'auth_token' && e.newValue === null) {
        // Token was removed in another tab - sync logout
        setUser(null)
        queryClient.clear()
        window.dispatchEvent(new Event('lexy:reset-chat'))
      }
    }

    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [queryClient])

  useEffect(() => {
    const handleForcedLogout = () => {
      setUser(null)
      queryClient.clear()
      window.dispatchEvent(new Event('lexy:reset-chat'))
    }
    window.addEventListener(AUTH_LOGOUT_EVENT, handleForcedLogout)
    return () => window.removeEventListener(AUTH_LOGOUT_EVENT, handleForcedLogout)
  }, [queryClient])

  const initializeAuth = async () => {
    setIsLoading(true)
    try {
      if (authService.isAuthenticated()) {
        try { 
          // CRITICAL: Clear ONLY fingerprint data for authenticated users
          // Keep guest_user data (it's now used for Google OAuth users too)
          const { fingerprintAuthService } = await import('../services/fingerprintAuth.service')
          fingerprintAuthService.clearFingerprintUser()
          localStorage.removeItem('fingerprint_user')
          sessionStorage.removeItem('fingerprint_user')
        } catch { 
          console.log('Problem while clearing fingerprint user') 
        }
        
        // Check if we have valid user data
        const storedUser = authService.getUser()
        if (storedUser) {
          setUser(storedUser)
          // CRITICAL FIX: Set user_id as email for authenticated users
          if (storedUser.email) {
            localStorage.setItem('user_id', storedUser.email)
            sessionStorage.setItem('user_id', storedUser.email)
          }
        } else {
          // Fetch from backend if not found locally
          const currentUser = await authService.getCurrentUser()
          setUser(currentUser)
          // CRITICAL FIX: Set user_id as email for authenticated users
          if (currentUser.email) {
            localStorage.setItem('user_id', currentUser.email)
            sessionStorage.setItem('user_id', currentUser.email)
          }
        }
      }
    } catch (error) {
      console.warn('Failed to initialize auth:', error)
      // Clear invalid auth state
      await performSecureLogout()
    } finally {
      setIsLoading(false)
    }
  }

  const performSecureLogout = async (showToast = false) => {
    try {
      // 1. Call backend logout if we have a token
      const token = authService.getToken()
      if (token) {
        await authService.logout()
      }
    } catch (error) {
      console.warn('Backend logout failed:', error)
    } finally {
      // 2. Always clear frontend state regardless of backend response
      setUser(null)

      // 3. Clear all storage
      authService.clearAuth()

      // Clear session storage
      try {
        sessionStorage.removeItem(`guest_synced_${sessionStorage.getItem('user_id')}`)
        sessionStorage.removeItem('user_id')
        sessionStorage.removeItem('session_id')
        sessionStorage.removeItem('guest_user')
      } catch (error) {
        console.warn('Failed to clear session storage:', error)
      }

      // 4. Clear query cache
      queryClient.clear()

      // 5. Reset chat UI
      window.dispatchEvent(new Event('lexy:reset-chat'))

      // 6. Clean URL of any session parameters
      const url = new URL(window.location.href)
      if (url.searchParams.has('session_id')) {
        url.searchParams.delete('session_id')
        window.history.replaceState({}, '', url.toString())
      }

      if (showToast) {
        toast.success('Logged out successfully')
      }

      //7. Taking user to Landing Screen
      window.location.href = '/'
    }
  }

  const login = async (email: string, password: string) => {
    try {
      setIsLoading(true)
      const authResponse = await authService.login({ email, password })

      // Clear ONLY fingerprint data (keep guest_user for authenticated users)
      try {
        const { fingerprintAuthService } = await import('../services/fingerprintAuth.service')
        fingerprintAuthService.clearFingerprintUser()
        localStorage.removeItem('fingerprint_user')
        sessionStorage.removeItem('fingerprint_user')
      } catch (e) {
        console.log('No data to clear')
      }

      setUser(authResponse.user)

      // CRITICAL FIX: Set user_id as email for authenticated users
      localStorage.setItem('user_id', authResponse.user.email)
      sessionStorage.setItem('user_id', authResponse.user.email)

      toast.success('Login successful!')
    } catch (error: any) {
      toast.error(error?.message || 'Login failed')
      throw error
    } finally {
      setIsLoading(false)
    }
  }

  const register = async (email: string, password: string, full_name: string, mobile: string) => {
    try {
      setIsLoading(true)
      await authService.register({ email, password, full_name, mobile })
      toast.success('Registration successful! You can now log in.')
    } catch (error: any) {
      toast.error(error?.message || 'Registration failed')
      throw error
    } finally {
      setIsLoading(false)
    }
  }

  // Unified logout function
  const logout = async () => {
    await performSecureLogout(true)
  }

  const refreshUser = async () => {
    try {
      const currentUser = await authService.getCurrentUser()
      setUser(currentUser)
      // CRITICAL FIX: Set user_id as email for authenticated users
      if (currentUser.email) {
        localStorage.setItem('user_id', currentUser.email)
        sessionStorage.setItem('user_id', currentUser.email)
      }
    } catch (error) {
      console.warn('Failed to refresh user:', error)
      await performSecureLogout()
    }
  }

  const contextValue: AuthContextType = {
    user,
    isAuthenticated: !!user,
    isLoading,
    login,
    register,
    logout,
    refreshUser,
  }

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
}

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

// Enhanced HOC that uses ProtectedRoute
interface WithAuthProps {
  fallback?: ReactNode
  requiredPlan?: string
}

export const withAuth = <P extends object>(
  Component: React.ComponentType<P>,
  options: WithAuthProps = {}
) => {
  return (props: P) => {
    // This now uses ProtectedRoute internally
    return (
      <ProtectedRoute requiredPlan={options.requiredPlan}>
        <Component {...props} />
      </ProtectedRoute>
    )
  }
}