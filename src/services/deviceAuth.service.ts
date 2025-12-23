/**
 * Device Authentication Service
 * Handles device-based authentication flow using new API endpoints
 */

import axios from 'axios';
import api from '../config/api';
import { getOrCreateDeviceToken } from '../utils/deviceToken';

// Auth API base URL from environment variable
const AUTH_API_BASE_URL = import.meta.env.VITE_AUTH_API_URL || import.meta.env.VITE_API_URL;

// Create a separate axios instance for auth endpoints
const authApi = axios.create({
  baseURL: AUTH_API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface IPInfoResponse {
  ip: string;
  [key: string]: any;
}

export interface AuthenticateInitRequest {
  iden: string; // email or identifier
}

export interface AuthenticateInitResponse {
  session_token: string;
}

export interface AuthenticateRequest {
  iden: string; // email or identifier
  token: string; // OTP code
}

export interface AuthenticateResponse {
  session_token: string;
}

export interface NewSessionRequest {
  ip_address: string;
  ip_info: any;
}

export interface NewSessionResponse {
  session_token: string;
}

export interface MeResponse {
  uuid?: string;
  name?: string;
  email_addresses?: string[];
  mobile_numbers?: string[];
  messages?: Array<{
    type: {
      level: string;
      title: string;
    };
    message: string;
  }>;
  email?: string; // Legacy support
  iden?: string; // Legacy support
  [key: string]: any;
}

export interface CheckIdenResponse {
  result: boolean;
  message: string;
  data: boolean | null;
  notifications: any[];
  meta: any[];
}

export interface InitAuthResponse {
  result: boolean;
  message: string;
  data: string | null; // temp_payload (null if mode is "existing", not null if mode is "new")
  notifications: any[];
  meta: any[];
  token?: string; // Token received from init API
}

export interface AttachAuthRequest {
  iden: string;
  mode: 'new' | 'existing';
  payload: string;
  token: string;
}

export interface AttachAuthResponse {
  result: boolean;
  message: string;
  data: {
    user: {
      uuid: string;
      name: string;
      email_addresses: string[];
      mobile_numbers: string[];
    };
  };
  notifications: any[];
  meta: any[];
}

export interface BuySubscriptionResponse {
  result: boolean;
  message: string;
  data: {
    redirect_url: string;
  };
  notifications: any[];
  meta: any[];
}

export interface TrialEligibilityResponse {
  result: boolean;
  message: string;
  data: null;
  notifications: any[];
  meta: any[];
}

export interface TrialRequestResponse {
  result: boolean;
  message: string;
  data: null;
  notifications: any[];
  meta: any[];
}

export interface SubscriptionData {
  uuid: string;
  start_time: string;
  end_time: string;
  plan_sku?: string; // "trial", "sub30", "sub365"
}

export interface SubscriptionsResponse {
  result: boolean;
  message: string;
  data: SubscriptionData[];
  notifications: any[];
  meta: any[];
}

export interface OAuthInitRequest {
  redirect_url: string;
}

export interface OAuthInitResponse {
  result: boolean;
  message: string;
  data: string; // OAuth URL
  notifications: any[];
  meta: any[];
}

export interface OAuthCallbackRequest {
  code: string;
}

export interface OAuthCallbackResponse {
  result: boolean;
  message: string;
  data: null;
  notifications: any[];
  meta: any[];
}

class DeviceAuthService {
  private readonly DEVICE_TOKEN_HEADER = 'DeviceToken';
  private readonly SESSION_TOKEN_HEADER = 'SessionToken';

  /**
   * Gets the current device token
   */
  private getDeviceToken(): string {
    return getOrCreateDeviceToken();
  }

  /**
   * Gets the current session token from storage
   */
  private getSessionToken(): string | null {
    return localStorage.getItem('session_token') || sessionStorage.getItem('session_token');
  }

  /**
   * Sets the session token in storage
   */
  private setSessionToken(token: string): void {
    localStorage.setItem('session_token', token);
    sessionStorage.setItem('session_token', token);
  }

  /**
   * Gets authentication headers with Device Token and Session Token
   */
  getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      [this.DEVICE_TOKEN_HEADER]: this.getDeviceToken(),
    };

    const sessionToken = this.getSessionToken();
    if (sessionToken) {
      headers[this.SESSION_TOKEN_HEADER] = sessionToken;
    }

    return headers;
  }

  /**
   * Step 1: Get IP Info
   * Fetches IP information from ipinfo.io
   */
  async getIPInfo(): Promise<IPInfoResponse> {
    try {
      const response = await api.get('https://ipinfo.io', {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (error: any) {
      console.error('Failed to get IP info:', error);
      throw new Error(error.response?.data?.detail || 'Failed to get IP information');
    }
  }

  /**
   * Step 2: Initialize Authentication
   * Sends email/identifier to backend to initiate OTP generation
   * Uses VITE_AUTH_API_URL for this endpoint
   * Supports both email and mobile number
   */
  async authenticateInit(iden: string): Promise<AuthenticateInitResponse> {
    try {
      const deviceToken = this.getDeviceToken();
      // Normalize identifier: lowercase email, keep mobile as-is (just trim)
      const normalizedIden = iden.includes('@') ? iden.trim().toLowerCase() : iden.trim();
      
      const response = await authApi.post(
        '/v1/auth/device/authenticate/init',
        { iden: normalizedIden },
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      // Store session token if provided
      if (response.data.session_token) {
        this.setSessionToken(response.data.session_token);
      }

      return response.data;
    } catch (error: any) {
      console.error('Failed to initialize authentication:', error);
      throw new Error(error.response?.data?.detail || 'Failed to initialize authentication');
    }
  }

  /**
   * Step 3: Authenticate with OTP
   * Verifies OTP and completes authentication
   * Uses VITE_AUTH_API_URL for this endpoint
   * Supports both email and mobile number
   */
  async authenticate(iden: string, otp: string): Promise<AuthenticateResponse> {
    try {
      const deviceToken = this.getDeviceToken();
      // Ensure OTP is uppercase (capital letters and numbers only)
      const normalizedOtp = otp.trim().toUpperCase();
      // Normalize identifier: lowercase email, keep mobile as-is (just trim)
      const normalizedIden = iden.includes('@') ? iden.trim().toLowerCase() : iden.trim();
      
      const response = await authApi.post(
        '/v1/auth/device/authenticate',
        {
          iden: normalizedIden,
          token: normalizedOtp,
        },
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      // Store session token
      if (response.data.session_token) {
        this.setSessionToken(response.data.session_token);
      }

      return response.data;
    } catch (error: any) {
      console.error('Failed to authenticate:', error);
      throw new Error(error.response?.data?.detail || 'Invalid verification code');
    }
  }

  /**
   * Step 4: Create New Session
   * Creates a new session after authentication
   * Uses VITE_AUTH_API_URL for this endpoint
   */
  async createNewSession(ipAddress: string, ipInfo: any): Promise<NewSessionResponse> {
    try {
      const headers = this.getAuthHeaders();
      const response = await authApi.post(
        '/v1/auth/session/new',
        {
          ip_address: ipAddress,
          ip_info: ipInfo,
        },
        {
          headers,
        }
      );

      // Store session token
      if (response.data.session_token) {
        this.setSessionToken(response.data.session_token);
      }

      return response.data;
    } catch (error: any) {
      console.error('Failed to create new session:', error);
      throw new Error(error.response?.data?.detail || 'Failed to create new session');
    }
  }

  /**
   * Step 5: Get Current User Info
   * Verifies authentication by checking /me endpoint
   * Uses VITE_AUTH_API_URL for this endpoint
   */
  async getMe(): Promise<MeResponse> {
    try {
      const headers = this.getAuthHeaders();
      const response = await authApi.get('/v1/auth/device/me', {
        headers,
      });

      return response.data;
    } catch (error: any) {
      console.error('Failed to get user info:', error);
      throw new Error(error.response?.data?.detail || 'Failed to verify authentication');
    }
  }

  /**
   * Clears session token from storage
   */
  clearSessionToken(): void {
    localStorage.removeItem('session_token');
    sessionStorage.removeItem('session_token');
  }

  /**
   * Clears all authentication data
   */
  clearAuth(): void {
    this.clearSessionToken();
  }

  /**
   * V2: Check if identifier (email/mobile) exists
   * Returns true if user exists, false otherwise
   */
  async checkIden(iden: string): Promise<boolean> {
    try {
      const deviceToken = this.getDeviceToken();
      const normalizedIden = iden.includes('@') ? iden.trim().toLowerCase() : iden.trim();
      
      const requestPayload = { iden: normalizedIden };
      /*console.log('🔵 [API REQUEST] /v2/auth/check - Check Identifier:', {
        endpoint: '/v2/auth/check',
        method: 'POST',
        request: requestPayload,
        headers: { [this.DEVICE_TOKEN_HEADER]: deviceToken ? '***' : 'missing' }
      });*/
      
      const response = await authApi.post<CheckIdenResponse>(
        '/v2/auth/check',
        requestPayload,
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      /*console.log('🟢 [API RESPONSE] /v2/auth/check - Check Identifier:');
      console.log('  Status:', response.status);
      console.log('  Full Response:', JSON.stringify(response.data, null, 2));
      console.log('  User Exists:', response.data.result === true);
      console.log('  Result:', response.data.result);
      console.log('  Message:', response.data.message);
      console.log('  Data:', response.data.data);*/

      // If result is true, user exists
      return response.data.result === true;
    } catch (error: any) {
      console.error('🔴 [API ERROR] /v2/auth/check - Check Identifier:');
      console.error('  Status:', error.response?.status);
      console.error('  Error Response:', JSON.stringify(error.response?.data, null, 2));
      console.error('  Error Message:', error.message);
      if (error.response?.data?.result === false) {
        console.error('  User Exists: false');
      }
      // If API returns false result, it's not an error - user doesn't exist
      if (error.response?.data?.result === false) {
        //console.log('🟡 [API RESPONSE] /v2/auth/check - User does not exist (result=false)');
        return false;
      }
      throw new Error(error.response?.data?.message || 'Failed to check identifier');
    }
  }

  /**
   * V2: Initialize authentication - Send OTP
   * Sends OTP to email or WhatsApp based on identifier type
   * Returns object with temp_payload, token, and mode
   * mode: 'new' if data is not null, 'existing' if data is null
   */
  async initAuth(iden: string): Promise<{ payload: string | null; token: string; mode: 'new' | 'existing' }> {
    try {
      const deviceToken = this.getDeviceToken();
      const normalizedIden = iden.includes('@') ? iden.trim().toLowerCase() : iden.trim();
      
      const requestPayload = { iden: normalizedIden };
      /*console.log('🔵 [API REQUEST] /v2/auth/init - Initialize Authentication (Send OTP):', {
        endpoint: '/v2/auth/init',
        method: 'POST',
        request: requestPayload,
        headers: { [this.DEVICE_TOKEN_HEADER]: deviceToken ? '***' : 'missing' }
      });*/
      
      const response = await authApi.post<InitAuthResponse>(
        '/v2/auth/init',
        requestPayload,
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      const mode: 'new' | 'existing' = response.data.data !== null ? 'new' : 'existing';
      const token = response.data.token || '';

      /*console.log('🟢 [API RESPONSE] /v2/auth/init - Initialize Authentication (Send OTP):');
      console.log('  Status:', response.status);
      console.log('  Result:', response.data.result);
      console.log('  Message:', response.data.message);
      console.log('  Mode:', mode);
      console.log('  Has Payload:', response.data.data !== null);
      console.log('  Has Token:', !!token);
      console.log('  Full Response:', JSON.stringify({
        result: response.data.result,
        message: response.data.message,
        data: response.data.data ? '***MASKED***' : null,
        token: token ? '***MASKED***' : null,
        notifications: response.data.notifications,
        meta: response.data.meta
      }, null, 2));*/

      if (!response.data.result) {
        throw new Error(response.data.message || 'Failed to initialize authentication');
      }

      // Determine mode: if data is not null, mode is "new", if data is null, mode is "existing"
      return {
        payload: response.data.data, // temp_payload (can be null)
        token,
        mode,
      };
    } catch (error: any) {
      console.error('🔴 [API ERROR] /v2/auth/init - Initialize Authentication (Send OTP):');
      console.error('  Status:', error.response?.status);
      console.error('  Error Response:', JSON.stringify(error.response?.data, null, 2));
      console.error('  Error Message:', error.message);
      throw new Error(error.response?.data?.message || 'Failed to send verification code');
    }
  }

  /**
   * V2: Attach authentication - Verify OTP
   * Verifies OTP and returns user data
   * mode: 'new' for signup, 'existing' for login
   */
  async attachAuth(
    iden: string,
    mode: 'new' | 'existing',
    payload: string,
    token: string
  ): Promise<AttachAuthResponse['data']> {
    try {
      const deviceToken = this.getDeviceToken();
      const normalizedIden = iden.includes('@') ? iden.trim().toLowerCase() : iden.trim();
      const normalizedToken = token.trim().toUpperCase();
      
      const requestPayload = {
        iden: normalizedIden,
        mode,
        payload: payload ? '***' : '', // Mask payload for security
        token: '***', // Mask OTP token for security
      };
      
      /*console.log('🔵 [API REQUEST] /v2/auth/attach - Attach Authentication (Verify OTP):', {
        endpoint: '/v2/auth/attach',
        method: 'POST',
        request: requestPayload,
        actualMode: mode,
        headers: { [this.DEVICE_TOKEN_HEADER]: deviceToken ? '***' : 'missing' }
      });*/
      
      const response = await authApi.post<AttachAuthResponse>(
        '/v2/auth/attach',
        {
          iden: normalizedIden,
          mode,
          payload,
          token: normalizedToken,
        },
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      //console.log('🟢 [API RESPONSE] /v2/auth/attach - Attach Authentication (Verify OTP):');
      //console.log('  Status:', response.status);
      //console.log('  Result:', response.data.result);
      //console.log('  Message:', response.data.message);
      //console.log('  Mode:', mode);
      //if (response.data.data?.user) {
      //  console.log('  User Data:');
      //  console.log('    UUID:', response.data.data.user.uuid);
      //  console.log('    Name:', response.data.data.user.name);
      //  console.log('    Email Addresses:', response.data.data.user.email_addresses);
      //  console.log('    Mobile Numbers:', response.data.data.user.mobile_numbers);
      //}
      //console.log('  Full Response:', JSON.stringify({
      //  result: response.data.result,
      //  message: response.data.message,
      //  data: response.data.data,
      //  notifications: response.data.notifications,
      //  meta: response.data.meta
      //}, null, 2));

      if (!response.data.result || !response.data.data) {
        throw new Error(response.data.message || 'Authentication failed');
      }

      return response.data.data;
    } catch (error: any) {
      console.error('🔴 [API ERROR] /v2/auth/attach - Attach Authentication (Verify OTP):');
      console.error('  Status:', error.response?.status);
      console.error('  Error Response:', JSON.stringify(error.response?.data, null, 2));
      console.error('  Error Message:', error.message);
      throw new Error(error.response?.data?.message || 'Invalid verification code');
    }
  }

  /**
   * V2: Check trial eligibility
   * Returns true if user is eligible for trial, false if trial already exists
   */
  async checkTrialEligibility(): Promise<boolean> {
    try {
      const deviceToken = this.getDeviceToken();
      
      /*console.log('🔵 [API REQUEST] /v2/mypara/trial/eligibility - Check Trial Eligibility:', {
        endpoint: '/v2/mypara/trial/eligibility',
        method: 'GET',
        headers: { [this.DEVICE_TOKEN_HEADER]: deviceToken ? '***' : 'missing' }
      });*/
      
      const response = await authApi.get<TrialEligibilityResponse>(
        '/v2/mypara/trial/eligibility',
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      /*console.log('🟢 [API RESPONSE] /v2/mypara/trial/eligibility - Check Trial Eligibility:');
      console.log('  Status:', response.status);
      console.log('  Full Response:', JSON.stringify(response.data, null, 2));
      console.log('  Is Eligible:', response.data.result === true);
      console.log('  Result:', response.data.result);
      console.log('  Message:', response.data.message);*/

      // If result is true and status is 200, user is eligible
      return response.data.result === true;
    } catch (error: any) {
      // If status is 500 and result is false, trial already exists
      /*if (error.response?.status === 500 && error.response?.data?.result === false) {
        console.log('🟡 [API RESPONSE] /v2/mypara/trial/eligibility - Trial Already Exists:');
        console.log('  Status:', error.response?.status);
        console.log('  Full Response:', JSON.stringify(error.response?.data, null, 2));
        console.log('  Is Eligible: false');
        return false;
      }
      console.error('🔴 [API ERROR] /v2/mypara/trial/eligibility - Check Trial Eligibility:');
      console.error('  Status:', error.response?.status);
      console.error('  Error Response:', JSON.stringify(error.response?.data, null, 2));
      console.error('  Error Message:', error.message);*/
      throw new Error(error.response?.data?.message || 'Failed to check trial eligibility');
    }
  }

  /**
   * V2: Request trial
   * Requests a 7-day trial for the user
   */
  async requestTrial(): Promise<boolean> {
    try {
      const deviceToken = this.getDeviceToken();
      
      /*console.log('🔵 [API REQUEST] /v2/mypara/trial/request - Request Trial:', {
        endpoint: '/v2/mypara/trial/request',
        method: 'POST',
        request: {},
        headers: { [this.DEVICE_TOKEN_HEADER]: deviceToken ? '***' : 'missing' }
      });*/
      
      const response = await authApi.post<TrialRequestResponse>(
        '/v2/mypara/trial/request',
        {},
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      /*console.log('🟢 [API RESPONSE] /v2/mypara/trial/request - Request Trial:');
      console.log('  Status:', response.status);
      console.log('  Full Response:', JSON.stringify(response.data, null, 2));
      console.log('  Trial Requested:', response.data.result === true);
      console.log('  Result:', response.data.result);
      console.log('  Message:', response.data.message);*/

      // If result is true and status is 200, trial was requested successfully
      return response.data.result === true;
    } catch (error: any) {
      // If status is 500 and result is false, trial already exists
      /*if (error.response?.status === 500 && error.response?.data?.result === false) {
        console.log('🟡 [API RESPONSE] /v2/mypara/trial/request - Trial Already Exists:');
        console.log('  Status:', error.response?.status);
        console.log('  Full Response:', JSON.stringify(error.response?.data, null, 2));
        console.log('  Trial Requested: false');
        return false;
      }
      console.error('🔴 [API ERROR] /v2/mypara/trial/request - Request Trial:');
      console.error('  Status:', error.response?.status);
      console.error('  Error Response:', JSON.stringify(error.response?.data, null, 2));
      console.error('  Error Message:', error.message);*/
      throw new Error(error.response?.data?.message || 'Failed to request trial');
    }
  }

  /**
   * V2: Get subscriptions
   * Returns subscription data including uuid, start_time, end_time
   */
  async getSubscriptions(): Promise<SubscriptionData[]> {
    try {
      const deviceToken = this.getDeviceToken();
      
      /*console.log('🔵 [API REQUEST] /v2/mypara/subscriptions - Get Subscriptions:', {
        endpoint: '/v2/mypara/subscriptions',
        method: 'GET',
        headers: { [this.DEVICE_TOKEN_HEADER]: deviceToken ? '***' : 'missing' }
      });*/
      
      const response = await authApi.get<SubscriptionsResponse>(
        '/v2/mypara/subscriptions',
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      /*console.log('🟢 [API RESPONSE] /v2/mypara/subscriptions - Get Subscriptions:');
      console.log('  Status:', response.status);
      console.log('  Result:', response.data.result);
      console.log('  Message:', response.data.message);
      console.log('  Subscription Count:', response.data.data?.length || 0);
      if (response.data.data && response.data.data.length > 0) {
        console.log('  Subscriptions:');
        response.data.data.forEach((sub, index) => {
          const isActive = new Date(sub.end_time) > new Date();
          console.log(`    [${index + 1}] UUID: ${sub.uuid}`);
          console.log(`        Start Time: ${sub.start_time}`);
          console.log(`        End Time: ${sub.end_time}`);
          console.log(`        Is Active: ${isActive}`);
        });
      }
      console.log('  Full Response:', JSON.stringify(response.data, null, 2));*/

      if (!response.data.result || !response.data.data) {
        throw new Error(response.data.message || 'Failed to get subscriptions');
      }

      return response.data.data;
    } catch (error: any) {
      console.error('🔴 [API ERROR] /v2/mypara/subscriptions - Get Subscriptions:');
      console.error('  Status:', error.response?.status);
      console.error('  Error Response:', JSON.stringify(error.response?.data, null, 2));
      console.error('  Error Message:', error.message);
      throw new Error(error.response?.data?.message || 'Failed to get subscriptions');
    }
  }

  /**
   * V2: OAuth Init - Initialize OAuth flow
   * Returns OAuth URL to redirect user to
   * provider: 'google' | 'facebook' | etc.
   */
  async oauthInit(provider: string, redirectUrl: string): Promise<string> {
    try {
      const deviceToken = this.getDeviceToken();
      
      const requestPayload = { redirect_url: redirectUrl };
      /*console.log('🔵 [API REQUEST] /v2/auth/oauth/:provider/init - OAuth Init:', {
        endpoint: `/v2/auth/oauth/${provider}/init`,
        method: 'POST',
        request: requestPayload,
        headers: { [this.DEVICE_TOKEN_HEADER]: deviceToken ? '***' : 'missing' }
      });*/
      
      const response = await authApi.post<OAuthInitResponse>(
        `/v2/auth/oauth/${provider}/init`,
        requestPayload,
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      /*console.log('🟢 [API RESPONSE] /v2/auth/oauth/:provider/init - OAuth Init:');
      console.log('  Status:', response.status);
      console.log('  Result:', response.data.result);
      console.log('  Message:', response.data.message);
      console.log('  OAuth URL:', response.data.data);
      console.log('  Full Response:', JSON.stringify(response.data, null, 2));
      */
      if (!response.data.result || !response.data.data) {
        throw new Error(response.data.message || 'Failed to initialize OAuth');
      }

      return response.data.data;
    } catch (error: any) {
      console.error('🔴 [API ERROR] /v2/auth/oauth/:provider/init - OAuth Init:');
      console.error('  Status:', error.response?.status);
      console.error('  Error Response:', JSON.stringify(error.response?.data, null, 2));
      console.error('  Error Message:', error.message);
      throw new Error(error.response?.data?.message || 'Failed to initialize OAuth');
    }
  }

  /**
   * V2: OAuth Callback - Complete OAuth flow with code
   * Returns success status
   * provider: 'google' | 'facebook' | etc.
   */
  async oauthCallback(provider: string, code: string, redirectUrl?: string): Promise<boolean> {
    try {
      const deviceToken = this.getDeviceToken();

      const finalRedirectUrl =
        redirectUrl ||
        (typeof window !== 'undefined'
          ? `${window.location.origin}/auth/google/callback`
          : undefined);

      if (!finalRedirectUrl) {
        throw new Error('Missing redirect URL for OAuth callback');
      }

      const requestPayload = { code, redirect_url: finalRedirectUrl };
      /*console.log('🔵 [API REQUEST] /v2/auth/oauth/:provider/callback - OAuth Callback:', {
        endpoint: `/v2/auth/oauth/${provider}/callback`,
        method: 'POST',
        request: { code: '***MASKED***', redirect_url: finalRedirectUrl },
        headers: { [this.DEVICE_TOKEN_HEADER]: deviceToken ? '***' : 'missing' }
      });*/
      
      const response = await authApi.post<OAuthCallbackResponse>(
        `/v2/auth/oauth/${provider}/callback`,
        requestPayload,
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      /*console.log('🟢 [API RESPONSE] /v2/auth/oauth/:provider/callback - OAuth Callback:');
      console.log('  Status:', response.status);
      console.log('  Full Response:', JSON.stringify(response.data, null, 2));
      console.log('  Result:', response.data.result);
      console.log('  Message:', response.data.message);*/

      return response.data.result === true;
    } catch (error: any) {
      console.error('🔴 [API ERROR] /v2/auth/oauth/:provider/callback - OAuth Callback:');
      console.error('  Status:', error.response?.status);
      console.error('  Error Response:', JSON.stringify(error.response?.data, null, 2));
      console.error('  Error Message:', error.message);
      throw new Error(error.response?.data?.message || 'OAuth callback failed');
    }
  }

  /**
   * V2: Buy subscription
   * Returns redirect_url to open in new tab
   * days: 365 for annual, 30 for monthly
   */
  async buySubscription(days: number): Promise<string> {
    try {
      const deviceToken = this.getDeviceToken();
      
      const response = await authApi.get<BuySubscriptionResponse>(
        `/v2/mypara/buy/${days}`,
        {
          headers: {
            [this.DEVICE_TOKEN_HEADER]: deviceToken,
          },
        }
      );

      if (!response.data.result || !response.data.data?.redirect_url) {
        throw new Error(response.data.message || 'Failed to get payment URL');
      }

      return response.data.data.redirect_url;
    } catch (error: any) {
      console.error('Failed to buy subscription:', error);
      throw new Error(error.response?.data?.message || 'Failed to initiate payment');
    }
  }
}

export const deviceAuthService = new DeviceAuthService();

