import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from 'react';
import {
  Box,
  Stack,
  Typography,
  TextField,
  IconButton,
  CircularProgress,
  Paper,
  Divider,
  Tooltip,
} from '@mui/material';
// import DownloadIcon from '@mui/icons-material/Download'
import '../styles/Home.css';
import '../styles/lexy-chat.css';
import FreeQuestionsOverModal from './FreeQuestionsOverModal';
import SignupModal from './SignupModal';
import ViewPlans from './ViewPlans';
import VerificationCode from './VerificationCode';
import TrialEndedModal from './TrialEndedModal';
import ConfigDialog from '../components/ConfigDialog';
import type { AppConfig } from '../components/ConfigDialog';
import ResponseCard from '../components/chat/ChatResponse';
import { GuestAuthDialog } from '../components/GuestAuthDialog';
import { GuestUsageBanner } from '../components/GuestUsageBanner';
import { useGuestAuth } from '../hooks/useGuestAuth';
import { useUserPilot } from '../hooks/useUserPilot';
import UserPilot from '../components/UserPilot';
import api from '../config/api';
import { authService } from '../services/auth.service';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { exportSessionToPdf } from '../utils/pdfExport';
// import { useSidebar } from '../components/Layout'; // Not currently used
import { Copy } from '../../public/images';
import SessionExpiredModal from '../components/SessionExpiredModal';
import { analytics } from '../utils/analytics';
import AttentionModal from '../components/AttentionModal';
import { useAuth } from '../contexts/AuthContext';

// Constants
const DEFAULT_CONFIG: AppConfig = {
  numberOfResults: 30,
  maxHistoryTurns: 6,
  maxContextTokens: 12800,
};
const FETCH_DEDUP_WINDOW_MS = 1500;
const NGROK_BYPASS_HEADER = { 'ngrok-skip-browser-warning': 'true' };
const ATTENTION_STORAGE_KEY = 'mypara_ats';
// REMOVED: STREAMING_WORD_INTERVAL, MIN_WORDS_PER_CHUNK, MAX_WORDS_PER_CHUNK
// No longer needed as we stream content directly from backend without simulation

const sendIconSrc = '/images/Search.svg';
const settingsIconSrc = '/images/Settings.svg';

// Types
type Msg = { role: 'user' | 'assistant'; content: string; meta?: any };

// Utils
const withNgrokBypass = (url: string) =>
  url.includes('ngrok-') || url.includes('ngrok-free.app')
    ? url + (url.includes('?') ? '&' : '?') + 'ngrok-skip-browser-warning=true'
    : url;

// Session fetch deduplication
const lastSessionFetchAt = new Map<string, number>();
const shouldFetchSession = (sid: string, force?: boolean) => {
  if (force) return true;
  const now = Date.now();
  const last = lastSessionFetchAt.get(sid) || 0;
  if (now - last < FETCH_DEDUP_WINDOW_MS) return false;
  lastSessionFetchAt.set(sid, now);
  return true;
};

export const Home = React.memo(() => {
  // Get sidebar state from context - note: sidebar state available via useSidebar() if needed
  // const { isMobileOnly } = useSidebar();

  // Refs for autostart state management
  const startedRef = useRef(false);
  const autostartAttemptedRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const chatRef = useRef<HTMLDivElement | null>(null);
  const lastFetchedSidRef = useRef<string | null>(null);
  const messagesSetRef = useRef(false); // Track if messages were already set
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const usageUpdatedRef = useRef(false); // Track if usage was already updated for current question
  const prevStreamingRef = useRef(false); // Track previous streaming state

  // Core state
  const [chatActive, setChatActive] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [inputValue, setInputValue] = useState('');

  // UI state
  const [stickToBottom, setStickToBottom] = useState(true);
  const [loadingSessionDetail, setLoadingSessionDetail] = useState(false);

  // Autostart state
  const [pendingNewSession, setPendingNewSession] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [preparedForPending, setPreparedForPending] = useState(false);
  const [autostartProcessed, setAutostartProcessed] = useState(false);

  // Dialog state
  const [configOpen, setConfigOpen] = useState(false);
  const [guestAuthOpen, setGuestAuthOpen] = useState(false);
  const [limitDialogOpen, setLimitDialogOpen] = useState(false);
  const [signupModalOpen, setSignupModalOpen] = useState(false);
  const [viewPlansModalOpen, setViewPlansModalOpen] = useState(false);
  const [verificationModalOpen, setVerificationModalOpen] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState<string>('');
  const [verificationTempPayload, setVerificationTempPayload] =
    useState<string>('');
  const [verificationMode, setVerificationMode] = useState<'new' | 'existing'>(
    'new',
  );
  const [trialEndedModalOpen, setTrialEndedModalOpen] = useState(false);
  const [attentionOpen, setAttentionOpen] = useState(false);

  // Config state
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [activeSession, setActiveSession] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);

  // PDF export state
  // const [exportingPDF, setExportingPDF] = useState(false) // REMOVED

  // Hooks
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // PDF Export Handler - backend PDF generation using WeasyPrint
  const handleExportPDF = useCallback(async () => {
    const sessionId =
      activeSession ||
      searchParams.get('session_id') ||
      sessionStorage.getItem('session_id') ||
      '';

    if (!sessionId) {
      alert('No session to export');
      return;
    }

    if (messages.length === 0) {
      alert('No messages to export');
      return;
    }

    //console.log('Starting PDF export for session:', sessionId);

    try {
      // Export using backend API
      await exportSessionToPdf(sessionId, messages);
      //console.log('PDF export completed successfully');
    } catch (error: any) {
      console.error('Failed to export PDF:', error);
      // Error already shown in exportSessionToPdf
    }
  }, [activeSession, searchParams, messages]);
  const {
    guestUser,
    updateGuestUser,
    incrementUsage,
    isGuest,
    isTrial,
    isTrialExpired,
    canAskQuestion,
    getGuestHeaders,
    validateGuestSession,
    clearGuestUserGlobal,
    loading: guestLoading,
  } = useGuestAuth();

  // User onboarding tour
  const { shouldShowTour, completeTour, skipTour } = useUserPilot();
  const { user } = useAuth();

  const isisAuthenticatedUser =
    !user && guestUser?.email && guestUser?.access_type === 'trial';
  const showAttentionModal = !(user || isisAuthenticatedUser);

  // Debug log guest user state
  React.useEffect(() => {
    /*console.log('🏠 Home.tsx - Guest State:', {
      guestUser: guestUser ? {
        email: guestUser.email,
        fingerprint_id: guestUser.fingerprint_id?.substring(0, 8),
        access_type: guestUser.access_type,
        is_fingerprint: guestUser.is_fingerprint,
        remaining_questions: guestUser.remaining_questions
      } : null,
      isTrial,
      isGuest,
      isAuthenticated: authService.isAuthenticated()
    })*/
  }, [guestUser, isTrial, isGuest]);

  // Derived state
  const userId =
    sessionStorage.getItem('user_id') || authService.getUser()?.email || '';
  const isAuthenticated = authService.isAuthenticated();
  const guestMode = !isAuthenticated && isGuest;
  const viewerId: string = isAuthenticated ? userId : guestUser?.email ?? '';
  const isAnonymous = !isAuthenticated && !isGuest;
  const canSendMessage =
    !streaming &&
    (isAuthenticated || isAnonymous || (guestMode && canAskQuestion));

  // Check for autostart params
  const autostartParams = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const shouldAutostart = params.get('autostart') === '1';
    const q = (params.get('q') || '').trim();
    return shouldAutostart && q ? { question: q } : null;
  }, [location.search]);

  // Memoized values
  const makePayload = useCallback(
    (question: string, sid: string) => ({
      include_conversation_history: false,
      max_context_tokens: config.maxContextTokens,
      max_history_turns: config.maxHistoryTurns,
      num_results: config.numberOfResults,
      query: question,
      session_id: sid,
      user_id: viewerId,
    }),
    [config, viewerId],
  );

  const getAuthHeaders = useCallback(() => {
    const headers: Record<string, string> = { ...NGROK_BYPASS_HEADER };

    if (isAuthenticated) {
      const token = authService.getToken();
      if (token && authService.validateToken()) {
        headers['Authorization'] = `Bearer ${token}`;
        //console.log('🔐 Using Bearer token for API calls')
      }
    } else if (guestMode && guestUser) {
      const guestHeaders = getGuestHeaders();
      Object.assign(headers, guestHeaders);
      //console.log('👤 Using guest headers for API calls:', guestHeaders)
    }

    return headers;
  }, [isAuthenticated, guestMode, guestUser, getGuestHeaders]);

  const handleAttentionClose = useCallback(() => {
    localStorage.setItem(ATTENTION_STORAGE_KEY, 'true');
    setAttentionOpen(false);
  }, []);

  // Show attention modal only for users who are not logged in and haven't dismissed it before
  useEffect(() => {
    if (showAttentionModal) {
      try {
        const hasSeen = localStorage.getItem(ATTENTION_STORAGE_KEY);
        if (!hasSeen) {
          setAttentionOpen(true);
        }
      } catch {
        // If localStorage is unavailable, still show modal once in this session
        setAttentionOpen(true);
      }
    } else {
      setAttentionOpen(false);
    }
  }, []);

  const resolvedSessionId = useMemo(
    () =>
      activeSession ||
      searchParams.get('session_id') ||
      sessionStorage.getItem('session_id') ||
      '',
    [activeSession, searchParams],
  );

  // Helper functions
  const chatsToMessages = useCallback((detail: any): Msg[] => {
    const chats = Array.isArray(detail?.chats) ? detail.chats : [];
    const out: Msg[] = [];
    for (const ch of chats) {
      const chatId = ch?.metadata?.chat_id;
      const feedback = ch?.feedback;
      if (ch?.user_query) {
        out.push({ role: 'user', content: ch.user_query });
      }
      if (ch?.llm_response) {
        out.push({
          role: 'assistant',
          content: ch.llm_response,
          meta: {
            tokens: ch?.metadata?.total_tokens,
            model: ch?.metadata?.model,
            provider: ch?.metadata?.provider,
            sources: ch?.metadata?.sources,
            additional_sources: ch?.metadata?.additional_sources,
            related_question: ch?.metadata?.related_question,
            chat_id: chatId,
            feedback,
          },
        });
      }
    }
    return out;
  }, []);

  const updateQuestionUsage = useCallback(async () => {
    // CRITICAL: For authenticated users (Google OAuth), guestUser might be null in React state
    // but guest_user exists in localStorage. Get email from either source.
    const userEmail =
      guestUser?.email ||
      (isAuthenticated ? authService.getUser()?.email : null);
    const fingerprintId = guestUser?.fingerprint_id;

    /*console.log('💡 updateQuestionUsage:', { 
      guestUserEmail: guestUser?.email,
      authUserEmail: authService.getUser()?.email,
      finalEmail: userEmail,
      fingerprintId,
      isAuthenticated 
    })*/

    if (userEmail || fingerprintId) {
      // Check if trial has expired before making API call (for email users)
      if (isTrial && isTrialExpired()) {
        setTrialEndedModalOpen(true);
        return;
      }

      try {
        //console.log('📞 Calling incrementUsage...')
        await incrementUsage();
        //console.log('✅ incrementUsage completed')
      } catch (e: any) {
        console.error('❌ Failed to update question usage:', e);

        // Handle trial expired error (backend check)
        if (e.message === 'TRIAL_EXPIRED') {
          setTrialEndedModalOpen(true);
        }
        // Handle limit reached for free users
        if (e.message?.includes('limit') || e.message?.includes('LIMIT')) {
          setLimitDialogOpen(true);
        }
      }
    } else {
      console.warn('⚠️ No email or fingerprint ID to increment usage');
    }
  }, [
    guestUser?.email,
    guestUser?.fingerprint_id,
    incrementUsage,
    isTrial,
    isTrialExpired,
    isAuthenticated,
  ]);

  // REMOVED: streamFormattedText and simulateFormattedStreaming functions
  // These are no longer needed as we now stream content directly from the backend
  // in real-time using SSE JSON format with metadata

  const streamRealResponse = useCallback(
    async (question: string, sid: string) => {
      //console.log('🌊 Starting optimized real-time stream for question:', question, 'session:', sid)
      setStreaming(true);
      const base = api?.defaults?.baseURL || '';
      const url = withNgrokBypass(`${base}/api/v1/judgment/query/stream`);

      // Cleanup previous request
      if (controllerRef.current) controllerRef.current.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      let questionUsageUpdated = false;
      let accumulatedMetadata: any = {};

      try {
        // Build headers - ensure guest headers are included
        const headers = {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...getAuthHeaders(), // This now properly includes guest headers
        };

        //console.log('📡 Making streaming request with optimized SSE JSON format')

        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(makePayload(question, sid)),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errorText = await res.text().catch(() => '');
          console.error('❌ Streaming request failed:', res.status, errorText);

          // Handle specific guest auth errors
          if (res.status === 401 && guestMode) {
            throw new Error(
              'Guest authentication expired. Please verify your email again.',
            );
          } else if (
            res.status === 403 &&
            (guestMode || guestUser?.is_fingerprint)
          ) {
            // 🔒 SECURITY: Parse error response to get actual DB values
            try {
              const errorData = JSON.parse(errorText);
              const dbRemainingQuestions =
                errorData?.detail?.remaining_questions ?? 0;
              const dbAccessType = errorData?.detail?.access_type;

              /*console.log('🔒 SECURITY: Syncing with DATABASE:', {
              remaining_questions: {
                localStorage_before: guestUser?.remaining_questions,
                database_actual: dbRemainingQuestions
              },
              access_type: {
                localStorage_before: guestUser?.access_type,
                database_actual: dbAccessType
              }
            })*/

              // Update BOTH local/session storage AND React state
              if (guestUser?.is_fingerprint) {
                const { fingerprintAuthService } = await import(
                  '../services/fingerprintAuth.service'
                );
                fingerprintAuthService.updateFingerprintUser({
                  remaining_questions: dbRemainingQuestions,
                });
                //console.log('💾 Updated localStorage/sessionStorage with DB value:', dbRemainingQuestions)

                // ✅ CRITICAL: Also update React state to trigger UI re-render (banner)
                updateGuestUser({
                  ...guestUser,
                  remaining_questions: dbRemainingQuestions,
                });
                //console.log('🔄 Updated React state → Banner will re-render now')
              } else if (guestUser) {
                const updates: any = {
                  ...guestUser,
                  remaining_questions: dbRemainingQuestions,
                };
                // If trial expired, update access_type
                if (
                  dbAccessType === 'trial_expired' ||
                  dbAccessType === 'trial'
                ) {
                  updates.access_type = dbAccessType;
                }
                updateGuestUser(updates);
                //console.log('🔄 Updated React state for email user → Banner will re-render')
              }
            } catch (parseError) {
              console.error('Failed to parse 403 response:', parseError);
            }

            // Show limit dialog and clean up UI
            //console.log('🚫 Limit reached (DB enforced) - showing dialog')
            setLimitDialogOpen(true);
            setStreaming(false);
            setMessages((prev) => prev.slice(0, -2)); // Remove question + empty response
            return; // Exit gracefully
          }

          throw new Error(
            `HTTP ${res.status}: ${errorText || 'Request failed'}`,
          );
        }

        if (!res.body) {
          throw new Error('No response body received');
        }

        // Update usage once for ALL users with guest_user entry (including Google OAuth trial users)
        // CRITICAL FIX: Remove guestMode check - check for guestUser or authenticated user instead
        const shouldUpdateUsage =
          !questionUsageUpdated &&
          !usageUpdatedRef.current &&
          (guestUser || isAuthenticated);
        if (shouldUpdateUsage) {
          try {
            //console.log('🚀 Calling updateQuestionUsage from streamRealResponse')
            await updateQuestionUsage();
            questionUsageUpdated = true;
            usageUpdatedRef.current = true;
            //console.log('✅ Usage updated successfully')
          } catch (usageError) {
            console.error('❌ Failed to update usage:', usageError);
            // Continue with the stream even if usage update fails
          }
        }

        // OPTIMIZED: Stream content directly to UI in real-time
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';

        //console.log('✨ Starting real-time content streaming (no collecting, no re-fetching)')

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });

          const lines = buf.split(/\r?\n/);
          buf = lines.pop() ?? '';

          for (let raw of lines) {
            raw = raw.trim();
            if (!raw) continue;
            if (raw.startsWith('data:')) raw = raw.slice(5).trim();
            if (raw === '[DONE]' || raw === 'DONE') {
              //console.log('✅ Received [DONE] signal')
              continue;
            }

            try {
              const evt = JSON.parse(raw);

              // Handle content delta - stream directly to UI
              if ('delta' in evt && evt.delta) {
                // Use flushSync to force immediate React update (prevents batching delays)
                setMessages((prev) => {
                  const copy = [...prev];
                  for (let i = copy.length - 1; i >= 0; i--) {
                    if (copy[i].role === 'assistant') {
                      copy[i] = {
                        ...copy[i],
                        content: copy[i].content + evt.delta,
                      };
                      break;
                    }
                  }
                  return copy;
                });
              }

              // Handle metadata - update message metadata
              if ('meta' in evt && evt.meta) {
                const isPartial = evt.meta.partial === true;

                if (isPartial) {
                  // Early metadata (sources) - accumulate
                  accumulatedMetadata = {
                    ...accumulatedMetadata,
                    ...evt.meta,
                    partial: undefined, // Remove partial flag from accumulated metadata
                  };
                  //console.log('📦 Received early metadata (sources):', evt.meta.sources?.length || 0)
                } else {
                  // Final metadata - merge with accumulated
                  accumulatedMetadata = {
                    ...accumulatedMetadata,
                    ...evt.meta,
                    partial: undefined,
                  };
                  //console.log('🏁 Received final metadata')
                }

                // Update the assistant message with accumulated metadata
                setMessages((prev) => {
                  const copy = [...prev];
                  for (let i = copy.length - 1; i >= 0; i--) {
                    if (copy[i].role === 'assistant') {
                      copy[i] = {
                        ...copy[i],
                        meta: accumulatedMetadata,
                      };
                      break;
                    }
                  }
                  return copy;
                });
              }

              // Backward compatibility: Handle old format
              if (!('delta' in evt) && !('meta' in evt)) {
                const chunk =
                  evt.text ??
                  evt.content ??
                  evt.choices?.[0]?.delta?.content ??
                  '';
                if (chunk) {
                  setMessages((prev) => {
                    const copy = [...prev];
                    for (let i = copy.length - 1; i >= 0; i--) {
                      if (copy[i].role === 'assistant') {
                        copy[i] = {
                          ...copy[i],
                          content: copy[i].content + chunk,
                        };
                        break;
                      }
                    }
                    return copy;
                  });
                }
              }
            } catch (parseError) {
              // Not JSON, treat as plain text (backward compatibility)
              if (raw) {
                setMessages((prev) => {
                  const copy = [...prev];
                  for (let i = copy.length - 1; i >= 0; i--) {
                    if (copy[i].role === 'assistant') {
                      copy[i] = { ...copy[i], content: copy[i].content + raw };
                      break;
                    }
                  }
                  return copy;
                });
              }
            }
          }
        }

        //console.log('✅ Real-time streaming completed - no re-fetching needed!')
        setChatActive(true);
      } catch (err: any) {
        if (err.name === 'AbortError') return; // Request was cancelled

        console.error('❌ Stream error:', err);

        // Show user-friendly error messages
        let errorMessage = err?.message || String(err);

        if (errorMessage.includes('expired')) {
          errorMessage = '';
          clearGuestUserGlobal();
          setExpired(true);
        } else if (errorMessage.includes('limit')) {
          errorMessage =
            'You have reached your question limit. Please upgrade to continue.';
        } else if (errorMessage.includes('401')) {
          errorMessage = guestMode
            ? 'Authentication required. Please verify your email.'
            : 'Please log in to continue.';
          if (!guestMode) {
            errorMessage = '';
            clearGuestUserGlobal();
            setExpired(true);
          }
        }

        setMessages((prev) => {
          const copy = [...prev];
          for (let i = copy.length - 1; i >= 0; i--) {
            if (copy[i].role === 'assistant') {
              copy[i] = { ...copy[i], content: `**Error:** ${errorMessage}` };
              break;
            }
          }
          return copy;
        });
      } finally {
        //console.log('🏁 Stream completed')
        setStreaming(false);
        setPendingNewSession(false);
        setAutostartProcessed(true);
        if ((window as any).updateSessionsList)
          (window as any).updateSessionsList();
        controllerRef.current = null;
      }
    },
    [getAuthHeaders, makePayload, guestMode, guestUser, updateQuestionUsage],
  );

  // Fixed fetchAndRenderSessionDetail function
  const fetchAndRenderSessionDetail = useCallback(
    async (sid: string, opts?: { force?: boolean }) => {
      if (!sid || !shouldFetchSession(sid, opts?.force)) return;

      // Allow fetching during autostart if streaming has completed
      if (autostartParams && !autostartProcessed && streaming) {
        //console.log('🚫 Skipping session fetch during active autostart streaming')
        return;
      }

      setLoadingSessionDetail(true);
      try {
        const base = api?.defaults?.baseURL || '';
        const url = withNgrokBypass(
          `${base}/api/v1/judgment/chat/session/${sid}?full_content=true`,
        );

        const res = await fetch(url, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const detail = await res.json();

        // Check if this is a "no chats found" response
        const isEmptySession =
          (detail?.detail &&
            typeof detail.detail === 'string' &&
            detail.detail.toLowerCase().includes('no chats found')) ||
          !detail?.chats ||
          !Array.isArray(detail.chats) ||
          detail.chats.length === 0;

        if (isEmptySession) {
          //console.log('📝 Empty session detected, showing welcome screen')
          //setMessages([])
          //setChatActive(false)
          //setActiveSession(sid)
          return;
        }

        // Process normal chat data
        const messages = chatsToMessages(detail);
        setMessages(messages);
        setChatActive(messages.length > 0);
      } catch (e: any) {
        console.error('Failed to fetch session detail:', e);

        // For network errors or other issues, show welcome screen
        if (
          e.message?.includes('HTTP 404') ||
          e.message?.includes('no chats found')
        ) {
          //console.log('📝 Session not found or empty, showing welcome screen')
          setMessages([]);
          setChatActive(false);
          setActiveSession(sid);
        } else {
          // Only show error for actual errors, not empty sessions
          if (!pendingNewSession && !streaming && !autostartParams) {
            setMessages([
              {
                role: 'assistant',
                content:
                  'Sorry, I encountered an error loading this conversation. Please try again.',
                meta: {},
              },
            ]);
            setChatActive(true);
          }
        }
      } finally {
        setLoadingSessionDetail(false);
      }
    },
    [
      getAuthHeaders,
      chatsToMessages,
      pendingNewSession,
      streaming,
      autostartParams,
      autostartProcessed,
    ],
  );

  const sendQuestion = useCallback(
    async (
      text: string,
      opts?: { prepared?: boolean; sessionId?: string; isAutostart?: boolean },
    ): Promise<boolean> => {
      const q = text.trim();
      if (!q || (streaming && !opts?.prepared)) return false;

      // Reset usage tracking for new question
      usageUpdatedRef.current = false;

      //console.log('📤 sendQuestion called:', { q, prepared: opts?.prepared, sessionId: opts?.sessionId, isAutostart: opts?.isAutostart })

      // Enhanced permission checks for guests
      if (!isAuthenticated) {
        // Don't show auth dialog if guest data is still loading
        if (guestLoading) {
          //console.log('⏳ Guest data still loading, waiting...')
          return false;
        }

        if (guestAuthOpen) {
          setPendingQuestion(q);
          return false;
        }

        // Check if we have a valid guest user (trial, free, or fingerprint)
        const hasGuestSession =
          (guestUser?.email && guestUser?.session_id && guestUser?.is_guest) || // Email/OTP user
          (guestUser?.fingerprint_id &&
            guestUser?.session_id &&
            guestUser?.is_fingerprint); // Fingerprint user

        /*console.log('🔍 Guest session check:', {
        hasGuestSession,
        guestUser: guestUser ? {
          email: guestUser.email,
          fingerprint_id: guestUser.fingerprint_id,
          session_id: guestUser.session_id,
          is_guest: guestUser.is_guest,
          is_fingerprint: guestUser.is_fingerprint,
          access_type: guestUser.access_type
        } : null
      })*/

        if (!hasGuestSession) {
          // Check if we have session info in storage but state hasn't loaded yet
          const storedGuest = localStorage.getItem('guest_user');
          const storedFingerprint = localStorage.getItem('fingerprint_user');

          if (storedGuest || storedFingerprint) {
            //console.log('⏳ User data in storage but not in state, waiting for load...')
            // Trigger a re-check after a short delay
            setTimeout(() => {
              const event = new CustomEvent('recheckGuestSession');
              window.dispatchEvent(event);
            }, 100);
            return false;
          }

          //console.log('🚫 No valid session, opening auth dialog')
          setGuestAuthOpen(true);
          setPendingQuestion(q);
          return false;
        }

        // Check if trial has expired (frontend check against localStorage)
        /*console.log('⏰ Trial expiry check:', {
        isTrial,
        access_type: guestUser?.access_type,
        trial_expires_at: guestUser?.trial_expires_at,
        isExpired: isTrialExpired(),
        currentTime: new Date().toISOString()
      })*/

        // Check if trial has expired
        if (isTrial && isTrialExpired()) {
          setTrialEndedModalOpen(true);
          return false;
        }

        // Check if user can ask questions (trial users always can, free users check limit)
        if (!canAskQuestion()) {
          setLimitDialogOpen(true);
          return false;
        }
      }

      let session_id = sessionStorage.getItem('session_id');

      sessionStorage.setItem('session_history_clicked', 'true');

      // If not in sessionStorage, try to restore from localStorage or guest user
      if (!session_id) {
        const storedSessionId =
          localStorage.getItem('session_id') || guestUser?.session_id;
        if (storedSessionId) {
          sessionStorage.setItem('session_id', storedSessionId);
          session_id = storedSessionId;
          //console.log('✅ Restored session_id:', session_id)
        } else {
          console.error('❌ No session_id found');
          return false;
        }
      }

      //console.log('📋 Session details:', { session_id, guestMode, remainingQuestions: guestUser?.remaining_questions })

      setActiveSession(session_id);
      setChatActive(true);
      setStickToBottom(true);

      // Only create message bubbles if not already created for autostart
      if (!opts?.isAutostart || !messagesSetRef.current) {
        //console.log('💬 Creating message bubbles')
        setMessages((prev) => [
          ...prev,
          { role: 'user', content: q },
          { role: 'assistant', content: '', meta: { provider: '—' } },
        ]);
        messagesSetRef.current = true;
      }

      void streamRealResponse(q, session_id);
      return true;
    },
    [
      streaming,
      isAuthenticated,
      guestLoading,
      guestAuthOpen,
      guestUser,
      isTrial,
      isTrialExpired,
      canAskQuestion,
      guestMode,
      streamRealResponse,
      incrementUsage,
    ],
  );

  // Event handlers
  const handleSendMessage = useCallback(async () => {
    // Track ask question event
    analytics.trackEvent('ask_question_click', {
      event_category: 'engagement',
      event_label: 'ask_question',
    });
    const started = await sendQuestion(inputValue);
    if (started) setInputValue('');
  }, [inputValue, sendQuestion]);

  const handleFeedBackClick = useCallback(
    async (isPositive: boolean | null, chatId?: string) => {
      if (!chatId) {
        console.warn('No chat_id found for feedback');
        return;
      }
      try {
        await api.post(
          `/api/v1/judgment/chat/${encodeURIComponent(chatId)}/feedback`,
          { is_positive: isPositive },
          { headers: getAuthHeaders() },
        );

        setMessages((prev) =>
          prev.map((m) =>
            m.role === 'assistant' && m.meta?.chat_id === chatId
              ? {
                  ...m,
                  meta: {
                    ...m.meta,
                    feedback:
                      isPositive === null ? null : { is_positive: isPositive },
                  },
                }
              : m,
          ),
        );
      } catch (err) {
        console.error('Failed to send feedback:', err);
      }
    },
    [getAuthHeaders],
  );

  const handleGuestAuthenticated = useCallback(
    (guestData: any) => {
      //console.log('✅ Guest authenticated:', guestData)

      // Update guest user data
      updateGuestUser(guestData);
      setGuestAuthOpen(false);

      // Store session info
      if (guestData.session_id) {
        sessionStorage.setItem('session_id', guestData.session_id);
        localStorage.setItem('session_id', guestData.session_id);
      }

      if (guestData.email) {
        sessionStorage.setItem('user_id', guestData.email);
        localStorage.setItem('user_id', guestData.email);
      }

      // Force update sessions list
      if ((window as any).updateSessionsList) {
        setTimeout(() => (window as any).updateSessionsList(), 100);
      }

      // Process pending question
      if (pendingQuestion) {
        setTimeout(() => {
          //console.log('🚀 Processing pending question after guest auth:', pendingQuestion)
          void sendQuestion(pendingQuestion, {
            prepared: preparedForPending,
            isAutostart: !!autostartParams,
          });
          setPendingQuestion(null);
          setPreparedForPending(false);
        }, 200);
      }
    },
    [
      updateGuestUser,
      pendingQuestion,
      preparedForPending,
      sendQuestion,
      autostartParams,
    ],
  );

  const saveConfig = useCallback((next: AppConfig) => {
    setConfig(next);
    localStorage.setItem('app.config', JSON.stringify(next));
    setConfigOpen(false);
  }, []);

  // Autostart Phase 1: Parse URL and prepare state
  useEffect(() => {
    if (!autostartParams || startedRef.current || autostartAttemptedRef.current)
      return;

    const { question } = autostartParams;
    autostartAttemptedRef.current = true;

    const session_id = sessionStorage.getItem('session_id');

    //console.log('🎬 Autostart Phase 1 - Setting up session:', { session_id })

    // Set up session state
    setActiveSession(session_id);
    setChatActive(true);
    setStickToBottom(true);

    // Create initial message bubbles ONCE
    const initialMessages: Msg[] = [
      { role: 'user', content: question },
      { role: 'assistant', content: '', meta: { provider: '—' } },
    ];
    setMessages(initialMessages);
    messagesSetRef.current = true;

    try {
      sessionStorage.removeItem('landing_q');
    } catch {}

    startedRef.current = true;
    setPreparedForPending(true);
    setPendingQuestion(question);
  }, [autostartParams]);

  // Autostart Phase 2: Execute when auth is ready
  useEffect(() => {
    if (!pendingQuestion || !autostartParams) return;

    const guestReady = !!guestUser?.email && validateGuestSession();
    const authReady = isAuthenticated;

    if (!authReady && !guestReady) return;

    if (!authReady && guestReady && !canAskQuestion) {
      //console.log('❌ Guest limit reached')
      setLimitDialogOpen(true);
      setStreaming(false);
      return;
    }

    //console.log('🚀 Autostart Phase 2 - Executing question:', pendingQuestion)
    const sid =
      searchParams.get('session_id') ||
      sessionStorage.getItem('session_id') ||
      '';

    void sendQuestion(pendingQuestion, {
      prepared: preparedForPending,
      sessionId: sid,
      isAutostart: true,
    });
    setPendingQuestion(null);
    setPreparedForPending(false);

    // Clean URL after a delay
    setTimeout(() => {
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.delete('autostart');
      newUrl.searchParams.delete('q');
      navigate(newUrl.pathname + newUrl.search, { replace: true });
    }, 1000);
  }, [
    pendingQuestion,
    isAuthenticated,
    guestUser?.email,
    canAskQuestion,
    validateGuestSession,
    searchParams,
    sendQuestion,
    preparedForPending,
    navigate,
    autostartParams,
  ]);

  // Session management effects
  useEffect(() => {
    const sid =
      searchParams.get('session_id') ||
      sessionStorage.getItem('session_id') ||
      '';
    setActiveSession((prev) => (prev === sid ? prev : sid));
  }, [searchParams]);

  useEffect(() => {
    // Block session fetch during autostart
    if (autostartParams && !autostartProcessed) {
      return;
    }

    // CRITICAL FIX: Don't re-fetch if we're currently streaming or just finished streaming
    // This prevents replacing the streamed messages with a DB fetch
    if (streaming) {
      //console.log('🚫 Skipping session fetch - streaming in progress')
      return;
    }

    if (!activeSession || pendingNewSession) return;

    // CRITICAL FIX: Check for force_fetch_session flag (set when user clicks a session)
    // This allows re-fetching even if we've seen this session before
    const forceFetch = sessionStorage.getItem('force_fetch_session') === 'true';

    // Skip if already fetched THIS session AND not forcing a fetch
    if (!forceFetch && lastFetchedSidRef.current === activeSession) return;

    // NEW: Check if this is a brand new session (no existing messages)
    const isEmptySession = messages.length === 0 && !chatActive;

    const isNewSession = !(
      sessionStorage.getItem('session_history_clicked') === 'true'
    );
    if (isNewSession) {
      setChatActive(false); // Ensure welcome screen is shown
      //console.log('🚫 Skipping session detail fetch for new empty session (flag):', activeSession)
      return;
    }
    // Skip fetching for new empty sessions - let them start fresh
    // if (isEmptySession && !forceFetch) {
    //   //console.log('🚫 Skipping session detail fetch for new empty session:', activeSession)
    //   setChatActive(false); // Ensure welcome screen is shown
    //   return;
    // }

    // Only fetch if messages are empty (navigating to existing session)
    // Don't fetch if we already have messages (from streaming)
    if (messages.length > 0 && !forceFetch) {
      //console.log('✅ Session already has messages from streaming - skipping DB fetch')
      lastFetchedSidRef.current = activeSession;
      return;
    }

    // Clear the force fetch flag and update the ref
    sessionStorage.removeItem('force_fetch_session');
    lastFetchedSidRef.current = activeSession;
    setChatActive(true);
    void fetchAndRenderSessionDetail(activeSession, { force: true });
  }, [
    activeSession,
    pendingNewSession,
    autostartParams,
    autostartProcessed,
    fetchAndRenderSessionDetail,
    messages.length,
    chatActive,
    streaming,
  ]);

  useEffect(() => {
    if (!activeSession) {
      // Block message clear during autostart
      if (autostartParams && !autostartProcessed) {
        return;
      }
      setMessages([]);
      setChatActive(false);
      messagesSetRef.current = false;
    }
  }, [activeSession, autostartParams, autostartProcessed]);

  // Scroll management
  useEffect(() => {
    if (!chatActive) return;
    const el = chatRef.current;
    if (!el) return;

    const onScroll = () => {
      const distance = el.scrollHeight - el.clientHeight - el.scrollTop;
      setStickToBottom(distance < 160);
    };

    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [chatActive]);

  useEffect(() => {
    // Track streaming state changes
    const wasStreaming = prevStreamingRef.current;
    prevStreamingRef.current = streaming;

    // When streaming completes, check actual scroll position before auto-scrolling
    if (wasStreaming && !streaming) {
      const el = chatRef.current;
      if (el) {
        const distance = el.scrollHeight - el.clientHeight - el.scrollTop;
        // Update stickToBottom based on actual position when streaming completes
        setStickToBottom(distance < 160);
        // Don't auto-scroll after streaming completes - let user stay where they are
        return;
      }
    }

    // Only auto-scroll if user is already at bottom (stickToBottom is true)
    // Don't scroll during streaming - let user control scrolling
    if (!stickToBottom || streaming) return;
    const el = chatRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, loadingSessionDetail, stickToBottom, streaming]);

  // Config loading
  useEffect(() => {
    try {
      const raw = localStorage.getItem('app.config');
      if (raw) setConfig(JSON.parse(raw));
    } catch {}
  }, []);

  // Auto-resize textarea when inputValue changes
  useEffect(() => {
    if (textareaRef.current) {
      const textarea = textareaRef.current;
      // textarea.style.height = 'auto';
      // textarea.style.height = textarea.scrollHeight + 'px';
    }
  }, [inputValue]);

  // Check URL params for ViewPlans modal open
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const shouldOpenViewPlans = urlParams.get('openViewPlans');

    if (shouldOpenViewPlans === 'true') {
      //console.log('ViewPlans URL param found, opening modal');
      setViewPlansModalOpen(true);
      // Clean up the URL
      const newUrl = window.location.pathname;
      window.history.replaceState({}, '', newUrl);
    }
  }, []);

  // Add a cleanup effect when window.lexy:reset-chat is triggered
  useEffect(() => {
    const reset = () => {
      if (controllerRef.current) {
        controllerRef.current.abort();
        controllerRef.current = null;
      }
      setStreaming(false);
      setLoadingSessionDetail(false);
      setMessages([]);
      setInputValue('');
      setChatActive(false);
      setStickToBottom(true);
      setActiveSession(null);
      startedRef.current = false;
      autostartAttemptedRef.current = false;
      messagesSetRef.current = false;
      setAutostartProcessed(false);
      // setIsNewSession(true) // Mark as new session // REMOVED

      // Clear the force fetch flag after reset
      setTimeout(() => {
        sessionStorage.removeItem('force_fetch_session');
        // setIsNewSession(false) // REMOVED
      }, 100);
    };

    window.addEventListener('lexy:reset-chat', reset);
    return () => window.removeEventListener('lexy:reset-chat', reset);
  }, []);

  return (
    <Box sx={{ height: '100%' }}>
      {/* User Onboarding Tour */}
      <UserPilot
        run={shouldShowTour}
        onComplete={completeTour}
        onSkip={skipTour}
      />

      {!chatActive && (
        <Box className='chat-hero'>
          {guestMode && guestUser && !isTrial && (
            <Box sx={{ maxWidth: '600px', mb: 2 }}>
              <GuestUsageBanner
                remainingQuestions={guestUser?.remaining_questions ?? 3}
                totalQuestions={(guestUser as any)?.usage_limit ?? 3}
                onUpgrade={() => (window.location.href = '/register')}
                isTrial={isTrial}
                accessType={guestUser?.access_type}
                linkedEmail={guestUser?.linked_email}
              />
            </Box>
          )}

          <Typography variant='h4' className='chat-hero__title'>
            Hi, how can I help you today?
          </Typography>

          {/* Hide search bar only on mobile when sidebar is open (tablet should show it behind sidebar) */}

          <form
            className='chat-search'
            onSubmit={(e) => {
              e.preventDefault();
              if (canSendMessage && inputValue.trim()) handleSendMessage();
            }}
          >
            <textarea
              ref={textareaRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={
                !isAuthenticated && !isGuest
                  ? 'Ask any question on Indian Corporate Law'
                  : guestMode
                  ? `Ask any question on Indian Corporate Law`
                  : 'Ask any question on Indian Corporate Law'
              }
              aria-label='Your question'
              disabled={!canSendMessage}
              rows={1}
              style={{ resize: 'none', overflow: 'hidden' }}
              onInput={(e) => {
                const target = e.target as HTMLTextAreaElement;
                // target.style.height = 'auto';
                // target.style.height = target.scrollHeight + 'px';
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              // Add these to prevent scroll propagation:
              onScroll={(e) => {
                e.stopPropagation();
                e.nativeEvent.stopImmediatePropagation();
              }}
              onWheel={(e) => {
                e.stopPropagation();
                e.nativeEvent.stopImmediatePropagation();
              }}
            />

            <button
              type='submit'
              className='chat-search__icon use-arrow'
              aria-label='Ask'
              disabled={!canSendMessage || !inputValue.trim()}
            >
              <img src='/images/Search.svg' alt='' />
            </button>
          </form>

          {/* Suggested Questions Section */}
          <Box
            sx={{
              mt: 3,
              mb: { xs: 4, sm: 3 } /* Extra spacing before footer on mobile */,
              maxWidth: {
                xs: '280px',
                sm: '580px',
                md: '580px',
              } /* Match chat-search width on tablet/desktop */,
              width: {
                xs: '280px',
                sm: 'min(580px, 92vw)',
                md: 'min(580px, 92vw)',
              } /* Match chat-search width calculation */,
              mx: 'auto' /* Center like chat-search */,
              px: {
                xs: 0,
                sm: 0,
                md: 0,
              } /* No padding on tablet/desktop to align with input */,
              display: 'flex',
              flexDirection: 'column',
              alignItems: {
                xs: 'center',
                sm: 'flex-start',
                md: 'flex-start',
              } /* Center on mobile, left on tablet/desktop */,
            }}
          >
            <Typography
              sx={{
                fontSize: { xs: '14px', sm: '15px', md: '16px' },
                color: '#1935FF',
                fontWeight: 500,
                mb: { xs: 1.5, sm: 2 },
                textAlign: { xs: 'center', sm: 'left', md: 'left' },
                width: '100%',
                alignSelf: { xs: 'center', sm: 'flex-start', md: 'flex-start' },
              }}
            >
              Ask any question on Indian Corporate Law:
            </Typography>

            <Box
              sx={{
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                gap: { xs: 1.5, sm: 2 },
                alignItems: {
                  xs: 'center',
                  sm: 'flex-start',
                  md: 'flex-start',
                } /* Top align cards on tablet/desktop */,
                justifyContent: 'center',
                width: '100%',
                maxWidth: { xs: '280px', sm: '648px' },
              }}
            >
              <Paper
                elevation={0}
                sx={{
                  p: 2,
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  '&:hover': { borderColor: 'none', bgcolor: '#F1F5FF' },
                  background: '#F8FAFF',
                  width: { xs: '100%', sm: '180px' },
                  maxWidth: { xs: '100%', sm: '180px' },
                  minHeight: { xs: 'auto', sm: '150px' },
                }}
                onClick={() =>
                  setInputValue(
                    'Under the Companies Act, 2013 what are the rules for the composition of the board of directors of public company?',
                  )
                }
              >
                <Typography
                  sx={{
                    fontWeight: 400,
                    fontSize: '14px',
                    mb: 1,
                    color: '#504E59',
                  }}
                >
                  Companies Act
                </Typography>
                <Typography sx={{ fontSize: '12px', color: '#ADACAF' }}>
                  Under the Companies Act, 2013 what are the rules for the
                  composition of the board of directors of public company?
                </Typography>
              </Paper>

              <Paper
                elevation={0}
                sx={{
                  p: 2,
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  '&:hover': { borderColor: 'none', bgcolor: '#F1F5FF' },
                  background: '#F8FAFF',
                  width: { xs: '100%', sm: '180px' },
                  maxWidth: { xs: '100%', sm: '180px' },
                  minHeight: { xs: 'auto', sm: '130px' },
                }}
                onClick={() =>
                  setInputValue(
                    'What are the latest cases for control under the Indian takeover code?',
                  )
                }
              >
                <Typography
                  sx={{
                    fontWeight: 400,
                    fontSize: '14px',
                    mb: 1,
                    color: '#504E59',
                  }}
                >
                  SEBI Regulations
                </Typography>
                <Typography sx={{ fontSize: '12px', color: '#ADACAF' }}>
                  What are the latest cases for control under the Indian
                  takeover code?
                </Typography>
              </Paper>

              <Paper
                elevation={0}
                sx={{
                  p: 2,
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  '&:hover': { borderColor: 'none', bgcolor: '#F1F5FF ' },
                  background: '#F8FAFF',
                  width: { xs: '100%', sm: '180px' },
                  maxWidth: { xs: '100%', sm: '180px' },
                  minHeight: { xs: 'auto', sm: '130px' },
                }}
                onClick={() =>
                  setInputValue(
                    'Under Indian competition law, how is predatory pricing established?',
                  )
                }
              >
                <Typography
                  sx={{
                    fontWeight: 400,
                    fontSize: '14px',
                    mb: 1,
                    color: '#504E59',
                  }}
                >
                  Competition Act
                </Typography>
                <Typography
                  sx={{
                    fontSize: '12px',
                    color: '#ADACAF',
                  }}
                >
                  Under Indian competition law, how is predatory pricing
                  established?
                </Typography>
              </Paper>
            </Box>
          </Box>
        </Box>
      )}

      {chatActive && (
        <Box className='lexy-chat' ref={chatRef}>
          <div className='lexy-chat__col'>
            {guestMode && guestUser && !isTrial && (
              <GuestUsageBanner
                remainingQuestions={guestUser?.remaining_questions ?? 3}
                totalQuestions={(guestUser as any)?.usage_limit ?? 3}
                onUpgrade={() => (window.location.href = '/register')}
                isTrial={isTrial}
                accessType={guestUser?.access_type}
                linkedEmail={guestUser?.linked_email}
              />
            )}

            {/* PDF Download Button removed; use inline response action instead */}

            {messages.map((m, idx) => {
              if (m.role === 'user') {
                return (
                  <div key={idx} className='user-msg'>
                    <Paper
                      elevation={0}
                      className='chat-bubble chat-bubble--user'
                    >
                      <Typography
                        sx={{
                          fontSize: { xs: '18px', md: '16px' },
                        }}
                      >
                        {m.content}
                      </Typography>
                    </Paper>
                    <div className='user-msg__tools'>
                      <Tooltip title='Copy'>
                        <IconButton
                          size='small'
                          className='user-msg__copy'
                          onClick={() =>
                            navigator.clipboard.writeText(m.content)
                          }
                          sx={{
                            backgroundColor: 'transparent !important',
                            color: 'rgba(31, 30, 36, 0.2) !important',
                            width: '24px !important',
                            height: '24px !important',
                            '&:hover svg': {
                              color: 'rgba(25, 53, 255, 0.5) !important',
                            },
                          }}
                        >
                          <Copy fontWeight={200}></Copy>
                        </IconButton>
                      </Tooltip>
                    </div>
                  </div>
                );
              }

              const hasSources =
                Array.isArray(m.meta?.sources) && m.meta.sources.length > 0;
              const hasAdditional =
                Array.isArray(m.meta?.additional_sources) &&
                m.meta.additional_sources.length > 0;
              const hasRelated =
                typeof m.meta?.related_question === 'string'
                  ? m.meta.related_question.trim().length > 0
                  : Array.isArray(m.meta?.related_question) &&
                    m.meta.related_question.length > 0;
              const showDivider = hasSources || hasAdditional || hasRelated;

              const isLastAssistant =
                idx === messages.length - 1 && m.role === 'assistant';
              const showThinking = streaming && isLastAssistant;

              return (
                <Paper key={idx} className='chat-answer' variant='outlined'>
                  {showDivider && <Divider className='chat-divider' />}

                  {showThinking && (
                    <Stack
                      direction='row'
                      spacing={1.25}
                      alignItems='center'
                      sx={{ py: 1 }}
                    >
                      <CircularProgress size={18} />
                      <Typography variant='body2' color='text.secondary'>
                        Thinking…
                      </Typography>
                    </Stack>
                  )}

                  <ResponseCard
                    content={m.content}
                    meta={m.meta}
                    sessionId={resolvedSessionId}
                    onRegenerate={async () => {
                      const lastUser = [...messages]
                        .reverse()
                        .find((x) => x.role === 'user');
                      if (lastUser) {
                        const started = await sendQuestion(lastUser.content);
                        if (started) {
                          // Force scroll to bottom after a short delay to ensure DOM is updated
                          setTimeout(() => {
                            const el = chatRef.current;
                            if (el) {
                              setStickToBottom(true);
                              el.scrollTop = el.scrollHeight;
                            }
                          }, 100);
                        }
                      }
                    }}
                    onAskFollowUp={async (q) => {
                      const started = await sendQuestion(q);
                      if (started) {
                        // Force scroll to bottom after a short delay to ensure DOM is updated
                        setTimeout(() => {
                          const el = chatRef.current;
                          if (el) {
                            setStickToBottom(true);
                            el.scrollTop = el.scrollHeight;
                          }
                        }, 100);
                      }
                    }}
                    onFeedbackClick={(isPos) =>
                      handleFeedBackClick(isPos, m.meta?.chat_id)
                    }
                    onDownloadPdf={handleExportPDF}
                    showThinking={showThinking}
                  />
                </Paper>
              );
            })}
          </div>

          {/* Input box for all devices when in active chat */}
          <Paper
            elevation={6}
            className='lexy-input-fixed'
            sx={{
              boxShadow: '0px 0px 9px 6px rgba(0, 0, 0, 0.05) !important',
            }}
          >
            <TextField
              fullWidth
              multiline
              maxRows={6}
              variant='standard'
              placeholder={
                !isAuthenticated && !isGuest
                  ? 'Sign in to continue asking questions'
                  : guestMode
                  ? `Ask any question on Indian Corporate Law`
                  : "You can ask me anything. I'm here to help!"
              }
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              disabled={!canSendMessage}
              InputProps={{
                disableUnderline: true,
                sx: {
                  display: 'flex !important',
                  alignItems: 'flex-start !important',
                  minHeight: '34px',
                  gap: 0,
                  '& .MuiInputBase-input': {
                    padding: '12px 0 !important',
                    lineHeight: '1.5 !important',
                    wordWrap: 'break-word !important',
                    overflowWrap: 'break-word !important',
                    whiteSpace: 'pre-wrap !important',
                    fontSize: {
                      xs: '18px !important',
                      md: '14px !important',
                    },
                    color: '#1F1E24 !important',
                    fontWeight: '400 !important',
                    fontFamily: "'Figtree', sans-serif !important",
                    resize: 'none !important',
                  },
                  '&::placeholder': {
                    fontSize: {
                      xs: '18px !important',
                      md: '14px !important',
                    },

                    fontWeight: '400 !important',
                    color: '#ADACAF',
                    opacity: 1, // important: ensures your color is visible
                  },
                },
                endAdornment: (
                  <Box
                    sx={{
                      display: 'flex',
                      gap: 0.125,
                      alignItems: 'flex-end',
                      alignSelf: 'center',
                      ml: 1,
                      flexShrink: 0,
                    }}
                  >
                    {/* <IconButton
                        size='small'
                        onClick={() => setConfigOpen(true)}
                        aria-label='configuration settings'
                        sx={{
                          p: 0.75,
                          minWidth: 'unset',
                          width: 'auto',
                          height: 'auto',
                        }}
                      >
                        <img
                          src={settingsIconSrc}
                          alt=''
                          aria-hidden='true'
                          className='chat-send-set-icon'
                          style={{ width: '32px', height: '32px' }}
                        />
                      </IconButton> */}
                    <IconButton
                      onClick={handleSendMessage}
                      aria-label={streaming ? 'Stop' : 'Send'}
                      size='small'
                      disabled={!canSendMessage || !inputValue.trim()}
                      className='send-btn'
                      sx={{
                        p: 0.75,
                        minWidth: 'unset',
                        width: '40px !important',
                        height: '40px !important',
                        '&.Mui-disabled': {
                          opacity: '0.4 !important', // adjust as needed
                          pointerEvents: 'none',
                        },
                      }}
                    >
                      <img
                        src={sendIconSrc}
                        alt=''
                        aria-hidden='true'
                        className='chat-send-set-icon'
                        style={{
                          width: '40px',
                          height: '40px',
                          objectFit: 'contain',
                        }}
                      />
                    </IconButton>
                  </Box>
                ),
              }}
            />
          </Paper>

          {/* Hide down arrow on tablet/mobile when sidebar is open 
          {!(isMobileOnly && sidebarOpen) && (
            <ScrollToBottomFab containerRef={chatRef} offsetBottom={180} />
          )}*/}
        </Box>
      )}

      <ConfigDialog
        open={configOpen}
        value={config}
        defaults={DEFAULT_CONFIG}
        onClose={() => setConfigOpen(false)}
        onSave={saveConfig}
      />

      <GuestAuthDialog
        open={guestAuthOpen}
        onClose={() => setGuestAuthOpen(false)}
        onGuestAuthenticated={handleGuestAuthenticated}
      />

      <AttentionModal
        open={attentionOpen && !isAuthenticated}
        onClose={handleAttentionClose}
      />

      <FreeQuestionsOverModal
        open={limitDialogOpen}
        onClose={() => setLimitDialogOpen(false)}
        onSignupClick={() => setSignupModalOpen(true)}
        onViewPlansClick={() => setViewPlansModalOpen(true)}
      />

      <SignupModal
        open={signupModalOpen}
        onClose={() => setSignupModalOpen(false)}
        onVerificationClick={(email, tempPayload, mode) => {
          setVerificationEmail(email);
          setVerificationTempPayload(tempPayload);
          setVerificationMode(mode);
          setSignupModalOpen(false);
          setVerificationModalOpen(true);
        }}
        onViewPlansClick={() => {
          setSignupModalOpen(false);
          setViewPlansModalOpen(true);
        }}
      />

      <VerificationCode
        open={verificationModalOpen}
        onClose={() => setVerificationModalOpen(false)}
        email={verificationEmail}
        tempPayload={verificationTempPayload}
        mode={verificationMode}
        onTrialClick={() => {
          setVerificationModalOpen(false);
          setTrialEndedModalOpen(true);
        }}
      />

      <TrialEndedModal
        open={trialEndedModalOpen}
        onClose={() => setTrialEndedModalOpen(false)}
        onViewPlansClick={() => {
          setTrialEndedModalOpen(false);
          setViewPlansModalOpen(true);
        }}
      />
      <SessionExpiredModal
        open={expired}
        onClose={() => setExpired(false)}
        handleLogin={() => {
          setExpired(false);
          setSignupModalOpen(true);
        }}
      />

      <ViewPlans
        open={viewPlansModalOpen}
        onClose={() => setViewPlansModalOpen(false)}
      />
    </Box>
  );
});
