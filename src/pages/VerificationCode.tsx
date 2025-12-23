import React, { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { showErrorToast } from '../utils/toast';
import { deviceAuthService } from '../services/deviceAuth.service';
import { guestAuthService } from '../services/guestAuth.service';
import { fingerprintAuthService } from '../services/fingerprintAuth.service';
import { USE_FINGERPRINT_AUTH } from '../constants';
import TrialEndedModal from './TrialEndedModal';
import '../styles/VerificationCode.css';
import { useModals } from '../components/Layout';

interface VerificationCodeProps {
  open?: boolean;
  onClose?: () => void;
  email?: string;
  tempPayload?: string;
  mode?: 'new' | 'existing';
  onTrialClick?: () => void;
}

const VerificationCode: React.FC<VerificationCodeProps> = ({
  open = true,
  onClose = () => {},
  email,
  tempPayload: propTempPayload,
  mode: propMode,
  onTrialClick,
}) => {
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState(180); // 3 minutes in seconds
  const [showTrialEndedModal, setShowTrialEndedModal] = useState(false);
  // Internal flag to hide the verification UI while keeping this component mounted
  // so that TrialEndedModal can still be shown on top.
  const [hideVerificationUI, setHideVerificationUI] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const modalRef = useRef<HTMLDivElement>(null);
  const { openViewPlansModal } = useModals();

  const emailOrMobile =
    email || location.state?.emailOrMobile || 'your contact';
  // Use prop tempPayload first, then fall back to location.state
  const [tempPayload, setTempPayload] = useState<string | undefined>(
    propTempPayload || location.state?.tempPayload,
  );
  // Use prop mode first, then fall back to location.state
  const [mode, setMode] = useState<'new' | 'existing'>(
    propMode || location.state?.mode || 'new',
  );
  // Get token and userExists from location.state
  const token = location.state?.token || '';
  const userExists = location.state?.userExists ?? mode === 'existing';

  const handleVerify = async () => {
    if (!code.trim() || code.length !== 6) {
      showErrorToast('Please enter a valid 6-character code');
      return;
    }

    // Validate that code contains only capital letters and numbers
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      showErrorToast('Code must contain only capital letters and numbers');
      return;
    }

    setIsLoading(true);
    try {
      // Verify OTP using attachAuth endpoint
      // The token parameter in attachAuth is the OTP code (not the token from init)
      const authResponse = await deviceAuthService.attachAuth(
        emailOrMobile,
        mode,
        tempPayload ?? '',
        code, // OTP code entered by user
      );

      // Extract user data from response
      const userData = authResponse.user;
      const primaryEmail =
        userData.email_addresses?.[0]?.toLowerCase() ||
        (emailOrMobile.includes('@') ? emailOrMobile.toLowerCase() : null);
      const primaryMobile =
        userData.mobile_numbers?.[0] ||
        (!emailOrMobile.includes('@') ? emailOrMobile.trim() : null);
      const primaryIdentifier = primaryEmail || primaryMobile || emailOrMobile;

      // Store user identifier
      if (primaryEmail) {
        localStorage.setItem('user_id', primaryEmail);
        sessionStorage.setItem('user_id', primaryEmail);
      } else if (primaryMobile) {
        localStorage.setItem('user_id', primaryMobile);
        sessionStorage.setItem('user_id', primaryMobile);
      }

      // CRITICAL: If user exists, check subscriptions first (requires authentication)
      // This must be done after attachAuth succeeds
      let subscriptionData = null;
      let hasActiveSubscription = false;

      if (userExists) {
        try {
          const subscriptions = await deviceAuthService.getSubscriptions();

          // Check if user has any subscription and if it's expired
          if (subscriptions && subscriptions.length > 0) {
            const latestSubscription = subscriptions[0]; // Use first subscription
            const endTime = new Date(latestSubscription.end_time);
            const now = new Date();

            // If end_time is less than current datetime, subscription has expired
            if (endTime < now) {
              /*console.log(
                '⚠️ Subscription expired for identifier (OTP flow):',
                primaryIdentifier,
                'end_time:',
                latestSubscription.end_time,
                'now:',
                now.toISOString()
              );*/
              setIsLoading(false);
              // Hide the verification UI but keep this component mounted so that
              // TrialEndedModal (rendered below) can be displayed to the user.
              setHideVerificationUI(true);
              setShowTrialEndedModal(true);
              return; // Don't proceed with further APIs
            } else {
              // Subscription is active (end_time > now)
              hasActiveSubscription = true;
              subscriptionData = latestSubscription; // Use existing subscription data
              //console.log('✅ User has active subscription, skipping trial eligibility check');
            }
          }
        } catch (error: any) {
          // If subscriptions API fails, continue with normal flow
          // (user might not have subscription yet, or API error)
          console.warn(
            'Failed to check subscriptions, continuing with normal flow:',
            error,
          );
        }
      }

      // Check trial eligibility (requires authentication)
      // SKIP only if user already has active subscription (end_time > now)
      let isEligibleForTrial = false;
      if (!hasActiveSubscription) {
        try {
          isEligibleForTrial = await deviceAuthService.checkTrialEligibility();
          /*console.log('🧾 Trial eligibility result:', {
            isEligibleForTrial,
            userExists,
          });*/
        } catch (error: any) {
          // If eligibility check fails with 500 and result=false, trial already exists
          if (
            error.message?.includes('Trial already exists') ||
            (error.response?.status === 500 &&
              error.response?.data?.result === false)
          ) {
            console.warn(
              'Trial already exists. Eligibility check returned false.',
            );
            isEligibleForTrial = false;
          } else {
            console.error(
              'Failed to check trial eligibility. Skipping trial request.',
              error,
            );
            isEligibleForTrial = false;
          }
        }
      } else {
        //console.log('User has active subscription, skipping trial eligibility check.');
      }

      // If eligible for trial and no active subscription, request trial and get subscription data
      if (isEligibleForTrial && !hasActiveSubscription) {
        try {
          const trialRequested = await deviceAuthService.requestTrial();
          if (trialRequested) {
            // Get subscription data
            const subscriptions = await deviceAuthService.getSubscriptions();
            if (subscriptions && subscriptions.length > 0) {
              subscriptionData = subscriptions[0]; // Use first subscription
            }
          }
        } catch (error: any) {
          // If trial already exists, that's okay - continue with flow
          if (
            error.message?.includes('Trial already exists') ||
            (error.response?.status === 500 &&
              error.response?.data?.result === false)
          ) {
            //console.log('Trial already exists, continuing...');
          } else {
            //console.error('Failed to request trial:', error);
            // Continue anyway - user can still use the system
          }
        }
      } else {
        //console.log('Skipping /v2/mypara/trial/request - user not eligible or already has active subscription.');
      }

      // Call operateInventory to get complete guest user data including session_id
      // This creates/updates the guest user record and returns all fields
      // Pass subscription data if available
      const guestAuthResponse = await guestAuthService.operateInventory(
        primaryIdentifier,
        code,
        primaryEmail,
        primaryMobile,
        subscriptionData,
      );

      // Debug: Log the response to see what we got
      //console.log('🔍 operateInventory response:', guestAuthResponse);

      // CRITICAL: Link fingerprint to identifier (email or mobile) for FIRST-TIME SIGNUPS
      // This allows session history from free plan (3 free questions) to be visible after signup
      // Must be called for ALL first-time signups (Mobile, Email, or Google SignOn)
      // The guestAuthResponse.email field contains either email or mobile number (as per backend design)
      if (USE_FINGERPRINT_AUTH && mode === 'new' && !userExists) {
        const fingerprintUser = fingerprintAuthService.getFingerprintUser();
        if (fingerprintUser && fingerprintUser.fingerprint_id) {
          const fpId = fingerprintUser.fingerprint_id;
          // Only link if fingerprint_id is valid (not corrupted/email)
          if (fpId.length > 20 && !fpId.includes('@')) {
            // CRITICAL: Use guestAuthResponse.email which contains either email OR mobile number
            // Backend stores mobile numbers in the email attribute, so this works for both cases
            const identifier = guestAuthResponse.email; // Can be email or mobile
            if (identifier) {
              try {
                //console.log('🔗 Linking fingerprint to identifier for first-time signup (session history merge):', fpId.substring(0, 8), '→', identifier);
                await fingerprintAuthService.upgradeToTrial(identifier);
                //console.log('✅ Successfully linked fingerprint to identifier for first-time signup');
              } catch (err) {
                console.error(
                  '❌ Failed to link fingerprint to identifier for first-time signup:',
                  err,
                );
                // Continue even if upgrade fails - user can still proceed
              }
            }
          }

          // Clear ALL fingerprint data from storage - no longer needed
          //console.log('🧹 Clearing all fingerprint data from both storages');
          fingerprintAuthService.clearFingerprintUser();
          localStorage.removeItem('fingerprint_user');
          sessionStorage.removeItem('fingerprint_user');
        } else {
          //console.log('ℹ️ No fingerprint user found to link');
        }
      } else if (USE_FINGERPRINT_AUTH && userExists) {
        // Existing user - just clear fingerprint data without linking
        //console.log('ℹ️ Existing user - skipping fingerprint upgrade (only for first-time signups)');
        fingerprintAuthService.clearFingerprintUser();
        localStorage.removeItem('fingerprint_user');
        sessionStorage.removeItem('fingerprint_user');
      }

      // CRITICAL: Store guest_user directly from response with ALL fields
      // Use response data directly to ensure access_type and trial_expires_at are included
      // IMPORTANT: Do NOT use || operator which can overwrite 'trial' or 0 values
      const completeGuestUser: any = {
        email: guestAuthResponse.email,
        session_id: guestAuthResponse.session_id,
        remaining_questions: guestAuthResponse.remaining_questions ?? 0,
        is_guest: true,
        usage_limit: guestAuthResponse.usage_limit ?? 0,
      };

      // CRITICAL: Add access_type and trial_expires_at if they exist in response
      if (
        guestAuthResponse.access_type !== undefined &&
        guestAuthResponse.access_type !== null
      ) {
        completeGuestUser.access_type = guestAuthResponse.access_type;
      } else {
        completeGuestUser.access_type = 'trial'; // Default for new users
      }

      if (
        guestAuthResponse.trial_expires_at !== undefined &&
        guestAuthResponse.trial_expires_at !== null
      ) {
        completeGuestUser.trial_expires_at = guestAuthResponse.trial_expires_at;
      }

      // Debug: Log what we're storing
      //console.log('🔍 Storing complete guest_user:', completeGuestUser);

      // Store complete object in both storages (overwrite what operateInventory stored to ensure all fields)
      localStorage.setItem('guest_user', JSON.stringify(completeGuestUser));
      sessionStorage.setItem('guest_user', JSON.stringify(completeGuestUser));

      // Verify it was stored correctly
      const verifyStored = JSON.parse(
        localStorage.getItem('guest_user') || '{}',
      );
      //console.log('✅ Verified stored guest_user:', verifyStored);

      // Format plan name for display
      const planName = completeGuestUser.access_type
        ? completeGuestUser.access_type.charAt(0).toUpperCase() +
          completeGuestUser.access_type.slice(1).toLowerCase()
        : 'Free';

      //showSuccessToast(`Verification successful! Welcome to your ${planName} plan!`);

      // Notify same-tab listeners (useGuestAuth) that guest_user has changed
      try {
        window.dispatchEvent(
          new CustomEvent('guestUserUpdated', { detail: completeGuestUser }),
        );
      } catch {
        // Non-fatal if event dispatch fails
      }

      // Immediately hide/close the verification modal so UI updates without a full reload
      setHideVerificationUI(true);
      onClose();

      // Small delay to ensure storage is complete, then navigate within SPA (no full reload)
      setTimeout(() => {
        navigate('/?autosession=1', { replace: true });
      }, 100);
    } catch (error: any) {
      console.error('Failed to verify OTP:', error);
      showErrorToast(error.message || 'Code Expired. Resend Code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (timeRemaining > 0) {
      return; // Prevent resend if timer is still active
    }

    try {
      // Resend OTP using initAuth
      const initResult = await deviceAuthService.initAuth(emailOrMobile);

      // Update state
      setTempPayload(initResult.payload || undefined);

      // Reset timer to 3 minutes
      setTimeRemaining(180);

      //showSuccessToast('Verification code resent!');
    } catch (error: any) {
      console.error('Failed to resend code:', error);
      showErrorToast(error.message || 'Failed to resend code');
    }
  };

  // Update tempPayload and mode when props change
  useEffect(() => {
    if (propTempPayload) {
      setTempPayload(propTempPayload);
    }
    if (propMode) {
      setMode(propMode);
    }
  }, [propTempPayload, propMode]);

  // Format time as MM:SS
  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  // Timer countdown effect
  useEffect(() => {
    if (!open || timeRemaining <= 0) return;

    const interval = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [open, timeRemaining]);

  // Reset timer when modal opens
  useEffect(() => {
    if (open) {
      setTimeRemaining(180);
    }
  }, [open]);

  useEffect(() => {
    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleEscapeKey);
    return () => document.removeEventListener('keydown', handleEscapeKey);
  }, [onClose]);

  return (
    <>
      {/* Trial Ended Modal - Render outside VerificationCode so it shows even when modal is closed */}
      <TrialEndedModal
        open={showTrialEndedModal}
        onClose={() => {
          setShowTrialEndedModal(false);
          setHideVerificationUI(false);
          // Also bubble up to parent so the overall auth modal can close if needed
          onClose();
        }}
        onViewPlansClick={() => {
          // Close local state and parent auth modal
          setShowTrialEndedModal(false);
          setHideVerificationUI(false);
          onClose();
          // Open the global ViewPlans modal via Layout context
          openViewPlansModal();
        }}
      />

      {open && !hideVerificationUI && (
        <div className='verification-overlay' onClick={handleOverlayClick}>
          <div className='verification-modal' ref={modalRef}>
            <div className='verification-content'>
              <div className='verification-header'>
                <h1 className='verification-title'>Verification Code</h1>
                <p className='verification-subtitle1'>
                  Enter the code sent to your
                </p>
                <p className='verification-subtitle2'>
                  (emailID/mobile number) below
                </p>
              </div>

              <div className='verification-form-container'>
                <div className='verification-form'>
                  <div className='verification-input-field'>
                    <input
                      type='text'
                      placeholder='Enter verification code'
                      value={code}
                      onChange={(e) => {
                        // Allow only capital letters and numbers, convert lowercase to uppercase
                        const filtered = e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 6);
                        setCode(filtered);
                      }}
                      className='verification-input'
                      maxLength={6}
                    />
                  </div>

                  {/* Timer Display */}
                  <p className='timer-text'>
                    CODE EXPIRES IN{' '}
                    <span className='timer-value'>
                      {formatTime(timeRemaining)} MINUTES
                    </span>
                  </p>

                  <button
                    className='verify-btn'
                    onClick={handleVerify}
                    disabled={isLoading || code.length !== 6}
                  >
                    {isLoading ? 'Verifying...' : 'Verify'}
                  </button>
                  <p className='resend-text'>
                    Didn't get the code? Try{' '}
                    <button
                      className='resend-link'
                      onClick={handleResendCode}
                      disabled={timeRemaining > 0}
                    >
                      sending again
                    </button>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default VerificationCode;
