export const SETTINGS_KEY = "chat_settings";

export const defaultSettings = {
  num_results: 20,
  include_conversation_history: false,
  max_history_turns: 6,
  max_context_tokens: 12800,
};

// Feature flags
export const USE_FINGERPRINT_AUTH = import.meta.env.VITE_USE_FINGERPRINT_AUTH === 'true';

// Google OAuth
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

export const AUTH_LOGOUT_EVENT = 'auth:logout';
// export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
