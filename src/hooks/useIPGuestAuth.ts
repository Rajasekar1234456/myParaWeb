import { useState, useEffect, useCallback } from 'react'
import { ipGuestAuthService } from '../services/ipGuestAuth.service'
import type { IPGuestAuthResponse } from '../services/ipGuestAuth.service'

interface IPGuestUser {
  session_id: string
  guest_identifier: string
  remaining_questions: number
  is_guest: boolean
}

export const useIPGuestAuth = () => {
  const [ipGuestUser, setIPGuestUser] = useState<IPGuestUser | null>(null)
  const [loading, setLoading] = useState(false)

  // Initialize IP guest user from storage
  useEffect(() => {
    const storedGuest = ipGuestAuthService.getIPGuestUser()
    if (storedGuest) {
      setIPGuestUser(storedGuest)
    }
  }, [])

  const updateIPGuestUser = useCallback((updates: Partial<IPGuestUser> | IPGuestAuthResponse) => {
    // Handle both partial updates and full IPGuestAuthResponse
    if ('session_id' in updates && 'guest_identifier' in updates) {
      // Full response - set entire user with proper defaults
      const newUser: IPGuestUser = {
        session_id: updates.session_id || '',
        guest_identifier: updates.guest_identifier || '',
        remaining_questions: updates.remaining_questions ?? 3,
        is_guest: updates.is_guest ?? true,
      }
      setIPGuestUser(newUser)
      ipGuestAuthService.setIPGuestUser(newUser)
    } else {
      // Partial update
      setIPGuestUser(prev => {
        if (!prev) return null
        const updated = { ...prev, ...updates }
        ipGuestAuthService.updateIPGuestUser(updates)
        return updated
      })
    }
  }, [])

  const createSession = useCallback(async (recaptchaToken: string) => {
    setLoading(true)
    try {
      const response = await ipGuestAuthService.createSession(recaptchaToken)
      updateIPGuestUser(response)
      
      // Store session info in storage
      sessionStorage.setItem('session_id', response.session_id)
      localStorage.setItem('session_id', response.session_id)
      
      return response
    } catch (error) {
      console.error('❌ Failed to create IP guest session:', error)
      throw error
    } finally {
      setLoading(false)
    }
  }, [updateIPGuestUser])

  const incrementUsage = useCallback(async () => {
    if (!ipGuestUser?.guest_identifier || !ipGuestUser?.session_id) {
      console.warn('⚠️ Cannot increment usage - no guest identifier or session')
      return
    }

    setLoading(true)
    try {
      const result = await ipGuestAuthService.incrementUsage(
        ipGuestUser.guest_identifier, 
        ipGuestUser.session_id
      )
      
      // Update local state with server response
      updateIPGuestUser({ remaining_questions: result.remaining_questions })
      
      return result
    } catch (error: any) {
      console.error('❌ Failed to increment usage:', error)
      
      // Handle specific error cases
      if (error.message?.includes('not found')) {
        clearIPGuestUser()
      }
      
      throw error
    } finally {
      setLoading(false)
    }
  }, [ipGuestUser?.guest_identifier, ipGuestUser?.session_id, updateIPGuestUser])

  const clearIPGuestUser = useCallback(() => {
    setIPGuestUser(null)
    ipGuestAuthService.clearIPGuestUser()
  }, [])

  const getIPGuestHeaders = useCallback((): Record<string, string> => {
    return ipGuestAuthService.getIPGuestHeaders()
  }, [])

  const validateIPGuestSession = useCallback((): boolean => {
    if (!ipGuestUser) return false
    
    const hasValidData = !!(
      ipGuestUser.guest_identifier &&
      ipGuestUser.session_id &&
      ipGuestUser.is_guest
    )
    
    return hasValidData
  }, [ipGuestUser])

  const generateGuestIdentifier = useCallback((): string => {
    return ipGuestAuthService.generateGuestIdentifier()
  }, [])

  // Computed properties
  const isIPGuest = !!ipGuestUser?.is_guest
  const canAskQuestion = !ipGuestUser || ipGuestUser.remaining_questions > 0
  const remainingQuestions = ipGuestUser?.remaining_questions ?? 3

  return {
    ipGuestUser,
    loading,
    isIPGuest,
    canAskQuestion,
    remainingQuestions,
    updateIPGuestUser,
    incrementUsage,
    clearIPGuestUser,
    createSession,
    getIPGuestHeaders,
    validateIPGuestSession,
    generateGuestIdentifier,
  }
}
