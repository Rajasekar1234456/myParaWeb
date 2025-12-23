import api from '../config/api'
import { authService } from './auth.service'
import { guestAuthService } from './guestAuth.service'
import { fingerprintAuthService } from './fingerprintAuth.service'

const NGROK = { 'ngrok-skip-browser-warning': 'true' }

function buildHeaders(opts?: { includeGuestSessionId?: boolean }): Record<string, string> {
  const headers: Record<string, string> = { ...NGROK };

  const isAuthenticated = authService.isAuthenticated()
  const guestUser = guestAuthService.getGuestUser()
  const isGuest = !!guestUser?.is_guest

  // Priority 1: Bearer for registered users
  if (isAuthenticated) {
    const token = authService.getToken();
    if (token && authService.validateToken()) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }
  // Priority 2: Fingerprint headers (if fingerprint user)
  else {
    const fingerprintUser = fingerprintAuthService.getFingerprintUser()
    if (fingerprintUser && fingerprintUser.is_fingerprint) {
      headers['X-Fingerprint-ID'] = fingerprintUser.fingerprint_id
      if (opts?.includeGuestSessionId !== false && fingerprintUser.session_id) {
        headers['X-Fingerprint-Session-ID'] = fingerprintUser.session_id
      }
      return headers
    }
  }
  
  // Priority 3: Email/OTP guest headers
  if (isGuest && guestUser) {
    const guestHeaders = guestAuthService.getGuestHeaders();
    if (guestHeaders['X-Guest-Email']) {
      headers['X-Guest-Email'] = guestHeaders['X-Guest-Email'];
    }
    // Include session ID unless explicitly excluded
    if (opts?.includeGuestSessionId !== false && guestHeaders['X-Guest-Session-ID']) {
      headers['X-Guest-Session-ID'] = guestHeaders['X-Guest-Session-ID'];
    }
  }

  return headers;
}

export interface ChatSession {
  session_id: string
  first_query?: string | null
  last_query?: string | null
  last_activity?: string | null
  deleted?: boolean
  project_id?: string | null
}

export interface ChatSessionsResponse {
  data?: { sessions?: ChatSession[] }
  sessions?: ChatSession[]
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
  meta?: {
    tokens?: number | string
    model?: string
    provider?: string
    related_question?: string
    sources?: string[]
    additional_sources?: string[]
  }
}

export interface ChatSessionDetail {
  session_id: string
  messages: ChatMessage[]
}

// Helper functions
function normalizeDate(input: any): string | null {
  if (!input) return null
  const d = new Date(input)
  return isNaN(d.getTime()) ? null : d.toISOString()
}

function normalizeSessions(payload: any): ChatSession[] {
  const raw =
    (payload?.data && payload?.data?.sessions) ??
    payload?.sessions ??
    (Array.isArray(payload) ? payload : [])

  if (!Array.isArray(raw)) return []

  return raw
    .map((s: any) => {
      const session_id =
        s.session_id || s.id || s._id || s.sessionId || s.chat_session_id || ''
      if (!String(session_id)) return null

      const last_activity =
        normalizeDate(s.last_activity) ||
        normalizeDate(s.last_updated) ||
        normalizeDate(s.updated_at) ||
        normalizeDate(s.last_activity_ist) ||
        normalizeDate(s.created_at)

      const first_query =
        s.first_query ??
        s.initial_query ??
        s.firstQuestion ??
        null

      const last_query =
        s.last_query ??
        s.lastQuestion ??
        // fallback only if backend doesn't provide last_query
        (s.first_query ? null : (s.summary ?? null))

      const deleted = Boolean(s.deleted)
      
      const project_id = s.project_id ?? null

      const out: ChatSession = { session_id, first_query, last_query, last_activity, deleted, project_id }
      return out
    })
    .filter(Boolean) as ChatSession[]
}

class SessionHistoryService {
  async listSessions(opts?: {
    limit?: number
    include_deleted?: boolean
    user_id?: string
  }): Promise<ChatSession[]> {
    const user_id = opts?.user_id ?? ''
    
    //console.log('📡 listSessions called with user_id:', user_id?.substring(0, 20))
    
    // Enhanced validation with proper guest auth checking
    if (!user_id || user_id.trim() === '' || user_id === 'anonymous') {
      //console.log('❌ BLOCKED: Invalid user_id')
      return this.getOptimisticSession()
    }

    const isAuthenticated = authService.isAuthenticated()
    const guestUser = guestAuthService.getGuestUser()
    const fingerprintUser = fingerprintAuthService.getFingerprintUser()
    
    // Check for EITHER email guest OR fingerprint user
    const hasValidEmailGuestAuth = !!(guestUser && guestUser.is_guest && guestUser.email)
    const hasValidFingerprintAuth = !!(fingerprintUser && fingerprintUser.is_fingerprint && fingerprintUser.fingerprint_id)
    const hasValidGuestAuth = hasValidEmailGuestAuth || hasValidFingerprintAuth

    /*console.log('🔐 Auth check:', { 
      isAuthenticated, 
      hasValidEmailGuestAuth,
      hasValidFingerprintAuth,
      hasValidGuestAuth
    })*/

    if (!isAuthenticated && !hasValidGuestAuth) {
      //console.log('❌ BLOCKED: No valid authentication')
      return this.getOptimisticSession()
    }

    const payload = {
      limit: opts?.limit ?? 5000,
      include_deleted: opts?.include_deleted ?? false,
      user_id: user_id,
    }

    //console.log('✅ Making sessions API call with payload:', payload)

    try {
      const { data } = await api.post<ChatSessionsResponse>(
        '/api/v1/judgment/chat/sessions',
        payload,
        { headers: buildHeaders() }
      )

      const sessions = normalizeSessions(data)
      //console.log('✅ Sessions API response:', sessions.length, 'sessions', sessions.slice(0, 2))

      if (sessions.length > 0) {
        return this.sortAndDeduplicate(sessions)
      }

      return this.getOptimisticSession()
    } catch (error: any) {
      console.error('❌ Sessions API call failed:', error?.response?.status, error?.response?.data?.detail || error.message)
      
      const status = error?.response?.status
      const detail = error?.response?.data?.detail

      if (status === 401 && guestUser) {
        //console.log('🚨 Guest authentication may have expired')
      } else if (status === 403) {
        if (guestUser) {
          //console.log('⚠️ Guest access forbidden - possibly usage limit reached')
        }
      }

      // Return optimistic session on non-critical errors for guests
      if (guestUser && (status === 404 || status === 403)) {
        return this.getOptimisticSession()
      }

      // For authenticated users with 401, return empty to trigger login
      if (status === 401 && isAuthenticated) {
        return []
      }

      return this.getOptimisticSession()
    }
  }

  private getOptimisticSession(): ChatSession[] {
    // Don't show "New Session" for fingerprint users with no history
    const fingerprintUser = fingerprintAuthService.getFingerprintUser()
    if (fingerprintUser && fingerprintUser.is_fingerprint) {
      //console.log('🚫 No session history for fingerprint user - returning empty array')
      return []
    }
    
    // For email users, show optimistic session if they have a session_id
    const sid = sessionStorage.getItem('session_id')
    if (sid) {
      //console.log('🔄 Returning optimistic session for email user:', sid.substring(0, 8))
      return [{
        session_id: sid,
        first_query: 'New Session',
        last_query: null,
        last_activity: new Date().toISOString(),
        deleted: false,
        project_id: null
      }]
    }
    return []
  }

  private sortAndDeduplicate(sessions: ChatSession[]): ChatSession[] {
    const seen = new Set<string>()
    const deduped = sessions.filter((s) => {
      if (!s.session_id) return false
      if (seen.has(s.session_id)) return false
      seen.add(s.session_id)
      return true
    })

    return deduped.sort(
      (a, b) =>
        new Date(b.last_activity ?? 0).getTime() - new Date(a.last_activity ?? 0).getTime()
    )
  }

  shouldFetchSessions(): boolean {
    const isAuthenticated = authService.isAuthenticated()
    
    // For authenticated users - always fetch
    if (isAuthenticated) {
      //console.log('✅ shouldFetchSessions: TRUE (authenticated)')
      return true
    }
    
    // For guest users - check if we have valid user_id
    const guestUser = guestAuthService.getGuestUser()
    const fingerprintUser = fingerprintAuthService.getFingerprintUser()
    
    /*console.log('🔍 shouldFetchSessions check:', {
      guestUser: guestUser ? { is_guest: guestUser.is_guest, has_email: !!guestUser.email } : null,
      fingerprintUser: fingerprintUser ? { 
        is_fingerprint: fingerprintUser.is_fingerprint, 
        fingerprint_id: fingerprintUser.fingerprint_id?.substring(0, 8),
        linked_email: fingerprintUser.linked_email
      } : null,
      user_id_storage: sessionStorage.getItem('user_id')?.substring(0, 8)
    })*/
    
    // Check for Email/OTP guest users (only need email, NOT session_id)
    const hasValidEmailGuestAuth = !!(guestUser && guestUser.is_guest && guestUser.email)
    
    // Check for fingerprint users (only need fingerprint_id, NOT session_id)
    // BUT skip if they have linked_email (they upgraded to trial, should use email login)
    const hasValidFingerprintAuth = !!(
      fingerprintUser && 
      fingerprintUser.is_fingerprint && 
      fingerprintUser.fingerprint_id &&
      !fingerprintUser.linked_email  // Skip if upgraded to trial
    )
    
    // Also check user_id in storage as fallback
    // BUT skip if fingerprint user has linked_email (upgraded to trial)
    const user_id = sessionStorage.getItem('user_id') || ''
    const hasUserIdInStorage = !!(
      user_id && 
      user_id !== 'anonymous' &&
      (!fingerprintUser || !fingerprintUser.linked_email)  // Skip if fingerprint user upgraded
    )
    
    const result = hasValidEmailGuestAuth || hasValidFingerprintAuth || hasUserIdInStorage
    /*console.log(result ? '✅ shouldFetchSessions: TRUE' : '❌ shouldFetchSessions: FALSE', {
      hasValidEmailGuestAuth,
      hasValidFingerprintAuth,
      hasUserIdInStorage
    })*/
    
    // Fetch if we have ANY valid user identification
    return result
  }

  async getSessionDetail(sessionId: string): Promise<ChatSessionDetail> {
    try {
      //console.log('📋 Fetching session detail for:', sessionId)
      
      const { data } = await api.get(
        `/api/v1/judgment/chat/session/${encodeURIComponent(sessionId)}`,
        { 
          params: { full_content: true }, 
          headers: buildHeaders() 
        }
      )

      const raw: any[] = (data as any).chats ?? (data as any).messages ?? []
      const out: ChatMessage[] = []

      for (const c of raw) {
        const baseId = c.id ?? c._id ?? Math.random().toString(36).slice(2)
        const ts: string =
          c.created_at ?? c.timestamp ?? c.timestamp_ist ?? new Date().toISOString()

        const userText =
          c.user_query ?? c.user_text ?? c.question ?? c.query ?? c.prompt ?? c.input ?? ''
        if (String(userText).trim()) {
          out.push({ id: `${baseId}-u`, role: 'user', content: userText, created_at: ts })
        }

        const assistantText =
          c.llm_response ??
          c.answer ??
          c.judgment ??
          c.response ??
          c.reply ??
          c.output ??
          c.assistant_text ??
          ''
        if (String(assistantText).trim()) {
          out.push({
            id: `${baseId}-a`,
            role: 'assistant',
            content: assistantText,
            created_at: ts,
            meta: {
              tokens: c.metadata?.total_tokens ?? c.total_tokens,
              model: c.metadata?.model ?? c.model,
              provider: c.metadata?.provider ?? c.provider,
              related_question: c.metadata?.related_question,
              sources: c.metadata?.sources,
              additional_sources: c.metadata?.additional_sources,
            },
          })
        }
      }

      //console.log('✅ Session detail fetched successfully:', out.length, 'messages')
      return { session_id: (data as any).session_id ?? sessionId, messages: out }
    } catch (err: any) {
      const status = err?.response?.status
      const detail: string = err?.response?.data?.detail || ''
      
      console.error('❌ Failed to fetch session detail:', status, detail)
      
      // Treat "no chats for this session" as empty state instead of error
      if (status === 404 || /no chats? found/i.test(detail)) {
        return { session_id: sessionId, messages: [] }
      }
      
      // Enhanced error handling for guests
      if (status === 401) {
        const guestUser = guestAuthService.getGuestUser()
        if (guestUser) {
          //console.log('🚨 Guest session may have expired for session detail')
        }
      }
      
      throw err
    }
  }

  async deleteSession(sessionId: string, opts?: { delete_chats?: boolean }): Promise<void> {
    try {
      //console.log('🗑️ Deleting session:', sessionId)
      
      await api.delete(
        `/api/v1/judgment/chat/session/${encodeURIComponent(sessionId)}`,
        {
          data: { delete_chats: opts?.delete_chats ?? false },
          headers: buildHeaders(),
        }
      )
      
      //console.log('✅ Session deleted successfully')
    } catch (err: any) {
      const status = err?.response?.status
      const msg = err?.response?.data?.detail || err?.message || 'Delete failed'
      
      console.error('❌ Failed to delete session:', status, msg)
      throw new Error(`Delete failed${status ? ` (${status})` : ''}: ${msg}`)
    }
  }
}

export const sessionHistoryService = new SessionHistoryService()