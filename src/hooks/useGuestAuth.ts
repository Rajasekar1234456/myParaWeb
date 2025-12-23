import { useState, useEffect, useCallback } from 'react'
import { guestAuthService } from '../services/guestAuth.service'
import { fingerprintAuthService } from '../services/fingerprintAuth.service'
import { authService } from '../services/auth.service'
import { AUTH_LOGOUT_EVENT, USE_FINGERPRINT_AUTH } from '../constants'
import type { GuestAuthResponse } from '../services/guestAuth.service'

interface GuestUser {
  email?: string
  fingerprint_id?: string
  session_id: string
  remaining_questions: number
  is_guest?: boolean
  is_fingerprint?: boolean
  usage_limit?: number
  access_type?: string
  trial_expires_at?: string
  linked_email?: string | null
}

export const useGuestAuth = () => {
  const [guestUser, setGuestUser] = useState<GuestUser | null>(null)
  const [loading, setLoading] = useState(true) // Start as loading while we check localStorage

  // Initialize guest user from storage (support both fingerprint and email/OTP)
  useEffect(() => {
    const loadGuestUser = async () => {
      // 🔒 CRITICAL: If user is authenticated, clear ONLY fingerprint data and load guest_user
      if (authService.isAuthenticated()) {
        const authenticatedUser = authService.getUser()
        //console.log('✅ User is authenticated, loading guest_user data', authenticatedUser?.email)
        
        // Clear ONLY fingerprint data (keep guest_user for authenticated users)
        fingerprintAuthService.clearFingerprintUser()
        localStorage.removeItem('fingerprint_user')
        sessionStorage.removeItem('fingerprint_user')
        
        // CRITICAL FIX: Set user_id as email for authenticated users
        if (authenticatedUser?.email) {
          localStorage.setItem('user_id', authenticatedUser.email)
          sessionStorage.setItem('user_id', authenticatedUser.email)
          //console.log('✅ Set user_id to email:', authenticatedUser.email)
        }
        
        // Load guest_user if it exists (Google OAuth users will have it)
        const storedGuest = guestAuthService.getGuestUser()
        if (storedGuest && storedGuest.email) {
          //console.log('✅ Found guest_user for authenticated user:', storedGuest.email)
          setGuestUser(storedGuest)
        } else {
          //console.log('ℹ️ No guest_user found for authenticated user (normal for Email/OTP login)')
          setGuestUser(null)
        }
        
        setLoading(false)
        return
      }
      
      // Priority 1: Check guest user (email/OTP) - HIGHEST PRIORITY for trial users
      const storedGuest = guestAuthService.getGuestUser()
      if (storedGuest && storedGuest.email) {
        //console.log('🔄 Found email user in storage, loading it (priority over fingerprint)')
        
        // CRITICAL: Clear any old fingerprint data when email user exists (already linked during OTP verification)
        if (USE_FINGERPRINT_AUTH) {
          const fingerprintUser = fingerprintAuthService.getFingerprintUser()
          if (fingerprintUser) {
            //console.log('🧹 Clearing old fingerprint data from storage (user is now on email-based plan)')
            fingerprintAuthService.clearFingerprintUser()
            localStorage.removeItem('fingerprint_user')
            sessionStorage.removeItem('fingerprint_user')
          }
        }
        
        // Restore sessionStorage from localStorage if missing
        if (storedGuest.session_id && !sessionStorage.getItem('session_id')) {
          sessionStorage.setItem('session_id', storedGuest.session_id)
        }
        if (storedGuest.email && !sessionStorage.getItem('user_id')) {
          sessionStorage.setItem('user_id', storedGuest.email)
        }
        
        // Also sync from raw localStorage keys
        const lsSessionId = localStorage.getItem('session_id')
        const lsUserId = localStorage.getItem('user_id')
        if (lsSessionId && !sessionStorage.getItem('session_id')) {
          sessionStorage.setItem('session_id', lsSessionId)
        }
        if (lsUserId && !sessionStorage.getItem('user_id')) {
          sessionStorage.setItem('user_id', lsUserId)
        }
        
        // 🔒 SECURITY: Fetch latest data from database to ensure localStorage is in sync
        // Only sync once per session to avoid duplicate API calls
        const syncKey = `guest_synced_${storedGuest.email}`
        const alreadySynced = sessionStorage.getItem(syncKey)
        
        if (!alreadySynced) {
          try {
            //console.log('🔄 Fetching latest guest status from database to sync localStorage...')
            const latestStatus = await guestAuthService.getGuestStatus(storedGuest.email)
            
            //console.log('📊 Database status:', latestStatus)
            
            // ALWAYS sync with database values (source of truth)
            // CRITICAL: Preserve ALL fields from storedGuest, only update what we get from database
            const syncedUser = {
              ...storedGuest, // Preserve all existing fields (email, session_id, etc.)
              remaining_questions: latestStatus.remaining_questions,
              // Only update if database has the value, otherwise keep stored value
              trial_expires_at: latestStatus.trial_expires_at ?? storedGuest.trial_expires_at,
              access_type: latestStatus.access_type ?? storedGuest.access_type ?? 'trial',
              usage_limit: latestStatus.usage_limit ?? storedGuest.usage_limit ?? 0
            }
            
            // Check if anything changed
            const questionsOutOfSync = latestStatus.remaining_questions !== storedGuest.remaining_questions
            const trialExpiryOutOfSync = latestStatus.trial_expires_at !== storedGuest.trial_expires_at
            const accessTypeOutOfSync = latestStatus.access_type !== storedGuest.access_type
            
            if (questionsOutOfSync || trialExpiryOutOfSync || accessTypeOutOfSync) {
              /*console.log('⚠️ localStorage out of sync! Updating:', {
                remaining_questions: { localStorage: storedGuest.remaining_questions, database: latestStatus.remaining_questions },
                trial_expires_at: { localStorage: storedGuest.trial_expires_at, database: latestStatus.trial_expires_at },
                access_type: { localStorage: storedGuest.access_type, database: latestStatus.access_type }
              })*/
              guestAuthService.setGuestUser(syncedUser)
            } else {
              //console.log('✅ localStorage in sync with database')
            }
            
            // ALWAYS update React state with synced data (even if no changes)
            setGuestUser(syncedUser)
            
            // Mark as synced for this session
            sessionStorage.setItem(syncKey, 'true')
          } catch (error) {
            console.warn('Failed to fetch latest guest status:', error)
            // Fallback: Use stored data
            setGuestUser(storedGuest)
          }
        } else {
          //console.log('⏭️ Skipping database sync (already synced this session)')
          // Still set React state even if we skip DB sync
          setGuestUser(storedGuest)
        }
        
        setLoading(false)
        return
      }
      
      // Priority 2: Check fingerprint user (only if NO email user exists)
      if (USE_FINGERPRINT_AUTH) {
        const storedFingerprint = fingerprintAuthService.getFingerprintUser()
        if (storedFingerprint) {
          /*console.log('🔄 Found fingerprint user in storage', {
            linked_email: storedFingerprint.linked_email
          })*/
          setGuestUser({
            fingerprint_id: storedFingerprint.fingerprint_id,
            session_id: storedFingerprint.session_id,
            remaining_questions: storedFingerprint.remaining_questions,
            is_fingerprint: true,
            is_guest: false,
            access_type: storedFingerprint.access_type,
            linked_email: storedFingerprint.linked_email || null
          })
          
          // Restore sessionStorage
          if (storedFingerprint.session_id && !sessionStorage.getItem('session_id')) {
            sessionStorage.setItem('session_id', storedFingerprint.session_id)
          }
          if (storedFingerprint.fingerprint_id && !sessionStorage.getItem('user_id')) {
            sessionStorage.setItem('user_id', storedFingerprint.fingerprint_id)
          }
          
          setLoading(false)
          return
        }
        
        // If no stored fingerprint, authenticate silently in background
        try {
          //console.log('🔐 No fingerprint found in storage, authenticating silently...')
          const result = await fingerprintAuthService.authenticate()
          
          /*console.log('📦 Auth result:', {
            fingerprint_id: result.fingerprint_id.substring(0, 8),
            has_linked_email: !!result.linked_email,
            linked_email: result.linked_email
          })*/
          
          setGuestUser({
            fingerprint_id: result.fingerprint_id,
            session_id: result.session_id,
            remaining_questions: result.remaining_questions,
            is_fingerprint: true,
            is_guest: false,
            access_type: result.access_type,
            linked_email: result.linked_email || null  // ✅ CRITICAL FIX
          })
          //console.log('✅ Silent fingerprint authentication successful')
          setLoading(false)
          return
        } catch (error) {
          console.error('❌ Failed to authenticate with fingerprint:', error)
          // Fall through to fallback
        }
      }
      
      // Priority 3: Fallback - check standalone localStorage keys if no guest_user exists
      const lsSessionId = localStorage.getItem('session_id')
      const lsUserId = localStorage.getItem('user_id')
      if (lsSessionId && !sessionStorage.getItem('session_id')) {
        sessionStorage.setItem('session_id', lsSessionId)
      }
      if (lsUserId && !sessionStorage.getItem('user_id')) {
        sessionStorage.setItem('user_id', lsUserId)
      }
      setLoading(false)
    }
    
    // Load immediately
    loadGuestUser()
    
    // Listen for storage events (from other tabs)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'guest_user') {
        //console.log('📡 localStorage changed (other tab), reloading guest user')
        // Defer update to avoid state update conflicts
        setTimeout(() => {
          loadGuestUser()
        }, 0)
      }
    }
    
    // Listen for custom events (from same tab)
    const handleGuestUserUpdate = () => {
      //console.log('📡 guestUserUpdated event received, reloading guest user')
      // Defer update to avoid state update conflicts during render
      setTimeout(() => {
        loadGuestUser()
      }, 0)
    }
    
    window.addEventListener('storage', handleStorageChange)
    window.addEventListener('guestUserUpdated', handleGuestUserUpdate as EventListener)
    
    return () => {
      window.removeEventListener('storage', handleStorageChange)
      window.removeEventListener('guestUserUpdated', handleGuestUserUpdate as EventListener)
    }
  }, [])

  const updateGuestUser = useCallback((updates: Partial<GuestUser> | GuestAuthResponse) => {
    //console.log('📝 Updating guest user with:', updates)
    
    // Handle both partial updates and full GuestAuthResponse
    if ('email' in updates && 'session_id' in updates && updates.email) {
      // Full response - set entire user with proper defaults (for EMAIL-based guest users)
      const newUser: GuestUser = {
        email: updates.email,
        session_id: updates.session_id || '',
        remaining_questions: updates.remaining_questions ?? 3,
        is_guest: updates.is_guest ?? true,
        usage_limit: (updates as any).usage_limit || 0,
        access_type: updates.access_type || 'free',
        trial_expires_at: updates.trial_expires_at
      }
      //console.log('💾 Saving full guest user to localStorage:', newUser)
      setGuestUser(newUser)
      // TypeScript-safe call to setGuestUser (only for email-based users)
      guestAuthService.setGuestUser({
        email: updates.email, // Already checked for existence above
        session_id: newUser.session_id,
        remaining_questions: newUser.remaining_questions,
        is_guest: newUser.is_guest ?? true,
        access_type: newUser.access_type,
        trial_expires_at: newUser.trial_expires_at,
        usage_limit: newUser.usage_limit
      })
      
      // Dispatch custom event to notify other components
      window.dispatchEvent(new CustomEvent('guestUserUpdated', { detail: newUser }))
    } else {
      // Partial update
      //console.log('📝 Partial update to guest user')
      setGuestUser(prev => {
        if (!prev) return null
        const updated = { ...prev, ...updates }
        guestAuthService.updateGuestUser(updates)
        // Dispatch custom event for partial updates too
        window.dispatchEvent(new CustomEvent('guestUserUpdated', { detail: updated }))
        return updated
      })
    }
  }, [])

  const incrementUsage = useCallback(async () => {
    setLoading(true)
    try {
      // CRITICAL FIX: For authenticated users, guestUser might be null but user is in localStorage
      const userEmail = guestUser?.email || authService.getUser()?.email
      
      /*console.log('🔧 incrementUsage called:', { 
        guestUserEmail: guestUser?.email, 
        authUserEmail: authService.getUser()?.email,
        finalEmail: userEmail,
        isFingerprint: guestUser?.is_fingerprint 
      })*/
      
      // Check if it's a fingerprint user
      if (USE_FINGERPRINT_AUTH && guestUser?.is_fingerprint && guestUser?.fingerprint_id) {
        //console.log('📈 Incrementing usage for fingerprint user')
        const result = await fingerprintAuthService.incrementUsage()
        updateGuestUser({ remaining_questions: result.remaining_questions })
        //console.log('✅ Fingerprint usage incremented successfully:', result)
        return result
      }
      // Otherwise, it's an email user (guest or authenticated)
      else if (userEmail) {
        //console.log('📈 Incrementing usage for email:', userEmail)
        const result = await guestAuthService.incrementUsage(userEmail)
        updateGuestUser({ remaining_questions: result.remaining_questions })
        //console.log('✅ Usage incremented successfully:', result)
        return result
      } else {
        //console.warn('⚠️ Cannot increment usage - no email or fingerprint ID available')
        return
      }
    } catch (error: any) {
      console.error('❌ Failed to increment usage:', error)
      
      // Handle specific error cases
      if (error.message?.includes('not found')) {
        //console.log('🚨 User session not found, clearing local data')
        clearGuestUser()
      }
      
      throw error
    } finally {
      setLoading(false)
    }
  }, [guestUser?.email, guestUser?.is_fingerprint, guestUser?.fingerprint_id, updateGuestUser])

  const clearGuestUser = useCallback(() => {
    //console.log('🗑️ Clearing guest user')
    setGuestUser(null)
    guestAuthService.clearGuestUser()
    if (USE_FINGERPRINT_AUTH) {
      fingerprintAuthService.clearFingerprintUser()
    }
  }, [])

  const guestUserInventory = useCallback(async (email: string, accessType: string = 'free') => {
    setLoading(true)
    try {
      //console.log('📧 Initializing guest user for:', email, 'with access type:', accessType)
      return await guestAuthService.guestUserInventory(email, accessType)
    } catch (error) {
      console.error('❌ Failed to initialize guest user:', error)
      throw error
    } finally {
      setLoading(false)
    }
  }, [])

  const operateInventory = useCallback(async (primaryIdentifier: string, otp: string, email?: string | null, mobile?: string | null) => {
    setLoading(true)
    try {
      //console.log('🔐 Verifying OTP for:', primaryIdentifier, 'email:', email, 'mobile:', mobile)
      const response = await guestAuthService.operateInventory(primaryIdentifier, otp, email, mobile)
      //console.log('📦 API Response:', response)
      
      // CRITICAL: If this is a trial user upgrading from free plan, link fingerprint to email
      if (USE_FINGERPRINT_AUTH && response.access_type === 'trial') {
        const fingerprintUser = fingerprintAuthService.getFingerprintUser()
        if (fingerprintUser && fingerprintUser.fingerprint_id) {
          const fpId = fingerprintUser.fingerprint_id
          // Only link if fingerprint_id is valid (not corrupted/email)
          if (fpId.length > 20 && !fpId.includes('@')) {
            try {
              //console.log('🔗 Linking fingerprint to trial email for session history merge:', fpId.substring(0, 8), '→', response.email)
              await fingerprintAuthService.upgradeToTrial(response.email)
              //console.log('✅ Successfully linked fingerprint to trial email')
            } catch (err) {
              console.error('❌ Failed to link fingerprint to trial email:', err)
            }
          }
          
          // Clear ALL fingerprint data from storage - no longer needed
          //console.log('🧹 Clearing all fingerprint data from both storages')
          fingerprintAuthService.clearFingerprintUser()
          localStorage.removeItem('fingerprint_user')
          sessionStorage.removeItem('fingerprint_user')
        } else {
          //console.log('ℹ️ No fingerprint user found to link')
        }
      }
      
      updateGuestUser(response)
      
      // Store session info in storage
      sessionStorage.setItem('session_id', response.session_id)
      sessionStorage.setItem('user_id', response.email)
      localStorage.setItem('session_id', response.session_id)
      localStorage.setItem('user_id', response.email)
      
      // Verify localStorage was updated
      //const storedGuest = guestAuthService.getGuestUser()
      //console.log('✅ OTP verified, guest_user in localStorage:', storedGuest)
      
      return response
    } catch (error) {
      console.error('❌ Failed to verify OTP:', error)
      throw error
    } finally {
      setLoading(false)
    }
  }, [updateGuestUser])

  const getGuestHeaders = useCallback((): Record<string, string> => {
    // Check for fingerprint headers first (if enabled)
    if (USE_FINGERPRINT_AUTH && guestUser?.is_fingerprint) {
      const headers = fingerprintAuthService.getFingerprintHeaders()
      //console.log('🎫 Getting fingerprint headers:', headers)
      return headers
    }
    // Otherwise return guest headers
    const headers = guestAuthService.getGuestHeaders()
    //console.log('🎫 Getting guest headers:', headers)
    return headers
  }, [guestUser?.is_fingerprint])

  const validateGuestSession = useCallback((): boolean => {
    if (!guestUser) return false
    
    // Validate fingerprint session
    if (USE_FINGERPRINT_AUTH && guestUser.is_fingerprint) {
      return !!(guestUser.fingerprint_id && guestUser.session_id)
    }
    
    // Validate email/OTP guest session
    const hasValidData = !!(
      guestUser.email &&
      guestUser.session_id &&
      guestUser.is_guest
    )
    
    /*console.log('🔍 Validating guest session:', {
      hasValidData,
      email: guestUser.email,
      session_id: guestUser.session_id,
      is_guest: guestUser.is_guest
    })*/
    
    return hasValidData
  }, [guestUser])

  // Computed properties
  const isGuest = !!guestUser?.is_guest || !!guestUser?.is_fingerprint
  const isTrial = guestUser?.access_type === 'trial'
  const isTrialExpired = useCallback(() => {
    return guestAuthService.isTrialExpired()
  }, [])
  const trialDaysRemaining = useCallback(() => {
    return guestAuthService.getTrialDaysRemaining()
  }, [])
  
  const canAskQuestion = useCallback(() => {
    if (!guestUser) return true
    
    // Check trial expiry
    if (guestUser.access_type === 'trial' && guestUser.trial_expires_at) {
      const expiryDate = new Date(guestUser.trial_expires_at)
      const now = new Date()
      const isExpired = now > expiryDate
      
      /*console.log('🔍 canAskQuestion - Trial check:', {
        trial_expires_at: guestUser.trial_expires_at,
        expiryDate: expiryDate.toISOString(),
        now: now.toISOString(),
        isExpired,
        canAsk: !isExpired
      })*/
      
      if (isExpired) {
        return false
      }
      return true  // Trial users have unlimited questions during trial
    }
    
    // Free users check remaining questions
    /*console.log('🔍 canAskQuestion - Free user check:', {
      access_type: guestUser.access_type,
      remaining: guestUser.remaining_questions,
      canAsk: guestUser.remaining_questions > 0
    })*/

    return guestUser.remaining_questions > 0;
  }, [guestUser]);

  const remainingQuestions = guestUser?.remaining_questions ?? 3;

  const clearGuestUserGlobal = useCallback(() => {
    // 1️⃣ Clear React state
    setGuestUser(null);

    // 2️⃣ Clear storage
    guestAuthService.clearGuestUser();
    if (USE_FINGERPRINT_AUTH) {
      fingerprintAuthService.clearFingerprintUser();
    }
    localStorage.removeItem("guest_user");
    localStorage.removeItem("fingerprint_user");
    sessionStorage.removeItem("guest_user");
    sessionStorage.removeItem("fingerprint_user");
    sessionStorage.removeItem("session_id");
    sessionStorage.removeItem("user_id");
    authService.clearAuth();

    // 3️⃣ Dispatch custom event to notify all components
    window.dispatchEvent(new CustomEvent("guestUserUpdated", { detail: null }));
    window.dispatchEvent(new Event(AUTH_LOGOUT_EVENT));
  }, []);
  //console.log("👤 Guest user:", guestUser);
  // Debug logging
  useEffect(() => {
    if (guestUser) {
      /*console.log('👤 Guest user state updated:', {
        email: guestUser.email,
        session_id: guestUser.session_id,
        remaining_questions: guestUser.remaining_questions,
        is_guest: guestUser.is_guest,
        access_type: guestUser.access_type,
        trial_expires_at: guestUser.trial_expires_at,
        canAskQuestion: canAskQuestion(),
        isValid: validateGuestSession()
      })*/
    }
  }, [guestUser, canAskQuestion, validateGuestSession])

  return {
    guestUser,
    loading,
    isGuest,
    isTrial,
    isTrialExpired,
    trialDaysRemaining,
    canAskQuestion,
    remainingQuestions,
    updateGuestUser,
    incrementUsage,
    clearGuestUser,
    guestUserInventory,
    operateInventory,
    getGuestHeaders,
    validateGuestSession,
    clearGuestUserGlobal,
  };
};
