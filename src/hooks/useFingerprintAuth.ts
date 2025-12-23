import { useState, useEffect, useCallback } from 'react'
import { fingerprintAuthService } from '../services/fingerprintAuth.service'
import type { FingerprintAuthResponse } from '../services/fingerprintAuth.service'

interface FingerprintUser {
  fingerprint_id: string
  session_id: string
  remaining_questions: number
  is_fingerprint: boolean
  access_type: string
}

export const useFingerprintAuth = () => {
  const [fingerprintUser, setFingerprintUser] = useState<FingerprintUser | null>(null)
  const [loading, setLoading] = useState(true)

  // Initialize fingerprint user from storage
  useEffect(() => {
    const loadFingerprintUser = () => {
      const storedFingerprint = fingerprintAuthService.getFingerprintUser()
      if (storedFingerprint) {
        setFingerprintUser(storedFingerprint)
        
        // Restore sessionStorage from localStorage if missing
        if (storedFingerprint.session_id && !sessionStorage.getItem('session_id')) {
          sessionStorage.setItem('session_id', storedFingerprint.session_id)
        }
        if (storedFingerprint.fingerprint_id && !sessionStorage.getItem('user_id')) {
          sessionStorage.setItem('user_id', storedFingerprint.fingerprint_id)
        }
        
        // Also sync from raw localStorage keys if fingerprint_user data doesn't have them
        const lsSessionId = localStorage.getItem('session_id')
        const lsUserId = localStorage.getItem('user_id')
        if (lsSessionId && !sessionStorage.getItem('session_id')) {
          sessionStorage.setItem('session_id', lsSessionId)
        }
        if (lsUserId && !sessionStorage.getItem('user_id')) {
          sessionStorage.setItem('user_id', lsUserId)
        }
      }
      setLoading(false)
    }
    
    // Load immediately
    loadFingerprintUser()
    
    // Listen for storage events (from other tabs)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'fingerprint_user') {
        setTimeout(() => {
          loadFingerprintUser()
        }, 0)
      }
    }
    
    // Listen for custom events (from same tab)
    const handleFingerprintUserUpdate = (e: Event) => {
      setTimeout(() => {
        loadFingerprintUser()
      }, 0)
    }
    
    window.addEventListener('storage', handleStorageChange)
    window.addEventListener('fingerprintUserUpdated', handleFingerprintUserUpdate as EventListener)
    
    return () => {
      window.removeEventListener('storage', handleStorageChange)
      window.removeEventListener('fingerprintUserUpdated', handleFingerprintUserUpdate as EventListener)
    }
  }, [])

  const updateFingerprintUser = useCallback((updates: Partial<FingerprintUser> | FingerprintAuthResponse) => {
    // Handle both partial updates and full FingerprintAuthResponse
    if ('fingerprint_id' in updates && 'session_id' in updates) {
      // Full response - set entire user
      const newUser: FingerprintUser = {
        fingerprint_id: updates.fingerprint_id || '',
        session_id: updates.session_id || '',
        remaining_questions: updates.remaining_questions ?? 3,
        is_fingerprint: updates.is_fingerprint ?? true,
        access_type: updates.access_type || 'free'
      }
      setFingerprintUser(newUser)
      fingerprintAuthService.setFingerprintUser(newUser)
      
      // Dispatch custom event to notify other components
      window.dispatchEvent(new CustomEvent('fingerprintUserUpdated', { detail: newUser }))
    } else {
      // Partial update
      setFingerprintUser(prev => {
        if (!prev) return null
        const updated = { ...prev, ...updates }
        fingerprintAuthService.updateFingerprintUser(updates)
        window.dispatchEvent(new CustomEvent('fingerprintUserUpdated', { detail: updated }))
        return updated
      })
    }
  }, [])

  const authenticate = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fingerprintAuthService.authenticate()
      updateFingerprintUser(result)
      
      // Store session info in storage
      sessionStorage.setItem('session_id', result.session_id)
      sessionStorage.setItem('user_id', result.fingerprint_id)
      localStorage.setItem('session_id', result.session_id)
      localStorage.setItem('user_id', result.fingerprint_id)
      
      return result
    } catch (error) {
      console.error('Failed to authenticate with fingerprint:', error)
      throw error
    } finally {
      setLoading(false)
    }
  }, [updateFingerprintUser])

  const incrementUsage = useCallback(async () => {
    if (!fingerprintUser?.fingerprint_id) {
      console.warn('Cannot increment usage - no fingerprint ID')
      return
    }

    setLoading(true)
    try {
      const result = await fingerprintAuthService.incrementUsage()
      
      // Update local state with server response
      updateFingerprintUser({ remaining_questions: result.remaining_questions })
      
      return result
    } catch (error: any) {
      console.error('Failed to increment usage:', error)
      
      // Handle specific error cases
      if (error.message?.includes('not found')) {
        clearFingerprintUser()
      }
      
      throw error
    } finally {
      setLoading(false)
    }
  }, [fingerprintUser?.fingerprint_id, updateFingerprintUser])

  const clearFingerprintUser = useCallback(() => {
    setFingerprintUser(null)
    fingerprintAuthService.clearFingerprintUser()
  }, [])

  const upgradeToTrial = useCallback(async (email: string) => {
    try {
      await fingerprintAuthService.upgradeToTrial(email)
    } catch (error) {
      console.error('Failed to upgrade to trial:', error)
      throw error
    }
  }, [])

  const getFingerprintHeaders = useCallback((): Record<string, string> => {
    return fingerprintAuthService.getFingerprintHeaders()
  }, [])

  const validateFingerprintSession = useCallback((): boolean => {
    if (!fingerprintUser) return false
    
    return !!(
      fingerprintUser.fingerprint_id &&
      fingerprintUser.session_id &&
      fingerprintUser.is_fingerprint
    )
  }, [fingerprintUser])

  // Computed properties
  const isFingerprint = !!fingerprintUser?.is_fingerprint
  const canAskQuestion = useCallback(() => {
    if (!fingerprintUser) return true
    return fingerprintUser.remaining_questions > 0
  }, [fingerprintUser])
  
  const remainingQuestions = fingerprintUser?.remaining_questions ?? 3

  return {
    fingerprintUser,
    loading,
    isFingerprint,
    canAskQuestion,
    remainingQuestions,
    updateFingerprintUser,
    authenticate,
    incrementUsage,
    clearFingerprintUser,
    upgradeToTrial,
    getFingerprintHeaders,
    validateFingerprintSession,
  }
}

