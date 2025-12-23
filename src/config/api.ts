import axios, { AxiosHeaders } from 'axios';
import { authService } from '../services/auth.service';
import { guestAuthService } from '../services/guestAuth.service';
import { fingerprintAuthService } from '../services/fingerprintAuth.service';
import { deviceAuthService } from '../services/deviceAuth.service';
import { USE_FINGERPRINT_AUTH } from '../constants';

const API_BASE_URL = import.meta.env.VITE_API_URL;

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'ngrok-skip-browser-warning': 'true',
    'Content-Type': 'application/json',
  },
});

// REQUEST INTERCEPTOR - Add authentication headers
api.interceptors.request.use(
  (config) => {
    // Initialize headers if not present
    if (!config.headers) {
      config.headers = new AxiosHeaders();
    }

    // Always include ngrok bypass
    //config.headers.set('ngrok-skip-browser-warning', 'true');

    const url: string = config.url || '';
    const isAuthRoute =
      url.includes('/api/v1/auth/device/') ||
      url.includes('/api/v1/auth/session/') ||
      url.includes('/api/v1/auth/guest/');

    // CRITICAL: Always include Device Token in ALL API calls (as per requirements)
    const deviceAuthHeaders = deviceAuthService.getAuthHeaders();
    if (deviceAuthHeaders.DeviceToken) {
      config.headers.set('DeviceToken', deviceAuthHeaders.DeviceToken);
    }
    
    // For non-auth API calls, also include Session Token
    if (!isAuthRoute) {
      if (deviceAuthHeaders.SessionToken) {
        config.headers.set('SessionToken', deviceAuthHeaders.SessionToken);
      }
    }

    const isAuthenticated = authService.isAuthenticated();
    const guestUser = guestAuthService.getGuestUser();
    const isGuest = !!guestUser?.is_guest;
    const fingerprintUser = USE_FINGERPRINT_AUTH
      ? fingerprintAuthService.getFingerprintUser()
      : null;
    const isFingerprint = !!fingerprintUser?.is_fingerprint;

    // Priority 1: Authenticated users
    if (isAuthenticated) {
      const token = authService.getToken();
      if (token && authService.validateToken()) {
        config.headers.set('Authorization', `Bearer ${token}`);
        //console.log('Added Bearer token for authenticated user')
      } else if (token && !authService.validateToken()) {
        // Token exists but is invalid - clear it
        //console.log('Invalid token detected, clearing auth')
        authService.clearAuth();
      }
    }
    // Priority 2: Fingerprint users (if enabled)
    else if (USE_FINGERPRINT_AUTH && isFingerprint && fingerprintUser) {
      const fingerprintHeaders = fingerprintAuthService.getFingerprintHeaders();
      if (fingerprintHeaders['X-Fingerprint-ID']) {
        config.headers.set(
          'X-Fingerprint-ID',
          fingerprintHeaders['X-Fingerprint-ID'],
        );
      }
      if (fingerprintHeaders['X-Fingerprint-Session-ID']) {
        config.headers.set(
          'X-Fingerprint-Session-ID',
          fingerprintHeaders['X-Fingerprint-Session-ID'],
        );
      }
      //console.log('Added fingerprint headers:', fingerprintHeaders)
    }
    // Priority 3: Guest users (Email/OTP)
    else if (isGuest && guestUser) {
      const guestHeaders = guestAuthService.getGuestHeaders();
      if (guestHeaders['X-Guest-Email']) {
        config.headers.set('X-Guest-Email', guestHeaders['X-Guest-Email']);
      }
      if (guestHeaders['X-Guest-Session-ID']) {
        config.headers.set(
          'X-Guest-Session-ID',
          guestHeaders['X-Guest-Session-ID'],
        );
      }
      //console.log('Added guest headers:', guestHeaders)
    }

    return config;
  },
  (error) => {
    console.error('Request interceptor error:', error);
    return Promise.reject(error);
  },
);

// RESPONSE INTERCEPTOR - Handle errors and sync with database
api.interceptors.response.use(
  (response) => {
    // 🔒 SECURITY: Sync data from server response (DATABASE truth)
    const responseData = response.data;
    if (responseData) {
      const fingerprintUser = USE_FINGERPRINT_AUTH
        ? fingerprintAuthService.getFingerprintUser()
        : null;
      const guestUser = guestAuthService.getGuestUser();

      // Sync for fingerprint users
      if (fingerprintUser && fingerprintUser.is_fingerprint) {
        if (
          typeof responseData.remaining_questions === 'number' &&
          fingerprintUser.remaining_questions !==
            responseData.remaining_questions
        ) {
          //console.log('🔄 SECURITY: Syncing fingerprint remaining_questions from server (DB):', responseData.remaining_questions)
          fingerprintAuthService.updateFingerprintUser({
            remaining_questions: responseData.remaining_questions,
          });
        }
      }
      // Sync for guest users (Email/OTP)
      else if (guestUser && guestUser.is_guest) {
        const updates: any = {};
        let needsUpdate = false;

        // Sync remaining_questions
        if (
          typeof responseData.remaining_questions === 'number' &&
          guestUser.remaining_questions !== responseData.remaining_questions
        ) {
          //console.log('🔄 SECURITY: Syncing guest remaining_questions from server (DB):', responseData.remaining_questions)
          updates.remaining_questions = responseData.remaining_questions;
          needsUpdate = true;
        }

        // Sync trial_expires_at
        if (
          responseData.trial_expires_at &&
          guestUser.trial_expires_at !== responseData.trial_expires_at
        ) {
          //console.log('🔄 SECURITY: Syncing guest trial_expires_at from server (DB):', responseData.trial_expires_at)
          updates.trial_expires_at = responseData.trial_expires_at;
          needsUpdate = true;
        }

        // Sync access_type
        if (
          responseData.access_type &&
          guestUser.access_type !== responseData.access_type
        ) {
          //console.log('🔄 SECURITY: Syncing guest access_type from server (DB):', responseData.access_type)
          updates.access_type = responseData.access_type;
          needsUpdate = true;
        }

        if (needsUpdate) {
          guestAuthService.updateGuestUser(updates);
        }
      }
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    const status = error?.response?.status;
    const url: string = error?.config?.url || '';

    const isAuthenticated = authService.isAuthenticated();
    const isGuest = !!guestAuthService.getGuestUser()?.is_guest;
    const isAuthRoute =
      url.includes('/api/v1/auth/device/') ||
      url.includes('/api/v1/auth/session/') ||
      url.includes('/api/v1/auth/guest/');

    console.error(`API Error ${status} on ${url}:`, error.response?.data);

    if (status === 401) {
      // Handle 401 for session token expiry - refresh session token
      if (!isAuthRoute && !originalRequest._retry) {
        const sessionToken = deviceAuthService.getAuthHeaders().SessionToken;
        if (sessionToken) {
          // Session token expired, try to refresh it
          // For now, we'll let the app handle re-authentication
          // In the future, you might want to implement automatic session refresh
          originalRequest._retry = true;
          // Clear expired session token
          deviceAuthService.clearSessionToken();
          // Return error to trigger re-authentication
        }
      }

      // Handle 401 for authenticated users - try token refresh
      if (isAuthenticated && !originalRequest._retry && !isAuthRoute) {
        //console.log('Received 401 for authenticated user, attempting token refresh')
        originalRequest._retry = true;

        try {
          const newToken = await authService.refreshToken();
          originalRequest.headers =
            originalRequest.headers || new AxiosHeaders();
          originalRequest.headers.set('Authorization', `Bearer ${newToken}`);
          return api(originalRequest);
        } catch (refreshError) {
          console.error('Token refresh failed, logging out');
          authService.clearAuth();
          window.location.href = '/login';
          return Promise.reject(refreshError);
        }
      }

      // Handle 401 for guest users - clear guest auth if not on auth routes
      else if (isGuest && !isAuthRoute) {
        //console.log('Guest authentication failed, may need re-verification')
        // Don't auto-clear guest data, let the app handle re-auth flow
      }
    }

    // Handle 403 for guests/fingerprint - usage limit reached
    if (status === 403) {
      const fingerprintUser = USE_FINGERPRINT_AUTH
        ? fingerprintAuthService.getFingerprintUser()
        : null;
      const guestUser = guestAuthService.getGuestUser();

      // 🔒 SECURITY: Force sync remaining_questions to 0 when limit reached
      //console.log('🚫 403 Forbidden - Syncing remaining_questions to 0 (limit reached)')

      if (fingerprintUser && fingerprintUser.is_fingerprint) {
        fingerprintAuthService.updateFingerprintUser({
          remaining_questions: 0,
        });
      } else if (guestUser && guestUser.is_guest) {
        guestAuthService.updateGuestUser({
          remaining_questions: 0,
        });
      }
    }

    return Promise.reject(error);
  },
);

export default api;
