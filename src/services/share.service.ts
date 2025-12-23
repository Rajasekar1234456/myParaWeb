import api from '../config/api';
import { authService } from './auth.service';
import { guestAuthService } from './guestAuth.service';

export interface CreateSharedSessionResponse {
  success: boolean;
  share_id: string;
  session_id: string;
  share_url: string;
  created_at: string;
  expires_at: string;
}

export type GetSharedSessionResponse = {
  success: boolean;
  share_id: string;
  created_at?: string;
  expires_at?: string;
  session_data?: {
    total_chats: number;
    chats: any[];
  };
};

class ShareService {
  // Cache to prevent duplicate API calls for the same session
  private sharePromises: Map<string, Promise<CreateSharedSessionResponse>> = new Map();

  /**
   * Create a shareable link for a session
   * Prevents duplicate calls for the same sessionId
   */
  async createSharedSession(sessionId: string): Promise<CreateSharedSessionResponse> {
    // If a request for this session is already in progress, return the existing promise
    if (this.sharePromises.has(sessionId)) {
      return this.sharePromises.get(sessionId)!;
    }

    // Create new promise
    const promise = (async () => {
      try {
        const token = authService.getToken();
        const guestUser = guestAuthService.getGuestUser();
        
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        
        if (token && authService.validateToken()) {
          headers['Authorization'] = `Bearer ${token}`;
        } else if (guestUser?.email) {
          headers['X-Guest-Email'] = guestUser.email;
          if (guestUser.session_id) {
            headers['X-Guest-Session-Id'] = guestUser.session_id;
          }
        }
        
        const response = await api.post<CreateSharedSessionResponse>(
          `/api/v1/judgment/chat/session/${sessionId}/share`,
          {},
          { headers }
        );
        
        return response.data;
      } finally {
        // Remove from cache after completion (success or error)
        this.sharePromises.delete(sessionId);
      }
    })();

    // Store the promise in cache
    this.sharePromises.set(sessionId, promise);
    
    return promise;
  }
  
  /**
   * Get a shared session (public endpoint, no auth required)
   */
  async getSharedSession(shareId: string): Promise<GetSharedSessionResponse> {
    const response = await api.get<GetSharedSessionResponse>(
      `/api/v1/judgment/chat/shared/${shareId}`
    );
    
    return response.data;
  }
  
  /**
   * Get the full shareable URL (with current origin)
   */
  getFullShareUrl(shareUrl: string): string {
    const origin = window.location.origin;
    return `${origin}${shareUrl}`;
  }
}

export const shareService = new ShareService();

