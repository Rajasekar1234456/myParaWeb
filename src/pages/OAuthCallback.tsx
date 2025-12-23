import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { deviceAuthService } from '../services/deviceAuth.service';
import { guestAuthService } from '../services/guestAuth.service';
import { fingerprintAuthService } from '../services/fingerprintAuth.service';
import { USE_FINGERPRINT_AUTH } from '../constants';
import '../styles/OAuthCallback.css';

const OAuthCallback: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [isProcessing, setIsProcessing] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    /*console.log('🔵 OAuthCallback useEffect running', {
      hasOpener: !!window.opener,
      openerClosed: window.opener?.closed,
      url: window.location.href,
      searchParams: Object.fromEntries(searchParams.entries())
    });*/

    // CRITICAL: Handle popup case immediately, before any async operations
    if (window.opener && !window.opener.closed) {
      const code = searchParams.get('code');
      const provider = searchParams.get('provider') || 'google';
      const errorParam = searchParams.get('error');

      /*console.log('🔄 OAuth callback received in popup (immediate):', { 
        hasCode: !!code, 
        provider, 
        hasError: !!errorParam
      });*/

      if (errorParam) {
        window.opener.postMessage(
          { type: 'OAUTH_ERROR', error: errorParam },
          window.location.origin,
        );
        setTimeout(() => window.close(), 50);
        return;
      }

      if (code) {
        //console.log('📤 Sending code to parent via postMessage (immediate), code length:', code.length);
        //console.log('📤 PostMessage target origin:', window.location.origin);
        //console.log('📤 PostMessage target opener:', window.opener);

        try {
          window.opener.postMessage(
            { type: 'OAUTH_CODE', code: code, provider },
            window.location.origin,
          );
          //console.log('✅ PostMessage sent successfully');
        } catch (e) {
          console.error('❌ Failed to send postMessage:', e);
        }

        // Close immediately - try multiple times to ensure it works
        setTimeout(() => {
          try {
            //console.log('🔄 Attempting to close popup...');
            window.close();
            //console.log('✅ Popup close called');
          } catch (e) {
            console.warn('❌ Failed to close popup:', e);
          }
        }, 100);
        return;
      }

      // No code
      window.opener.postMessage(
        { type: 'OAUTH_ERROR', error: 'No authorization code received' },
        window.location.origin,
      );
      setTimeout(() => window.close(), 50);
      return;
    }

    const handleOAuthCallback = async () => {
      // This should not run if we're in a popup (handled above)
      // But keep it for direct navigation fallback
      if (window.opener && !window.opener.closed) {
        try {
          // Get code from URL params
          const code = searchParams.get('code');
          const provider = searchParams.get('provider') || 'google';
          const errorParam = searchParams.get('error');

          /*console.log('🔄 OAuth callback received in popup:', { 
            hasCode: !!code, 
            provider, 
            hasError: !!errorParam,
            fullUrl: window.location.href,
            allParams: Object.fromEntries(searchParams.entries())
          });*/

          if (errorParam) {
            // Send error to parent
            window.opener.postMessage(
              { type: 'OAUTH_ERROR', error: errorParam },
              window.location.origin,
            );
            // Close immediately - use setTimeout to ensure message is sent first
            setTimeout(() => window.close(), 0);
            return;
          }

          if (code) {
            //console.log('📤 Sending code to parent via postMessage, code length:', code.length);
            // Send code to parent window immediately
            window.opener.postMessage(
              { type: 'OAUTH_CODE', code: code, provider },
              window.location.origin,
            );
            // Close popup immediately to prevent user from seeing the code
            // Try multiple methods to ensure it closes
            try {
              window.close();
            } catch (e) {
              console.warn('window.close() failed, trying alternative:', e);
            }
            // Also try closing after a brief delay to ensure message is sent
            setTimeout(() => {
              try {
                window.close();
              } catch (e) {
                // Ignore if already closed or blocked
              }
            }, 100);
            return;
          }

          // No code and no error - something went wrong
          window.opener.postMessage(
            { type: 'OAUTH_ERROR', error: 'No authorization code received' },
            window.location.origin,
          );
          setTimeout(() => window.close(), 0);
          return;
        } catch (error: any) {
          console.error('❌ Error in popup callback:', error);
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(
              {
                type: 'OAUTH_ERROR',
                error: error.message || 'OAuth callback failed',
              },
              window.location.origin,
            );
            setTimeout(() => window.close(), 0);
          }
          return;
        }
      }

      // If not in popup (direct navigation), process normally
      try {
        // Get code from URL params
        const code = searchParams.get('code');
        const provider = searchParams.get('provider') || 'google';
        const errorParam = searchParams.get('error');

        /*console.log('🔄 OAuth callback received (direct navigation):', { 
          hasCode: !!code, 
          provider, 
          hasError: !!errorParam
        });*/

        // If not in popup (direct navigation), this shouldn't happen in normal flow
        // but handle it gracefully by processing silently without displaying the code
        console.warn(
          '⚠️ OAuth callback opened directly (not in popup) - processing silently',
        );

        if (errorParam) {
          throw new Error(errorParam);
        }

        if (!code) {
          throw new Error('No authorization code received');
        }

        //console.log('🔄 Processing OAuth callback (direct navigation mode):', { provider, hasCode: !!code });

        // Call OAuth callback API
        const redirectUrl = `${window.location.origin}/auth/google/callback`;
        const success = await deviceAuthService.oauthCallback(
          provider,
          code,
          redirectUrl,
        );

        if (!success) {
          throw new Error('OAuth callback failed');
        }

        //console.log('✅ OAuth callback successful, proceeding with subscription flow...');

        // CRITICAL: First get user email, then call /v2/auth/check
        // Try to get user email from /v1/auth/device/me endpoint
        let userEmail: string | null = null;

        try {
          // Get user info after OAuth authentication
          const userInfo = await deviceAuthService.getMe();
          if (userInfo.email || userInfo.email_addresses?.[0]) {
            userEmail =
              userInfo.email ||
              userInfo.email_addresses?.[0]?.toLowerCase() ||
              null;
            //console.log('📧 Got user email from /me endpoint:', userEmail);
          }
        } catch (error: any) {
          console.warn('Could not get user info from /me endpoint:', error);
        }

        if (!userEmail) {
          throw new Error('Unable to determine user email after OAuth');
        }

        // CRITICAL: First call /v2/auth/check API as required
        let userExists = false;
        try {
          userExists = await deviceAuthService.checkIden(userEmail);
          //console.log('🔍 /v2/auth/check result - User exists:', userExists);
        } catch (error: any) {
          console.warn('Could not check if user exists:', error);
          // If check fails, assume user exists (OAuth users are typically existing)
          userExists = true;
        }

        // Check subscriptions first (requires authentication)
        let subscriptionData = null;
        let hasActiveSubscription = false;
        let showTrialEnded = false;

        if (userExists) {
          try {
            const subscriptions = await deviceAuthService.getSubscriptions();

            if (subscriptions && subscriptions.length > 0) {
              const latestSubscription = subscriptions[0];
              const endTime = new Date(latestSubscription.end_time);
              const now = new Date();

              if (endTime < now) {
                // Subscription expired
                showTrialEnded = true;
                setError('Your subscription has expired');
                setIsProcessing(false);
                // Navigate to trial ended modal
                setTimeout(() => {
                  navigate('/trial-ended');
                }, 100);
                return;
              } else {
                hasActiveSubscription = true;
                subscriptionData = latestSubscription;
                //console.log('✅ User has active subscription, skipping trial eligibility check');
              }
            }
          } catch (error: any) {
            console.warn(
              'Failed to check subscriptions, continuing with normal flow:',
              error,
            );
          }
        }

        // Check trial eligibility (skip if has active subscription)
        let isEligibleForTrial = false;
        if (!hasActiveSubscription) {
          try {
            isEligibleForTrial =
              await deviceAuthService.checkTrialEligibility();
            //console.log('🧾 Trial eligibility result:', { isEligibleForTrial, userExists });
          } catch (error: any) {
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

        // Request trial if eligible
        if (isEligibleForTrial && !hasActiveSubscription) {
          try {
            const trialRequested = await deviceAuthService.requestTrial();
            if (trialRequested) {
              const subscriptions = await deviceAuthService.getSubscriptions();
              if (subscriptions && subscriptions.length > 0) {
                subscriptionData = subscriptions[0];
              }
            }
          } catch (error: any) {
            if (
              error.message?.includes('Trial already exists') ||
              (error.response?.status === 500 &&
                error.response?.data?.result === false)
            ) {
              //console.log('Trial already exists, continuing...');
            } else {
              console.error('Failed to request trial:', error);
            }
          }
        } else {
          //console.log('Skipping /v2/mypara/trial/request - user not eligible or already has active subscription.');
        }

        // Call operateInventory to create/update guest user
        const guestAuthResponse = await guestAuthService.operateInventory(
          userEmail,
          '', // No OTP for OAuth
          userEmail,
          null, // No mobile for OAuth
          subscriptionData,
        );

        //console.log('🔍 operateInventory response:', guestAuthResponse);

        // CRITICAL: Link fingerprint to identifier for FIRST-TIME SIGNUPS via Google OAuth
        // This allows session history from free plan (3 free questions) to be visible after signup
        // Must be called for ALL first-time signups (Mobile, Email, or Google SignOn)
        // The guestAuthResponse.email field contains either email or mobile number (as per backend design)
        if (USE_FINGERPRINT_AUTH && !userExists) {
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
                  //console.log('🔗 Linking fingerprint to identifier for first-time Google OAuth signup (session history merge):', fpId.substring(0, 8), '→', identifier);
                  await fingerprintAuthService.upgradeToTrial(identifier);
                  //console.log('✅ Successfully linked fingerprint to identifier for first-time Google OAuth signup');
                } catch (err) {
                  console.error(
                    '❌ Failed to link fingerprint to identifier for first-time Google OAuth signup:',
                    err,
                  );
                  // Continue even if upgrade fails - user can still proceed
                }
              }
            }
          }
          // Clear ALL fingerprint data from storage - no longer needed
          fingerprintAuthService.clearFingerprintUser();
          localStorage.removeItem('fingerprint_user');
          sessionStorage.removeItem('fingerprint_user');
        } else if (USE_FINGERPRINT_AUTH && userExists) {
          // Existing user - just clear fingerprint data without linking
          //console.log('ℹ️ Existing user - skipping fingerprint upgrade (only for first-time signups)');
          fingerprintAuthService.clearFingerprintUser();
          localStorage.removeItem('fingerprint_user');
          sessionStorage.removeItem('fingerprint_user');
        }

        // Store guest user
        const completeGuestUser: any = {
          email: guestAuthResponse.email,
          session_id: guestAuthResponse.session_id,
          remaining_questions: guestAuthResponse.remaining_questions ?? 0,
          is_guest: true,
          usage_limit: guestAuthResponse.usage_limit ?? 0,
        };

        if (
          guestAuthResponse.access_type !== undefined &&
          guestAuthResponse.access_type !== null
        ) {
          completeGuestUser.access_type = guestAuthResponse.access_type;
        } else {
          completeGuestUser.access_type = 'trial';
        }

        if (
          guestAuthResponse.trial_expires_at !== undefined &&
          guestAuthResponse.trial_expires_at !== null
        ) {
          completeGuestUser.trial_expires_at =
            guestAuthResponse.trial_expires_at;
        }

        localStorage.setItem('guest_user', JSON.stringify(completeGuestUser));
        sessionStorage.setItem('guest_user', JSON.stringify(completeGuestUser));
        localStorage.setItem('user_id', guestAuthResponse.email);
        sessionStorage.setItem('user_id', guestAuthResponse.email);

        //console.log('✅ OAuth flow completed successfully');

        // Redirect to home within SPA (no full reload)
        navigate('/?autosession=1', { replace: true });
      } catch (error: any) {
        console.error('❌ OAuth callback error:', error);
        setError(error.message || 'OAuth authentication failed');
        setIsProcessing(false);
        // Redirect back to signup after delay
        setTimeout(() => {
          navigate('/signup');
        }, 2000);
      }
    };

    handleOAuthCallback();
  }, [searchParams, navigate]);

  // If opened in popup, return null to show nothing
  // The useEffect will handle sending the message and closing
  if (window.opener && !window.opener.closed) {
    return null;
  }

  if (isProcessing) {
    return (
      <div className='oauth-callback-container'>
        <div className='oauth-callback-content'>
          <div className='spinner'></div>
          <p>Completing authentication...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className='oauth-callback-container'>
        <div className='oauth-callback-content'>
          <div className='error-icon'>❌</div>
          <p className='error-message'>{error}</p>
          <p className='redirect-message'>Redirecting back to signup...</p>
        </div>
      </div>
    );
  }

  return null;
};

export default OAuthCallback;
