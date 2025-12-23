import React, { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
// NOTE: useGuestAuth no longer needed here - guestUserInventory called after OTP verification
import { showErrorToast } from "../utils/toast";
import { deviceAuthService } from "../services/deviceAuth.service";
import { guestAuthService } from "../services/guestAuth.service";
import { fingerprintAuthService } from "../services/fingerprintAuth.service";
import { USE_FINGERPRINT_AUTH } from "../constants";
import {
  CountryCodeSelector,
  getDefaultCountry,
  getCountryCodeWithoutPlus,
  type Country,
} from "../components/CountryCodeSelector";
import "../styles/SignupModal.css";

// No longer need Google SDK types - using server-side OAuth

interface SignupModalProps {
  open?: boolean;
  mode?: "login" | "signup";
  onClose?: () => void;
  onVerificationClick?: (
    email: string,
    tempPayload: string,
    mode: "new" | "existing",
  ) => void;
  onViewPlansClick?: () => void;
  onTrialExpired?: () => void;
}

const SignupModal: React.FC<SignupModalProps> = ({
  open = true,
  mode = "signup",
  onClose = () => {},
  onVerificationClick,
  onViewPlansClick,
  onTrialExpired,
}) => {
  const [emailOrMobile, setEmailOrMobile] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState<Country>(
    getDefaultCountry(),
  );
  const [isCountryDropdownOpen, setIsCountryDropdownOpen] = useState(false);
  const navigate = useNavigate();
  const modalRef = useRef<HTMLDivElement>(null);

  // Helper function to handle post-OAuth flow (subscriptions, trial, etc.)
  const handlePostOAuthFlow = useCallback(
    async (userEmail: string) => {
      try {
        // CRITICAL: First call /v2/auth/check API as required
        let userExists = false;
        try {
          userExists = await deviceAuthService.checkIden(userEmail);
          //console.log('🔍 /v2/auth/check result - User exists:', userExists);
        } catch (error: any) {
          console.warn("Could not check if user exists:", error);
          userExists = true; // Default to existing user for OAuth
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
                // Subscription expired - show trial ended modal
                showTrialEnded = true;
                onClose();
                if (onTrialExpired) {
                  onTrialExpired();
                }
                return;
              } else {
                hasActiveSubscription = true;
                subscriptionData = latestSubscription;
                //console.log('✅ User has active subscription, skipping trial eligibility check');
              }
            }
          } catch (error: any) {
            console.warn(
              "Failed to check subscriptions, continuing with normal flow:",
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
              error.message?.includes("Trial already exists") ||
              (error.response?.status === 500 &&
                error.response?.data?.result === false)
            ) {
              console.warn(
                "Trial already exists. Eligibility check returned false.",
              );
              isEligibleForTrial = false;
            } else {
              console.error(
                "Failed to check trial eligibility. Skipping trial request.",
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
              error.message?.includes("Trial already exists") ||
              (error.response?.status === 500 &&
                error.response?.data?.result === false)
            ) {
              //console.log('Trial already exists, continuing...');
            } else {
              console.error("Failed to request trial:", error);
            }
          }
        } else {
          //console.log('Skipping /v2/mypara/trial/request - user not eligible or already has active subscription.');
        }

        // Call operateInventory to create/update guest user
        const guestAuthResponse = await guestAuthService.operateInventory(
          userEmail,
          "", // No OTP for OAuth
          userEmail,
          null, // No mobile for OAuth
          subscriptionData,
        );

        //console.log('🔍 operateInventory response:', guestAuthResponse);

        // CRITICAL: Link fingerprint to identifier for FIRST-TIME SIGNUPS via Google OAuth
        // This allows session history from free plan (3 free questions) to be visible after signup
        // Must be called for ALL first-time signups (Mobile, Email, or Google SignOn)
        // Use guestAuthResponse.email which contains either email or mobile number (as per backend design)
        if (USE_FINGERPRINT_AUTH && !userExists) {
          const fingerprintUser = fingerprintAuthService.getFingerprintUser();
          if (fingerprintUser && fingerprintUser.fingerprint_id) {
            const fpId = fingerprintUser.fingerprint_id;
            // Only link if fingerprint_id is valid (not corrupted/email)
            if (fpId.length > 20 && !fpId.includes("@")) {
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
                    "❌ Failed to link fingerprint to identifier for first-time Google OAuth signup:",
                    err,
                  );
                  // Continue even if upgrade fails - user can still proceed
                }
              }
            }
          }
          // Clear ALL fingerprint data from storage - no longer needed
          fingerprintAuthService.clearFingerprintUser();
          localStorage.removeItem("fingerprint_user");
          sessionStorage.removeItem("fingerprint_user");
        } else if (USE_FINGERPRINT_AUTH && userExists) {
          // Existing user - just clear fingerprint data without linking
          //console.log('ℹ️ Existing user - skipping fingerprint upgrade (only for first-time signups)');
          fingerprintAuthService.clearFingerprintUser();
          localStorage.removeItem("fingerprint_user");
          sessionStorage.removeItem("fingerprint_user");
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
          completeGuestUser.access_type = "trial";
        }

        if (
          guestAuthResponse.trial_expires_at !== undefined &&
          guestAuthResponse.trial_expires_at !== null
        ) {
          completeGuestUser.trial_expires_at =
            guestAuthResponse.trial_expires_at;
        }

        localStorage.setItem("guest_user", JSON.stringify(completeGuestUser));
        sessionStorage.setItem("guest_user", JSON.stringify(completeGuestUser));
        localStorage.setItem("user_id", guestAuthResponse.email);
        sessionStorage.setItem("user_id", guestAuthResponse.email);

        // Notify same-tab listeners (useGuestAuth) that guest_user has changed
        try {
          window.dispatchEvent(
            new CustomEvent("guestUserUpdated", { detail: completeGuestUser }),
          );
        } catch {
          // Fail silently – event is just a convenience for live updates
        }

        //console.log('✅ OAuth flow completed successfully');

        // Close modal and redirect to home within SPA (no full reload)
        onClose();
        navigate("/?autosession=1", { replace: true });
      } catch (error: any) {
        console.error("❌ Post-OAuth flow error:", error);
        showErrorToast(error.message || "Failed to complete authentication");
        throw error;
      }
    },
    [onClose, onTrialExpired],
  );

  // Google Sign-in handler - New OAuth flow with popup
  const handleGoogleSignIn = useCallback(async () => {
    setIsLoading(true);
    try {
      // Step 1: Get OAuth redirect URL - frontend callback page
      const redirectUrl = `${window.location.origin}/auth/google/callback`;

      //console.log('🔵 Initiating Google OAuth flow with redirect URL:', redirectUrl);
      const oauthUrl = await deviceAuthService.oauthInit("google", redirectUrl);

      // Step 2: Open Google OAuth URL in popup window (normal size for user to see Google login)
      //console.log('🔄 Opening Google OAuth in popup:', oauthUrl);

      // Open popup in normal size so user can see and interact with Google login
      const popup = window.open(
        oauthUrl,
        "Google OAuth",
        "width=500,height=600,left=" +
          (window.screen.width / 2 - 250) +
          ",top=" +
          (window.screen.height / 2 - 300),
      );

      if (!popup) {
        throw new Error("Popup blocked. Please allow popups for this site.");
      }

      // Step 3: Listen for postMessage from popup callback page (faster, no cross-origin issues)
      const messageHandler = async (event: MessageEvent) => {
        /*console.log('📨 Message received in SignupModal:', {
            type: event.data?.type,
            origin: event.origin,
            expectedOrigin: window.location.origin,
            matches: event.origin === window.location.origin
          });*/

        // Verify message is from same origin
        if (event.origin !== window.location.origin) {
          console.warn("⚠️ Message origin mismatch, ignoring:", event.origin);
          return;
        }

        if (event.data.type === "OAUTH_CODE") {
          window.removeEventListener("message", messageHandler);
          // Clear timeout since we got a response
          if ((messageHandler as any).timeoutId) {
            clearTimeout((messageHandler as any).timeoutId);
          }

          const { code, provider } = event.data;
          //console.log('📥 Received OAuth code via postMessage');

          try {
            // Step 4: Call OAuth callback API with code IMMEDIATELY (codes expire quickly)
            //console.log('🔄 Calling OAuth callback API with code...');
            const success = await deviceAuthService.oauthCallback(
              provider || "google",
              code,
              redirectUrl,
            );

            if (!success) {
              throw new Error("OAuth callback failed");
            }

            //console.log('✅ OAuth callback successful, proceeding with subscription flow...');

            // Step 5: Get user email and continue with post-OAuth flow
            let userEmail: string | null = null;

            try {
              const userInfo = await deviceAuthService.getMe();
              userEmail =
                userInfo.email ||
                userInfo.email_addresses?.[0]?.toLowerCase() ||
                null;
              //console.log('📧 Got user email from /me endpoint:', userEmail);
            } catch (error: any) {
              console.warn("Could not get user info from /me endpoint:", error);
              throw new Error("Unable to determine user email after OAuth");
            }

            if (!userEmail) {
              throw new Error("Unable to determine user email after OAuth");
            }

            // Step 6: Continue with subscription/trial flow
            await handlePostOAuthFlow(userEmail);
          } catch (error: any) {
            console.error("❌ OAuth flow error:", error);
            setIsLoading(false);

            // Show detailed error message
            let errorMessage = "OAuth authentication failed";
            if (error.response?.data?.message) {
              errorMessage = error.response.data.message;
            } else if (error.response?.data?.detail) {
              errorMessage = error.response.data.detail;
            } else if (error.message) {
              errorMessage = error.message;
            }

            showErrorToast(errorMessage);
          }
        } else if (event.data.type === "OAUTH_ERROR") {
          window.removeEventListener("message", messageHandler);
          // Clear timeout since we got a response (even if it's an error)
          if ((messageHandler as any).timeoutId) {
            clearTimeout((messageHandler as any).timeoutId);
          }
          setIsLoading(false);
          const error = event.data.error || "OAuth authentication failed";
          console.error("❌ OAuth error:", error);
          showErrorToast(error);
        }
      };

      window.addEventListener("message", messageHandler);

      // Timeout after 5 minutes - clean up if no response received
      const timeoutId = setTimeout(() => {
        window.removeEventListener("message", messageHandler);
        setIsLoading(false);
        showErrorToast("OAuth authentication timed out");
        // Try to close popup if still open (may fail due to cross-origin, that's okay)
        try {
          if (popup && !popup.closed) {
            popup.close();
          }
        } catch (e) {
          // Ignore cross-origin errors when trying to close
        }
      }, 5 * 60 * 1000);

      // Store timeout ID so we can clear it when message is received
      // This will be handled in the messageHandler cleanup
      (messageHandler as any).timeoutId = timeoutId;
    } catch (error: any) {
      console.error("❌ Google OAuth init failed:", error);
      setIsLoading(false);

      let errorMessage = "Failed to initiate Google sign-in";
      if (error.message) {
        errorMessage = error.message;
      } else if (error.response?.data?.message) {
        errorMessage = error.response.data.message;
      }

      showErrorToast(errorMessage);
    }
  }, [setIsLoading, handlePostOAuthFlow]);

  // No longer need to initialize Google SDK - using server-side OAuth flow

  // Detect if input is email or mobile
  const detectInputType = (value: string): "email" | "mobile" | "unknown" => {
    const trimmed = value.trim();
    if (!trimmed) return "unknown";

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    // If it's a complete email, it's definitely email
    if (emailRegex.test(trimmed)) {
      return "email";
    }
    // If it contains @, it's likely an email being typed
    if (trimmed.includes("@")) {
      return "email";
    }
    // If it contains letters (not just digits), it's likely email
    if (/[a-zA-Z]/.test(trimmed) && !trimmed.match(/^\+?\d+$/)) {
      return "email";
    }
    // If it's all digits or starts with + and digits, it's likely mobile
    const digitsOnly = trimmed.replace(/\D/g, "");
    if (digitsOnly.length > 0) {
      return "mobile";
    }
    return "unknown";
  };

  const handleContinue = async () => {
    if (!emailOrMobile.trim()) {
      showErrorToast("Please enter your email or mobile number");
      return;
    }

    // Validate email or mobile format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const isEmail = emailRegex.test(emailOrMobile);
    // Mobile validation: extract digits and check if 10-15 digits
    const digitsOnly = emailOrMobile.replace(/\D/g, "");
    const isMobile =
      !isEmail && digitsOnly.length >= 10 && digitsOnly.length <= 15;

    if (!isEmail && !isMobile) {
      showErrorToast("Please enter a valid email address or mobile number");
      return;
    }

    setIsLoading(true);
    try {
      // For mobile numbers, combine country code (without +) with the number
      let identifier = emailOrMobile;
      if (isMobile) {
        const countryCode = getCountryCodeWithoutPlus(selectedCountry.dialCode);
        // Remove any existing country code from the input
        // Extract only digits and remove any leading country codes
        const cleanMobile = digitsOnly;
        // If the number already starts with the selected country code, remove it
        const mobileWithoutCountryCode = cleanMobile.startsWith(countryCode)
          ? cleanMobile.slice(countryCode.length)
          : cleanMobile;
        identifier = countryCode + mobileWithoutCountryCode;
      }

      // Step 1: Check if user exists
      const userExists = await deviceAuthService.checkIden(identifier);

      // Step 2: Initialize Authentication (sends OTP via V2 API)
      // This now returns payload, token, and mode
      // NOTE: Subscription and eligibility checks require authentication, so they will be done
      // after attachAuth succeeds in VerificationCode
      const initResult = await deviceAuthService.initAuth(identifier);
      const { payload: tempPayload, token, mode } = initResult;

      // NOTE: guestUserInventory is no longer called here
      // OTP sending is handled by V2 API (deviceAuthService.initAuth)
      // guestUserInventory will be called AFTER successful OTP verification

      // Navigate to verification page with payload, token, and mode
      // Subscription and eligibility checks will happen after authentication
      if (onVerificationClick) {
        onVerificationClick(identifier, tempPayload || "", mode);
      } else {
        navigate("/verification", {
          state: {
            emailOrMobile: identifier,
            tempPayload: tempPayload || "",
            token,
            mode,
            userExists, // Pass userExists to VerificationCode
            accessType: "trial",
          },
        });
      }
    } catch (error: any) {
      console.error("Failed to send OTP:", error);

      // Check if trial has expired
      if (error.message === "TRIAL_ENDED") {
        onClose();
        if (onTrialExpired) {
          onTrialExpired();
        }
      } else {
        showErrorToast(error.message || "Failed to send verification code");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleButtonClick = useCallback(() => {
    // Trigger new OAuth flow
    handleGoogleSignIn();
  }, [handleGoogleSignIn]);

  const handleViewPlans = () => {
    if (onViewPlansClick) {
      onViewPlansClick();
    } else {
      navigate("/view-plans");
    }
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  useEffect(() => {
    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleEscapeKey);
    return () => document.removeEventListener("keydown", handleEscapeKey);
  }, [onClose]);

  // Close country dropdown when input type changes from mobile to email
  useEffect(() => {
    if (detectInputType(emailOrMobile) !== "mobile") {
      setIsCountryDropdownOpen(false);
    }
  }, [emailOrMobile]);

  const isEmailInput = detectInputType(emailOrMobile) === "email";

  if (!open) return null;

  return (
    <div className="signup-modal-overlay" onClick={handleOverlayClick}>
      <div className="signup-modal" ref={modalRef}>
        <div className="signup-modal-content">
          <div className="signup-header">
            <h1 className="signup-title">
              {mode === "login" ? "Login" : "Get a Free 7-Day Trial"}
            </h1>
            {/*{mode === 'signup' && (
                <p className='signup-subtitle'>
                  or{' '}
                  <button
                    className='view-plans-link'
                    onClick={(e) => {
                      e.stopPropagation();
                      handleViewPlans();
                    }}
                  >
                    View Plans
                  </button>
                </p>
              )}*/}
          </div>

          <div className="signup-form">
            <div className="signup-inputs">
              <div className="signup-input-wrapper" style={{ width: "100%" }}>
                <CountryCodeSelector
                  selectedCountry={selectedCountry}
                  onCountryChange={setSelectedCountry}
                  isOpen={isCountryDropdownOpen && !isEmailInput}
                  onToggle={() => {
                    if (!isEmailInput) {
                      setIsCountryDropdownOpen(!isCountryDropdownOpen);
                    }
                  }}
                  disabled={isEmailInput}
                />
                <input
                  type="text"
                  placeholder="Enter your email or mobile number"
                  value={emailOrMobile}
                  onChange={(e) => setEmailOrMobile(e.target.value)}
                  className="signup-input with-country-code"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isEmailInput) {
                      setIsCountryDropdownOpen(false);
                    }
                  }}
                />
              </div>

              <button
                className="continue-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleContinue();
                }}
                disabled={isLoading || !emailOrMobile.trim()}
              >
                {isLoading ? "Sending..." : "Continue"}
              </button>
            </div>

            <div className="separator">or</div>

            <div className="google-login-wrapper">
              {/* Custom styled button that triggers Google OAuth */}
              <button
                className="google-custom-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleGoogleButtonClick();
                }}
                disabled={isLoading}
                type="button"
              >
                <svg
                  className="google-icon"
                  width="18"
                  height="18"
                  viewBox="0 0 18 18"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"
                    fill="#4285F4"
                  />
                  <path
                    d="M9.003 18c2.43 0 4.467-.806 5.956-2.18L12.05 13.56c-.806.54-1.837.86-3.047.86-2.344 0-4.328-1.584-5.036-3.711H.96v2.332C2.44 15.983 5.485 18 9.003 18z"
                    fill="#34A853"
                  />
                  <path
                    d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M9.003 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.464.891 11.426 0 9.003 0 5.485 0 2.44 2.017.96 4.958L3.967 7.29c.708-2.127 2.692-3.71 5.036-3.71z"
                    fill="#EA4335"
                  />
                </svg>
                <span>Sign in with Google</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SignupModal;
