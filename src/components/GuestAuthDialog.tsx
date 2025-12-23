import React, { useState, useEffect } from 'react'
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, Button, Typography, Alert, Box, CircularProgress, ToggleButtonGroup, ToggleButton
} from '@mui/material'
import { guestAuthService } from '../services/guestAuth.service'
import { fingerprintAuthService } from '../services/fingerprintAuth.service'
import { deviceAuthService } from '../services/deviceAuth.service'
import { USE_FINGERPRINT_AUTH } from '../constants'

interface GuestAuthDialogProps {
  open: boolean
  onClose: () => void
  onGuestAuthenticated: (guestData: any) => void
  onVerifiedStart?: (guestData: any) => Promise<void> | void
  forceMode?: 'trial' | 'free' // Force a specific mode
}

export const GuestAuthDialog: React.FC<GuestAuthDialogProps> = ({
  open, onClose, onGuestAuthenticated, onVerifiedStart, forceMode
}) => {
  const [authMode, setAuthMode] = useState<'free' | 'trial'>('free')
  const [step, setStep] = useState<'email' | 'otp'>('email')
  const [emailOrMobile, setEmailOrMobile] = useState('')
  const [otp, setOtp] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tempPayload, setTempPayload] = useState<string | undefined>(undefined)
  const [mode, setMode] = useState<'new' | 'existing'>('new')

  // REMOVED: Auto-authentication now happens on app launch, not when dialog opens

  // Force mode overrides authMode
  useEffect(() => {
    if (forceMode) {
      setAuthMode(forceMode)
    }
  }, [forceMode])

  const handleFingerprintAuth = async () => {
    setLoading(true)
    setError(null)

    try {
      const result = await fingerprintAuthService.authenticate()
      
      if (onVerifiedStart) await onVerifiedStart(result)
      
      onGuestAuthenticated(result)
      handleClose()
    } catch (err: any) {
      setError(err.message || 'Failed to authenticate')
      // Fall back to email/OTP mode on error
      setAuthMode('trial')
    } finally {
      setLoading(false)
    }
  }

  const handleGuestUserInventory = async () => {
    // Validate email or mobile format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const isEmail = emailRegex.test(emailOrMobile);
    const digitsOnly = emailOrMobile.replace(/\D/g, '');
    const isMobile = !isEmail && digitsOnly.length >= 10 && digitsOnly.length <= 15;

    if (!isEmail && !isMobile) {
      setError('Please enter a valid email address or mobile number')
      return
    }
    setLoading(true)
    setError(null)

    try {
      const identifier = emailOrMobile.trim();
      
      // Link fingerprint to email if upgrading from free to trial (only for email)
      if (USE_FINGERPRINT_AUTH && authMode === 'trial' && isEmail) {
        const fpUser = fingerprintAuthService.getFingerprintUser()
        if (fpUser) {
          try {
            await fingerprintAuthService.upgradeToTrial(identifier.toLowerCase())
          } catch (err) {
            console.warn('Failed to link fingerprint to email:', err)
          }
        }
      }

      // Check if user exists BEFORE initializing authentication
      const userExists = await deviceAuthService.checkIden(identifier)
      const authMode = userExists ? 'existing' : 'new'
      setMode(authMode)

      // NOTE: guestUserInventory is no longer called here
      // OTP sending is handled by V2 API (deviceAuthService.initAuth)
      // guestUserInventory will be called AFTER successful OTP verification
      const payload = await deviceAuthService.initAuth(identifier)
      setTempPayload(payload)
      setStep('otp')
    } catch (err: any) {
      setError(err.message || 'Failed to send OTP')
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyOTP = async () => {
    if (!guestAuthService.validateOTP(otp)) {
      setError('Please enter a valid 6-digit OTP')
      return
    }
    setLoading(true)
    setError(null)

    try {
      // Verify OTP using attachAuth endpoint
      // Mode is already determined before initAuth was called
      const authResponse = await deviceAuthService.attachAuth(
        emailOrMobile,
        mode,
        tempPayload ?? '',
        otp
      )

      // Extract user data from response
      const userData = authResponse.user
      const isEmail = emailOrMobile.includes('@');
      const primaryEmail = userData.email_addresses?.[0]?.toLowerCase() || 
        (isEmail ? emailOrMobile.toLowerCase() : null);
      const primaryMobile = userData.mobile_numbers?.[0] || 
        (!isEmail ? emailOrMobile.trim() : null);
      const primaryIdentifier = primaryEmail || primaryMobile || emailOrMobile;

      // CRITICAL: Only call operateInventory AFTER successful OTP verification
      const guestData = await guestAuthService.operateInventory(
        primaryIdentifier,
        otp,
        primaryEmail,
        primaryMobile
      )

      // CRITICAL: Link fingerprint to identifier (email or mobile) for FIRST-TIME SIGNUPS
      // This allows session history from free plan (3 free questions) to be visible after signup
      // Must be called for ALL first-time signups (Mobile, Email, or Google SignOn)
      // The guestData.email field contains either email or mobile number (as per backend design)
      if (USE_FINGERPRINT_AUTH && mode === 'new' && guestData.access_type === 'trial') {
        const fingerprintUser = fingerprintAuthService.getFingerprintUser()
        if (fingerprintUser && fingerprintUser.fingerprint_id) {
          const fpId = fingerprintUser.fingerprint_id
          // Only link if fingerprint_id is valid (not corrupted/email)
          if (fpId.length > 20 && !fpId.includes('@')) {
            // CRITICAL: Use guestData.email which contains either email OR mobile number
            // Backend stores mobile numbers in the email attribute, so this works for both cases
            const identifier = guestData.email; // Can be email or mobile
            if (identifier) {
              try {
                //console.log('🔗 Linking fingerprint to identifier for first-time signup (session history merge):', fpId.substring(0, 8), '→', identifier)
                await fingerprintAuthService.upgradeToTrial(identifier)
                //console.log('✅ Successfully linked fingerprint to identifier for first-time signup')
              } catch (err) {
                console.error('❌ Failed to link fingerprint to identifier for first-time signup:', err)
                // Continue even if upgrade fails - user can still proceed
              }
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
      } else if (USE_FINGERPRINT_AUTH && mode === 'existing') {
        // Existing user - just clear fingerprint data without linking
        //console.log('ℹ️ Existing user - skipping fingerprint upgrade (only for first-time signups)')
        fingerprintAuthService.clearFingerprintUser()
        localStorage.removeItem('fingerprint_user')
        sessionStorage.removeItem('fingerprint_user')
      }

      if (onVerifiedStart) await onVerifiedStart(guestData)

      onGuestAuthenticated(guestData)
      handleClose()
    } catch (err: any) {
      setError(err.message || 'Invalid OTP')
    } finally {
      setLoading(false)
    }
  }

  const handleClose = () => {
    setStep('email')
    setEmailOrMobile('')
    setOtp('')
    setTempPayload(undefined)
    setMode('new')
    setError(null)
    setLoading(false)
    if (!forceMode) {
      setAuthMode('free')
    }
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth="sm"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 3,
          background: 'white',
          boxShadow: '0px 8px 30px rgba(106, 17, 203, 0.2)',
        }
      }}
    >
      <DialogTitle
        sx={{
          fontWeight: 'bold',
          textAlign: 'center',
          color: '#1935FF',
          pb: 1
        }}
      >
        {step === 'email' ? (authMode === 'trial' ? 'Start Your 7-Day Trial' : 'Try myPara Legal AI') : 'Verify Your Code'}
      </DialogTitle>

      <DialogContent sx={{ textAlign: 'center' }}>
        {step === 'email' ? (
          <Box>
            {/* Mode toggle - only show if fingerprint auth is disabled */}
            {!USE_FINGERPRINT_AUTH && !forceMode && (
              <Box sx={{ mb: 2, display: 'flex', justifyContent: 'center' }}>
                <ToggleButtonGroup
                  value={authMode}
                  exclusive
                  onChange={(_, newMode) => newMode && setAuthMode(newMode)}
                  size="small"
                >
                  <ToggleButton value="free">Free (3 Questions)</ToggleButton>
                  <ToggleButton value="trial">7-Day Trial</ToggleButton>
                </ToggleButtonGroup>
              </Box>
            )}
            
            <Typography variant="body2" sx={{ mb: 3, color: 'text.secondary' }}>
              {authMode === 'trial' 
                ? 'Get unlimited questions for 7 days - no credit card required.' 
                : 'Get instant access to ask up to 3 questions for free.'}
            </Typography>

            <TextField
              fullWidth
              label="Email or Mobile Number"
              type="text"
              value={emailOrMobile}
              onChange={(e) => setEmailOrMobile(e.target.value)}
              sx={{
                mb: 2,
                '& .MuiOutlinedInput-root': {
                  borderRadius: '50px',
                  background: '#f9f5ff',
                  '& fieldset': { borderColor: '#1935FF' },
                  '&:hover fieldset': { borderColor: '#1935FF' },
                  '&.Mui-focused fieldset': { borderColor: '#1935FF' }
                },
                '& .MuiInputLabel-root': { color: '#1935FF' }
              }}
              onKeyPress={(e) => e.key === 'Enter' && handleGuestUserInventory()}
            />
          </Box>
        ) : (
          <Box>
            <Typography variant="body2" sx={{ mb: 2 }}>
              We've sent a 6-digit code to: <strong>{emailOrMobile}</strong>
            </Typography>

            <TextField
              fullWidth
              label="Verification Code"
              value={otp}
              onChange={(e) => {
                // Allow only capital letters and numbers, convert lowercase to uppercase
                const filtered = e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '')
                  .slice(0, 6);
                setOtp(filtered);
              }}
              inputProps={{
                style: { textTransform: 'uppercase' }
              }}
              sx={{
                mb: 2,
                '& .MuiOutlinedInput-root': {
                  borderRadius: '50px',
                  background: '#f9f5ff',
                  input: {
                    letterSpacing: '4px',
                    fontSize: '1.2rem',
                    textAlign: 'center',
                  },
                  '& fieldset': { borderColor: '#1935FF' },
                  '&:hover fieldset': { borderColor: '#1935FF' },
                  '&.Mui-focused fieldset': { borderColor: '#1935FF' }
                },
                '& .MuiInputLabel-root': { color: '#1935FF' }
              }}
              onKeyPress={(e) =>
                e.key === 'Enter' && otp.length === 6 && handleVerifyOTP()
              }
            />
          </Box>
        )}

        {error && (
          <Alert severity="error" sx={{ mt: 2, borderRadius: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>

      <DialogActions sx={{ justifyContent: 'space-between', px: 3, pb: 2 }}>
        <Button
          onClick={step === 'email' ? handleClose : () => setStep('email')}
          disabled={loading}
          sx={{ color: '#1935FF', textTransform: 'none', fontWeight: 500 }}
        >
          {step === 'email' ? 'Cancel' : 'Back'}
        </Button>

        <Button
          onClick={step === 'email' ? handleGuestUserInventory : handleVerifyOTP}
          variant="contained"
          disabled={loading || (step === 'email' ? !emailOrMobile.trim() : otp.length !== 6)}
          startIcon={loading ? <CircularProgress size={16} sx={{ color: 'white' }} /> : null}
          sx={{
            backgroundColor: '#1935FF',
            borderRadius: '50px',
            px: 3,
            fontWeight: 'bold',
            textTransform: 'none',
            '&:hover': { backgroundColor: '#1935FF' },
          }}
        >
          {loading
            ? step === 'email'
              ? 'Sending...'
              : 'Verifying...'
            : step === 'email'
              ? 'Send Code'
              : 'Verify'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
