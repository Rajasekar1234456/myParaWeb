import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMemo, useState, createContext, useContext } from 'react';
import { useQuery, useQueryClient } from 'react-query';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';
import TopBar from './TopBar';
import { SidebarToggle } from './SidebarToggle';
import { sessionHistoryService } from '../services/sessionhistory.service';
import type { ChatSession } from '../services/sessionhistory.service';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import '../styles/toast.css';
import '../styles/sidebarToggle.css';
import { useGuestAuth } from '../hooks/useGuestAuth';
import { type User, authService } from '../services/auth.service';
import React from 'react';
import { Box } from '@mui/material';
import { commonService } from '../services/common.service';
import ShareModal from '../pages/ShareModal';
import SignupModal from '../pages/SignupModal';
import ViewPlans from '../pages/ViewPlans';
import TrialEndedModal from '../pages/TrialEndedModal';
import VerificationCode from '../pages/VerificationCode';
import { DisclaimerNotification } from './DisclaimerNotification';
import { shareService } from '../services/share.service';
import useMediaQuery from '@mui/material/useMediaQuery';
import { analytics } from '../utils/analytics';
const { guestAuthService } = await import('../services/guestAuth.service');

interface LayoutProps {
  children: ReactNode;
}

// Context for modal management
interface ModalContextType {
  openShareModal: () => void;
  openSignupModal: () => void;
  openLoginModal: () => void;
  openViewPlansModal: () => void;
}

const ModalContext = createContext<ModalContextType | null>(null);

export const useModals = () => {
  const context = useContext(ModalContext);
  if (!context) throw new Error('useModals must be used within Layout');
  return context;
};

// Context for sidebar state
interface SidebarContextType {
  sidebarOpen: boolean;
  isMobileOrTablet: boolean;
  isMobileOnly: boolean;
}

const SidebarContext = createContext<SidebarContextType | null>(null);

export const useSidebar = () => {
  const context = useContext(SidebarContext);
  if (!context) throw new Error('useSidebar must be used within Layout');
  return context;
};

const NavImgIcon = ({ src, alt }: { src: string; alt: string }) => (
  <Box
    component='img'
    src={src}
    alt={alt}
    className='nav-img-icon MuiSvgIcon-root'
    sx={{ width: 22, height: 22, display: 'block' }}
  />
);

export const Layout = ({ children }: LayoutProps) => {
  const autoSessionRef = React.useRef(false);
  const [creatingNewSession, setCreatingNewSession] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isRegister = pathname === '/register';
  const isLogin = pathname === '/login';
  const isForgot = pathname === '/forgot-password';
  const isPassVerify = pathname === '/forgot-password/verify';
  const shouldHideSidebar = isRegister || isLogin || isForgot || isPassVerify;
  const isFolderPage =
    pathname === '/folders' ||
    pathname === '/folders/create' ||
    pathname.startsWith('/folders/');

  const isContentDatabasePage = pathname === '/content-database';
  const isSharedSessionPage = pathname.startsWith('/shared/');
  const shareId = isSharedSessionPage ? pathname.split('/shared/')[1] : null;
  const isMobile = useMediaQuery('(max-width:600px)');
  const { data: compliancePages } = useQuery<ComplianceManifest>({
    queryKey: ['compliancePages'],
    queryFn: async () => {
      const res = await fetch(
        'https://whiteband-la01-s3public.s3.ap-southeast-1.amazonaws.com/v3manifest.json',
      );
      return await res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  // Add sidebar toggle state
  // On mobile/tablet, start with sidebar closed; on desktop, start open
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024;
    }
    return true;
  });
  const [isMobileOrTablet, setIsMobileOrTablet] = React.useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth <= 1023;
    }
    return false;
  });

  const [isMobileOnly, setIsMobileOnly] = React.useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  // On tablet, when sidebar is closed, we still want to show the compact sidebar (not hide it)
  // Only hide sidebar on mobile when closed, or on auth pages
  const hideSidebar = shouldHideSidebar || (!sidebarOpen && isMobileOnly);

  // Handle window resize to manage sidebar state
  React.useEffect(() => {
    const handleResize = () => {
      const mobileOrTablet = window.innerWidth <= 1023;
      const mobile = window.innerWidth < 768;
      setIsMobileOrTablet(mobileOrTablet);
      setIsMobileOnly(mobile);
      if (window.innerWidth >= 1024) {
        setSidebarOpen(true); // Open on desktop
      } else if (!sidebarOpen) {
        setSidebarOpen(false); // Closed on tablet/mobile
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [sidebarOpen]);

  // No longer need projects state in sidebar

  // Modal state management
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [signupModalOpen, setSignupModalOpen] = useState(false);
  const [signupModalMode, setSignupModalMode] = useState<'login' | 'signup'>(
    'signup',
  );
  const [viewPlansModalOpen, setViewPlansModalOpen] = useState(false);
  const [trialEndedModalOpen, setTrialEndedModalOpen] = useState(false);
  const [verificationModalOpen, setVerificationModalOpen] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState('');
  const [verificationTempPayload, setVerificationTempPayload] = useState('');
  const [verificationMode, setVerificationMode] = useState<'new' | 'existing'>(
    'new',
  );

  const modalContextValue = {
    openShareModal: () => setShareModalOpen(true),
    openSignupModal: () => {
      setSignupModalMode('signup');
      setSignupModalOpen(true);
    },
    openLoginModal: () => {
      setSignupModalMode('login');
      setSignupModalOpen(true);
    },
    openViewPlansModal: () => setViewPlansModalOpen(true),
  };

  const { guestUser, isGuest, getGuestHeaders } = useGuestAuth();
  const userId =
    sessionStorage.getItem('user_id') || authService.getUser()?.email || '';
  const isAuthenticated = authService.isAuthenticated();

  // Simplified viewerId logic (support email and fingerprint)
  const viewerId: string = isAuthenticated
    ? userId
    : guestUser?.email || guestUser?.fingerprint_id || '';
  const apiUserId = viewerId; // Use the same value for consistency

  // Single query key - no more complex branching
  const queryKey = ['chat-sessions', viewerId || 'anonymous'];

  // Update the shouldEnableQuery logic to include the new session check
  const shouldEnableQuery = React.useMemo(() => {
    if (hideSidebar) return false;
    if (creatingNewSession) {
      //console.log('🚫 Blocking sessions query - creating new session')
      return false;
    }

    // Use the service method to determine if we should fetch
    return sessionHistoryService.shouldFetchSessions();
  }, [hideSidebar, creatingNewSession, viewerId]); // Added viewerId to re-enable query after OTP

  // Your existing query with the updated shouldEnableQuery
  const { data: sessions = [], isLoading } = useQuery<ChatSession[]>(
    queryKey,
    () => {
      //console.log('🔍 Executing sessions query with:', { viewerId, apiUserId })

      // This should never run when creatingNewSession is true
      if (creatingNewSession) {
        //console.log('🚫 BLOCKED: Sessions query attempted during new session creation')
        return Promise.resolve([]);
      }

      // Critical: Don't make API call if shouldn't fetch
      if (!sessionHistoryService.shouldFetchSessions()) {
        //console.log('❌ Skipping API call - conditions not met')
        return Promise.resolve([]);
      }

      return sessionHistoryService.listSessions({
        limit: 5000,
        include_deleted: false,
        user_id: apiUserId,
      });
    },
    {
      enabled: shouldEnableQuery,
      staleTime: 5_000, // Reduced from 30 seconds to 5 seconds for more real-time updates
      cacheTime: 2 * 60 * 1000, // Reduced cache time as well
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchInterval: false,
      refetchIntervalInBackground: false,
      retry: false,
      retryDelay: () => 30000,
    },
  );

  // Fetch and persist shared session data
  const [sharedSessionData, setSharedSessionData] =
    React.useState<ChatSession | null>(null);

  // Load shared session from sessionStorage on mount
  React.useEffect(() => {
    const storedSharedSession = sessionStorage.getItem('shared_session_data');
    if (storedSharedSession) {
      try {
        const parsed = JSON.parse(storedSharedSession);
        setSharedSessionData(parsed);
      } catch {
        sessionStorage.removeItem('shared_session_data');
      }
    }
  }, []);

  React.useEffect(() => {
    if (shareId) {
      shareService
        .getSharedSession(shareId)
        .then((data) => {
          if (data.session_data) {
            // Convert shared session to ChatSession format
            // Use share_id as a special identifier (prefixed with "shared:")
            const firstChat = data.session_data.chats?.[0];
            const lastChat =
              data.session_data.chats?.[data.session_data.chats.length - 1];
            const sharedSession: ChatSession & { share_id?: string } = {
              session_id: `shared:${shareId}`, // Special identifier for shared sessions
              first_query: firstChat?.user_query || '',
              last_query: lastChat?.user_query || firstChat?.user_query || '',
              last_activity: data.created_at || new Date().toISOString(),
              deleted: false,
              project_id: undefined,
              share_id: shareId, // Store share_id for navigation
            };
            setSharedSessionData(sharedSession);
            // Persist to sessionStorage so it survives navigation
            sessionStorage.setItem(
              'shared_session_data',
              JSON.stringify(sharedSession),
            );
            sessionStorage.setItem('current_share_id', shareId);
          }
        })
        .catch(() => {
          setSharedSessionData(null);
          sessionStorage.removeItem('shared_session_data');
          sessionStorage.removeItem('current_share_id');
        });
    } else {
      // Check if we have a stored shared session and we're not on a shared page
      const storedShareId = sessionStorage.getItem('current_share_id');
      if (!storedShareId) {
        // Only clear if we're not viewing a shared session
        const storedSharedSession = sessionStorage.getItem(
          'shared_session_data',
        );
        if (storedSharedSession) {
          try {
            const parsed = JSON.parse(storedSharedSession);
            setSharedSessionData(parsed);
          } catch {
            sessionStorage.removeItem('shared_session_data');
          }
        }
      }
    }
  }, [shareId]);

  const sortedSessions = useMemo(() => {
    let allSessions = sessions || [];

    // Commented out: Don't show shared session in sidebar
    // Always add shared session if we have it (persists across navigation)
    // if (sharedSessionData) {
    //   // Check if it's already in the list (shouldn't be, but just in case)
    //   const exists = allSessions.some(s => s.session_id === sharedSessionData.session_id);
    //   if (!exists) {
    //     allSessions = [sharedSessionData, ...allSessions];
    //   }
    // }

    if (!allSessions.length) return [];
    return [...allSessions]
      .filter((s) => !s.deleted)
      .sort(
        (a, b) =>
          new Date(b.last_activity ?? 0).getTime() -
          new Date(a.last_activity ?? 0).getTime(),
      );
  }, [sessions, sharedSessionData]);

  // Refetch sessions when viewerId changes (e.g., after OTP verification)
  const lastViewerIdRef = React.useRef<string>('');
  React.useEffect(() => {
    if (
      viewerId &&
      viewerId !== 'anonymous' &&
      viewerId !== lastViewerIdRef.current
    ) {
      lastViewerIdRef.current = viewerId;
      // Small delay to ensure guest user state is fully propagated
      const timer = setTimeout(() => {
        queryClient.invalidateQueries(queryKey);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [viewerId, queryClient, queryKey]);

  const handleSelectSession = (s: ChatSession & { share_id?: string }) => {
    //console.log('Session selected:', s.session_id, s.first_query)

    // Check if this is a shared session (has share_id or session_id starts with "shared:")
    const isSharedSession =
      s.share_id || (s.session_id && s.session_id.startsWith('shared:'));

    if (isSharedSession) {
      // Extract share_id from session_id if needed
      const shareIdToUse =
        s.share_id ||
        (s.session_id.startsWith('shared:')
          ? s.session_id.replace('shared:', '')
          : null);
      if (shareIdToUse) {
        navigate(`/shared/${shareIdToUse}`, { replace: false });
        return;
      }
    }

    // Force store the session ID
    sessionStorage.setItem('session_id', s.session_id);

    // Force the session to be fetched by setting a flag
    // Note: Home.tsx will clear this flag after successfully fetching the session
    sessionStorage.setItem('force_fetch_session', 'true');

    // Navigate to the session
    navigate(`/?session_id=${encodeURIComponent(s.session_id)}`, {
      replace: false,
    });
  };

  // Updated addOptimisticSession function in Layout.tsx
  const addOptimisticSession = React.useCallback(
    (sessionId: string, firstQuestion: string) => {
      //console.log('➕ Adding optimistic session:', sessionId, firstQuestion)
      const newSession: ChatSession = {
        session_id: sessionId,
        first_query: firstQuestion,
        last_query: firstQuestion,
        last_activity: new Date().toISOString(),
        deleted: false,
      };

      queryClient.setQueryData<ChatSession[]>(queryKey, (oldSessions = []) => {
        const existingIndex = oldSessions.findIndex(
          (s) => s.session_id === sessionId,
        );
        if (existingIndex >= 0) {
          const updated = [...oldSessions];
          updated[existingIndex] = { ...updated[existingIndex], ...newSession };
          return updated;
        } else {
          return [newSession, ...oldSessions];
        }
      });
    },
    [queryClient, queryKey],
  );

  // New Session Handler
  const handleNewSession = React.useCallback(async () => {
    // Track new session click
    analytics.trackEvent('new_session_click', {
      event_category: 'engagement',
      event_label: 'new_session',
    });

    /*console.log('🆕 Starting new session...', { 
      isAuthenticated, 
      isGuest, 
      guestEmail: guestUser?.email,
      guestFingerprint: guestUser?.fingerprint_id,
      userId 
    })*/

    // CRITICAL: Block any sessions API calls during new session creation
    setCreatingNewSession(true);

    try {
      // ---- Handle fingerprint users separately ----
      if (isGuest && guestUser?.is_fingerprint && guestUser?.fingerprint_id) {
        //console.log('🆕 Creating new session for fingerprint user')

        // Clear any prior session id (storage + URL)
        try {
          sessionStorage.removeItem('session_id');
          localStorage.removeItem('session_id');

          const url = new URL(window.location.href);
          if (url.searchParams.has('session_id')) {
            url.searchParams.delete('session_id');
            window.history.replaceState({}, '', url.toString());
          }
        } catch (e) {
          console.warn('Failed to clear previous session info:', e);
        }

        // Create NEW session for fingerprint user
        const { fingerprintAuthService } = await import(
          '../services/fingerprintAuth.service'
        );
        const response = await fingerprintAuthService.createNewSession();

        if (!response.session_id) {
          throw new Error('No session_id returned from fingerprint auth');
        }

        // Store new session
        sessionStorage.setItem('session_id', response.session_id);
        localStorage.setItem('session_id', response.session_id);
        sessionStorage.setItem('user_id', response.fingerprint_id);
        localStorage.setItem('user_id', response.fingerprint_id);

        // Update fingerprint user in localStorage
        const fingerprintUser = {
          fingerprint_id: response.fingerprint_id,
          session_id: response.session_id,
          remaining_questions: response.remaining_questions,
          is_fingerprint: true,
          access_type: response.access_type || 'free',
        };
        localStorage.setItem(
          'fingerprint_user',
          JSON.stringify(fingerprintUser),
        );
        sessionStorage.setItem(
          'fingerprint_user',
          JSON.stringify(fingerprintUser),
        );

        // Reset chat UI
        window.dispatchEvent(new Event('lexy:reset-chat'));

        // Navigate to Home with the new session id
        navigate(`/?session_id=${encodeURIComponent(response.session_id)}`, {
          replace: true,
        });

        //console.log('✅ New fingerprint session created:', response.session_id)
        return;
      }

      // ---- who are we starting a session for? (Email-based users) ----
      const authUser = (authService.getUser?.() ?? null) as User | null;
      let apiIdentifier = '';

      if (isAuthenticated && authUser?.email) {
        apiIdentifier = authUser.email;
      } else if (isGuest && guestUser?.email) {
        // guestUser.email can contain either email or mobile (for backward compatibility)
        apiIdentifier = guestUser.email;
      } else {
        console.warn(
          '❌ Unable to start a session: missing identifier for both auth and guest',
        );
        setCreatingNewSession(false);
        return;
      }

      //console.log('📧 Using identifier for session creation:', apiIdentifier)

      // ---- clear any prior session id (storage + URL) ----
      try {
        sessionStorage.removeItem('session_id');
        localStorage.removeItem('session_id');

        const url = new URL(window.location.href);
        if (url.searchParams.has('session_id')) {
          url.searchParams.delete('session_id');
          window.history.replaceState({}, '', url.toString());
        }
      } catch (e) {
        console.warn('Failed to clear previous session info:', e);
      }

      // ---- request new session from API (via service) ----
      const token = isAuthenticated ? authService.getToken() : null;
      const guestHeaders = isGuest && guestUser ? getGuestHeaders() : {};

      /*console.log('🔑 Creating session with:', { 
        apiEmail, 
        hasToken: !!token, 
        hasGuestHeaders: Object.keys(guestHeaders).length > 0,
        guestHeaders 
      })*/

      const data = await commonService.createNewSession(apiIdentifier, {
        token: token || undefined, // Convert null to undefined
        guestHeaders, // Always pass guest headers, even if empty
        baseUrl: '/api/v1/auth',
        timeoutMs: 15_000,
      });

      //console.log('✅ New session created:', data)

      const userIdToStore: string = isAuthenticated
        ? authUser?.email ?? apiEmail
        : guestUser?.email || apiEmail;

      //console.log('💾 Storing user ID:', userIdToStore)

      // ---- persist to storages ----
      if (userIdToStore) {
        sessionStorage.setItem('user_id', userIdToStore);
        localStorage.setItem('user_id', userIdToStore);
      }

      sessionStorage.setItem('session_id', data.session_id);
      localStorage.setItem('session_id', data.session_id);

      try {
        guestAuthService.updateGuestUser({ session_id: data.session_id });
      } catch {
        console.log('💾 Error Updating New Session ID in Guest User');
      }

      // Note: Auto-add to folder removed - users will manually add via folder page

      // ---- Add optimistic session WITHOUT triggering API calls ----
      //addOptimisticSession(data.session_id, 'New Session')

      // Reset chat UI
      window.dispatchEvent(new Event('lexy:reset-chat'));

      // Navigate to Home with the new session id
      navigate(`/?session_id=${encodeURIComponent(data.session_id)}`, {
        replace: true,
      });

      //console.log('🎯 Navigation completed to new session')
    } catch (err: any) {
      console.error('❌ Failed to create a new session:', err);

      // Show user-friendly error message
      if (err.message?.includes('Usage limit reached')) {
        //console.log('⚠️ Guest usage limit reached')
      } else if (
        err.message?.includes('expired') ||
        err.message?.includes('Authentication failed')
      ) {
        //console.log('🔄 Guest authentication expired, may need re-verification')
        if (isGuest) {
          // Could trigger guest re-auth flow here
        }
      } else {
        //console.log('❌ General session creation error:', err.message)
      }
    } finally {
      // Always re-enable queries
      setCreatingNewSession(false);
    }
  }, [
    isAuthenticated,
    isGuest,
    guestUser?.email,
    guestUser?.fingerprint_id,
    userId,
    getGuestHeaders,
    navigate,
    queryClient,
    queryKey,
    addOptimisticSession,
  ]);

  // Update the effect to include guestUser as dependency but handle it carefully
  React.useEffect(() => {
    // Only run this logic once on mount, or when guest user data becomes available
    const navigation = performance.getEntriesByType(
      'navigation',
    )[0] as PerformanceNavigationTiming;
    const wasRefreshed = navigation?.type === 'reload';

    if (pathname !== '/') return;
    if (autoSessionRef.current) return;
    if (creatingNewSession) return;

    const params = new URLSearchParams(window.location.search);
    const wantsAuto = params.get('autosession') === '1';
    const hasSession = !!sessionStorage.getItem('session_id');
    const isAuthed = authService.isAuthenticated();

    // Helper function to check if user can create sessions
    const canCreateSession = () => {
      if (isAuthenticated) return true;
      if (isGuest && (guestUser?.email || guestUser?.fingerprint_id)) {
        const remaining = guestUser?.remaining_questions ?? 0;
        //console.log('Guest remaining questions:', remaining)
        return remaining > 0;
      }
      // If guest but no guestUser data yet, wait
      if (isGuest && !(guestUser?.email || guestUser?.fingerprint_id)) {
        //console.log('Guest user data not loaded yet, waiting...')
        return false;
      }
      return false;
    };

    // Handle refresh case first
    if (wasRefreshed) {
      //console.log('Browser refresh detected')

      // Only clear session data if there's no valid existing session
      const existingSessionId =
        sessionStorage.getItem('session_id') ||
        localStorage.getItem('session_id');

      if (!existingSessionId) {
        // No existing session, clean up and create new one if possible
        sessionStorage.removeItem('force_fetch_session');

        // Clean URL
        if (window.location.search) {
          const cleanUrl = window.location.pathname;
          window.history.replaceState({}, '', cleanUrl);
        }

        window.dispatchEvent(new Event('lexy:reset-chat'));

        if (canCreateSession()) {
          //console.log('Creating new session after refresh')
          autoSessionRef.current = true;
          setTimeout(() => {
            handleNewSession().finally(() => {
              autoSessionRef.current = false;
            });
          }, 100);
        }
      }
      return;
    }

    // Handle normal autosession case
    if (wantsAuto && !hasSession && isAuthed) {
      //console.log('Auto-session from login redirect')
      autoSessionRef.current = true;

      handleNewSession().finally(() => {
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, '', cleanUrl);
        autoSessionRef.current = false;
      });
    }
  }, [
    guestUser?.email,
    guestUser?.fingerprint_id,
    guestUser?.remaining_questions,
  ]); // Include guest data as dependencies

  // Clean up stale cache entries
  React.useEffect(() => {
    const staleCacheKeys = [
      ['chat-sessions', ''],
      ['chat-sessions', 'guest-user'],
      ['chat-sessions', 'anonymous-user'],
    ];

    staleCacheKeys.forEach((staleKey) => {
      if (JSON.stringify(staleKey) !== JSON.stringify(queryKey)) {
        queryClient.removeQueries(staleKey, { exact: true });
      }
    });
  }, [queryKey, queryClient]);

  // Global function exposure
  React.useEffect(() => {
    (window as any).addOptimisticSession = addOptimisticSession;
    (window as any).updateSessionsList = () => {
      queryClient.invalidateQueries(queryKey);
    };

    return () => {
      delete (window as any).addOptimisticSession;
      delete (window as any).updateSessionsList;
    };
  }, [addOptimisticSession, queryClient, queryKey]);

  React.useEffect(() => {
    if (pathname !== '/') return;
    if (autoSessionRef.current) return;
    if (creatingNewSession) return;

    const params = new URLSearchParams(window.location.search);
    const wantsAuto = params.get('autosession') === '1';
    const hasSession = !!sessionStorage.getItem('session_id'); // Only check sessionStorage
    const isAuthed = authService.isAuthenticated();

    if (!wantsAuto || hasSession || !isAuthed) return;

    autoSessionRef.current = true;
    (async () => {
      try {
        await handleNewSession();
      } finally {
        params.delete('autosession');
        const query = params.toString();
        const nextUrl = query
          ? `${window.location.pathname}?${query}`
          : window.location.pathname;
        window.history.replaceState({}, '', nextUrl);
        autoSessionRef.current = false;
      }
    })();
  }, [pathname, creatingNewSession, handleNewSession]);

  const sidebarContextValue = {
    sidebarOpen,
    isMobileOrTablet,
    isMobileOnly,
  };

  // Ref + state to track whether main content has been scrolled
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const [contentScrolled, setContentScrolled] = useState(false);

  React.useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    // recompute whether any tracked element is scrolled
    const recomputeScrolled = () => {
      try {
        const containerScrolled = (contentRef.current?.scrollTop ?? 0) > 0;
        // find any descendant with scrollTop > 0
        const anyDescScrolled = Array.from(
          el.querySelectorAll<HTMLElement>('*'),
        ).some((child) => child.scrollTop > 0);
        setContentScrolled(containerScrolled || anyDescScrolled);
      } catch (e) {
        // defensive: in case of cross-origin iframe or other issues
        setContentScrolled((contentRef.current?.scrollTop ?? 0) > 0);
      }
    };

    // Attach scroll listener to the container
    el.addEventListener('scroll', recomputeScrolled, { passive: true });

    // Attach scroll listeners to currently scrollable descendants
    const scrollableSelector = '*';
    const scrollListeners = new Map<HTMLElement, EventListener>();

    const attachToScrollables = () => {
      // Remove any previous listeners first
      scrollListeners.forEach((fn, node) =>
        node.removeEventListener('scroll', fn),
      );
      scrollListeners.clear();

      const nodes = Array.from(
        el.querySelectorAll<HTMLElement>(scrollableSelector),
      );
      for (const node of nodes) {
        // consider it scrollable if it can scroll vertically
        if (node.scrollHeight > node.clientHeight) {
          const fn = () => recomputeScrolled();
          node.addEventListener('scroll', fn, { passive: true });
          scrollListeners.set(node, fn);
        }
      }
    };

    attachToScrollables();

    // Observe DOM changes to re-attach listeners when new nodes are added/removed
    const mo = new MutationObserver(() => {
      attachToScrollables();
      // run a recompute in case new content changed scroll state
      recomputeScrolled();
    });
    mo.observe(el, { childList: true, subtree: true, attributes: true });

    // initialize
    recomputeScrolled();

    return () => {
      el.removeEventListener('scroll', recomputeScrolled);
      scrollListeners.forEach((fn, node) =>
        node.removeEventListener('scroll', fn),
      );
      mo.disconnect();
    };
  }, []);

  return (
    <ModalContext.Provider value={modalContextValue}>
      <SidebarContext.Provider value={sidebarContextValue}>
        <div
          className={`lexy-container ${
            hideSidebar
              ? 'sidebar-closed'
              : sidebarOpen
              ? 'sidebar-wide'
              : 'sidebar-compact'
          }`}
          style={
            {
              '--sidebar-visible': hideSidebar
                ? '0px'
                : sidebarOpen
                ? '249px'
                : isMobileOnly
                ? '0px'
                : '56px',
            } as React.CSSProperties
          }
        >
          {/* Add the sidebar toggle button - show on desktop and tablet, but not mobile */}
          {!shouldHideSidebar && !isMobileOnly && (
            <SidebarToggle
              isOpen={sidebarOpen}
              onToggle={() => setSidebarOpen(!sidebarOpen)}
            />
          )}

          {!shouldHideSidebar && (
            <Sidebar
              open={sidebarOpen}
              navigationItems={[
                {
                  icon: (
                    <span className='sidebar-link__icon'>
                      <NavImgIcon
                        src='/images/New Session.svg'
                        alt='New Session'
                      />
                    </span>
                  ),
                  label: (
                    <span className='sidebar-link__label'>
                      <span className='sidebar-link__text text-blue-600'>
                        New Session
                      </span>
                    </span>
                  ) as React.ReactNode,
                  //R1 : active: pathname === '/' && !sessionStorage.getItem('session_id'),
                  onClick: () => {
                    sessionStorage.removeItem("session_history_clicked");
                    handleNewSession();
                    if (isMobileOnly) setSidebarOpen(false);
                  },
                },
                {
                  icon: (
                    <span className='sidebar-link__icon'>
                      <NavImgIcon
                        src='/images/Content_database.svg'
                        alt='Content Database'
                      />
                    </span>
                  ),
                  label: (
                    <span className='sidebar-link__label'>
                      <span className='sidebar-link__text'>
                        Content Database
                      </span>
                    </span>
                  ) as React.ReactNode,
                  active: pathname === '/content-database',
                  onClick: () => {
                    analytics.trackEvent('content_database_click', {
                      event_category: 'engagement',
                      event_label: 'content_database',
                    });
                    navigate('/content-database');
                    if (isMobileOnly) setSidebarOpen(false);
                  },
                },
                // Always show Folder, but disabled for free/non-authenticated users
                {
                  icon: (
                    <span className='sidebar-link__icon'>
                      <NavImgIcon src='/images/Projects.svg' alt='Folder' />
                    </span>
                  ),
                  label: (
                    <span className='sidebar-link__label'>
                      <span className='sidebar-link__text'>Folder</span>
                    </span>
                  ) as React.ReactNode,
                  active: pathname.startsWith('/folders'),
                  onClick: () => {
                    // Track folder click
                    analytics.trackEvent('folder_click', {
                      event_category: 'engagement',
                      event_label: 'folder_navigation',
                    });

                    // Check if user is free or non-authenticated
                    const isFreeUser =
                      !isAuthenticated && guestUser?.access_type === 'free';
                    const isNonAuthenticated = !isAuthenticated && !guestUser;
                    if (isFreeUser || isNonAuthenticated) {
                      // Disabled - could show upgrade modal or do nothing
                      return;
                    }
                    if (isMobileOnly) setSidebarOpen(false);
                    navigate('/folders');
                  },
                  disabled:
                    (!isAuthenticated && guestUser?.access_type === 'free') ||
                    (!isAuthenticated && !guestUser),
                },
              ]}
              sessions={isLoading ? [] : sortedSessions}
              onSelectSession={handleSelectSession}
              viewerId={viewerId || 'anonymous'}
              guestUser={guestUser}
              onOpenViewPlans={() => setViewPlansModalOpen(true)}
              compliancePages={compliancePages}
            />
          )}

          {/* Sidebar backdrop for overlay on mobile only (tablet shows compact sidebar, no backdrop needed) */}
          {!shouldHideSidebar && sidebarOpen && isMobileOnly && (
            <div
              className='sidebar-backdrop active'
              onClick={() => setSidebarOpen(false)}
              aria-hidden='true'
            />
          )}

          {/* Mobile: Fixed logo when sidebar is closed */}

          <main
            className={`main-content ${
              isContentDatabasePage ? 'content-database-page' : ''
            }`}
            style={{
              width: '100dvw !important',
            }}
          >
            {!shouldHideSidebar && (
              <div
                style={{
                  boxShadow: contentScrolled
                    ? '0px 2px 5px rgba(31, 30, 36, 0.2)'
                    : 'none',
                  position: 'sticky',
                  top: 0,
                  right: 0,
                  backgroundColor: '#FFFFFF',
                  zIndex: 1001,
                  height: '88px',
                  width: '101%',
                  marginRight: '-16px !important',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent:
                    !shouldHideSidebar && isMobileOnly && !sidebarOpen
                      ? 'space-between'
                      : 'flex-end',
                }}
                // className='topbar-container'
              >
                {!shouldHideSidebar && isMobileOnly && !sidebarOpen && (
                  <Box
                    component='img'
                    src='/images/myPara_logo.svg'
                    alt='myPara logo'
                    sx={{
                      // position: 'fixed',
                      // top: '32px',
                      // zIndex: 1100,
                      marginLeft: '16px',
                      width: '57px',
                      height: '32px',
                      cursor: 'pointer',
                      display: { xs: 'block', sm: 'none' },
                    }}
                    onClick={() => navigate('/')}
                  />
                )}
                <div className='flex items-center justify-end'>
                  <TopBar
                    onHamburgerClick={
                      isMobileOnly
                        ? () => setSidebarOpen(!sidebarOpen)
                        : undefined
                    }
                    sidebarOpen={sidebarOpen}
                  />
                </div>
              </div>
            )}
            <div ref={contentRef} className='content-box'>
              {children}
            </div>
            {!(isLogin || isRegister || isForgot || isPassVerify) && (
              <Footer
                links={['info@mypara.ai']}
                brand='Copyright, Whiteband AI'
                floating={true}
                showLogo={false}
                showEmail={false}
                compliancePages={compliancePages}
              />
            )}
          </main>
          {/* Toasts (mounted once for the whole app) */}
          <ToastContainer
            toastClassName='lexy-toast'
            bodyClassName='lexy-toast__body'
            progressClassName='lexy-toast__progress'
          />
          {/* Modals */}
          {shareModalOpen && (
            <ShareModal onClose={() => setShareModalOpen(false)} />
          )}
          {signupModalOpen && (
            <SignupModal
              open={signupModalOpen}
              mode={signupModalMode}
              onClose={() => setSignupModalOpen(false)}
              onViewPlansClick={() => {
                setSignupModalOpen(false);
                setViewPlansModalOpen(true);
              }}
              onTrialExpired={() => {
                setSignupModalOpen(false);
                setTrialEndedModalOpen(true);
              }}
              onVerificationClick={(email, tempPayload, mode) => {
                setVerificationEmail(email);
                setVerificationTempPayload(tempPayload);
                setVerificationMode(mode);
                setSignupModalOpen(false);
                setVerificationModalOpen(true);
              }}
            />
          )}
          {viewPlansModalOpen && (
            <ViewPlans onClose={() => setViewPlansModalOpen(false)} />
          )}
          {trialEndedModalOpen && (
            <TrialEndedModal
              open={trialEndedModalOpen}
              onClose={() => setTrialEndedModalOpen(false)}
              onViewPlansClick={() => {
                setTrialEndedModalOpen(false);
                setViewPlansModalOpen(true);
              }}
            />
          )}
          {verificationModalOpen && (
            <VerificationCode
              open={verificationModalOpen}
              onClose={() => setVerificationModalOpen(false)}
              email={verificationEmail}
              tempPayload={verificationTempPayload}
              mode={verificationMode}
            />
          )}
        </div>

        {/* Disclaimer Notification - Outside lexy-container for proper fixed positioning */}
        <DisclaimerNotification autoCloseDuration={15000} />
      </SidebarContext.Provider>
    </ModalContext.Provider>
  );
};
