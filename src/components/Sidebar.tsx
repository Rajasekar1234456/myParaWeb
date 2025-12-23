import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import ArrowDropUpIcon from '@mui/icons-material/ArrowDropUp';
import React, { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Box,
  Typography,
  Button,
  Tooltip,
  IconButton,
  Menu,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogActions,
  Stack,
} from '@mui/material';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import DeleteIcon from '@mui/icons-material/Delete';
import WorkOutlineIcon from '@mui/icons-material/WorkOutline';
// Expand icon removed; toggle moved to profile label
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useMutation, useQueryClient } from 'react-query';
import { useModals } from './Layout';
import { sessionHistoryService } from '../services/sessionhistory.service';
import type { ChatSession } from '../services/sessionhistory.service';
import '../styles/sidebar.css';
import { showSuccessToast, showErrorToast } from '../utils/toast';
import AddToProjectDialog from './AddToProjectDialog';
import { ExpandLess, ExpandMore } from '@mui/icons-material';
import { analytics } from '../utils/analytics';
import type { ComplianceManifest } from './Footer';

export interface NavItem {
  icon: ReactNode;
  label: ReactNode;
  active?: boolean;
  onClick?: () => void;
  disabled?: boolean;
}

export interface GuestUser {
  email?: string;
  fingerprint_id?: string;
  is_fingerprint?: boolean;
  access_type?: string;
  trial_expires_at?: string;
}

export interface SidebarProps {
  open: boolean;
  navigationItems?: NavItem[];
  sessions?: ChatSession[];
  onSelectSession?: (s: ChatSession) => void;
  /** MUST be the same viewerId you key queries with */
  viewerId: string;
  className?: string;
  guestUser?: GuestUser | null;
  onOpenViewPlans?: () => void;
  compliancePages?: ComplianceManifest | null;
}

const titleKey = (sid: string) => `lexy.session.title.${sid}`;

function computeSessionTitle(s: ChatSession): string {
  const cached = localStorage.getItem(titleKey(s.session_id))?.trim();
  if (cached) return cached;

  const first = (s as any).first_query?.trim?.();
  if (first) return first;

  const last = s.last_query?.trim?.();
  if (last) return last;

  return 'New Session';
}

function getActivityTs(s: ChatSession): number {
  const v: any =
    (s as any).last_activity ?? (s as any).updated_at ?? (s as any).created_at;

  if (!v) return 0;

  // Numbers: seconds vs milliseconds
  if (typeof v === 'number') {
    const ms = v < 1e12 ? v * 1000 : v;
    return ms;
  }

  // Strings (ISO, etc.)
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : 0;
}

// Isolated helper to check if a session is a shared session (public view)
function isSharedSession(session: ChatSession | null | undefined): boolean {
  if (!session) return false;
  // Check if session_id starts with "shared:" prefix (used for shared sessions)
  return session.session_id?.startsWith('shared:') === true;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  navigationItems = [],
  sessions = [],
  onSelectSession,
  viewerId,
  className = '',
  guestUser = null,
  onOpenViewPlans,
  compliancePages = null,
}) => {
  const navigate = useNavigate();
  const { search, pathname } = useLocation();
  const params = new URLSearchParams(search);
  const urlSessionId = params.get('session_id');
  const storageSessionId = sessionStorage.getItem('session_id');

  // Check if we're on a shared session page
  const isSharedPage = pathname.startsWith('/shared/');
  const shareIdFromUrl = isSharedPage ? pathname.split('/shared/')[1] : null;
  const storedShareId = sessionStorage.getItem('current_share_id');
  const currentShareId = shareIdFromUrl || storedShareId;

  // Fix: Use a more reliable method to determine active session
  // For shared sessions, use the special "shared:shareId" format
  const activeSessionId =
    isSharedPage && currentShareId
      ? `shared:${currentShareId}`
      : urlSessionId || storageSessionId || '';

  const goHome = () => {
    // Clear session to reset chat to welcome screen
    sessionStorage.removeItem('session_id');
    navigate('/', { replace: true });
    // Trigger reset event for Home component
    window.dispatchEvent(new Event('lexy:reset-chat'));
  };
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAuthenticated = !!user;
  const { openSignupModal } = useModals();

  // Extract profile name from email or fingerprint
  const getProfileName = (
    email: string | undefined,
    fingerprintId: string | undefined,
  ) => {
    if (email) {
      return email.split('@')[0];
    }
    if (fingerprintId) {
      return 'Guest User';
    }
    return 'Guest';
  };

  // Convert access_type to display format (e.g., "free" -> "Free", "trial" -> "Trial")
  const formatPlanName = (accessType: string | undefined) => {
    if (!accessType) return 'Free';
    // Convert to camel case: first letter uppercase, rest lowercase
    return (
      accessType.charAt(0).toUpperCase() + accessType.slice(1).toLowerCase()
    );
  };

  // Determine if we should show profile section
  // Hide for: Fingerprint free users only
  // Show for: ALL authenticated users (Google/Email/OTP) and trial users
  const isFingerprintFreeUser =
    !user && guestUser?.is_fingerprint && guestUser?.access_type === 'free';
  const isEmailTrialUser =
    !user && guestUser?.email && guestUser?.access_type === 'trial';
  const showProfileSection = user || isEmailTrialUser;

  // Debug logging
  React.useEffect(() => {
    if (guestUser || user) {
      /*console.log('📊 Sidebar - User State:', {
        email: user?.email || guestUser?.email,
        fingerprint_id: guestUser?.fingerprint_id?.substring(0, 8),
        access_type: guestUser?.access_type,
        is_fingerprint: guestUser?.is_fingerprint,
        isFingerprintFreeUser,
        isEmailTrialUser,
        showProfileSection,
        user: !!user,
        planDisplay: guestUser ? formatPlanName(guestUser.access_type) : 'Trial'
      })*/
    }
  }, [
    guestUser,
    showProfileSection,
    isFingerprintFreeUser,
    isEmailTrialUser,
    user,
  ]);

  // REMOVED: Auto-selection effect that was causing the issue
  // The problematic useEffect that auto-selected first session has been removed

  const userInitial =
    user?.full_name?.trim()?.charAt(0)?.toUpperCase() ||
    user?.email?.trim()?.charAt(0)?.toUpperCase() ||
    'F';

  // Guest/Trial user initial (email or fingerprint)
  const guestInitial =
    guestUser?.email?.trim()?.charAt(0)?.toUpperCase() ||
    (guestUser?.fingerprint_id ? 'F' : 'G');

  // Handle Upgrade button click
  const handleUpgrade = () => {
    // Track upgrade button click
    analytics.trackEvent('upgrade_button_click', {
      event_category: 'engagement',
      event_label: 'upgrade_button',
    });

    // CRITICAL: Check if user is authenticated OR has completed OTP verification (trial user)
    // Users who signed up via email/mobile OTP are stored as guest_user, not authenticated users
    // Google SignOn users are stored as authenticated users with auth_token
    const hasCompletedAuth =
      isAuthenticated || // Authenticated via Google SignOn or traditional login
      (guestUser?.email && guestUser?.access_type); // Completed OTP verification (trial/free user)

    // If user is not logged in and hasn't completed OTP verification, redirect to SignUp/Login
    if (!hasCompletedAuth) {
      // Open signup modal (users can switch to login from there)
      openSignupModal();
      return;
    }

    // If authenticated or has completed OTP verification, proceed with upgrade flow
    if (onOpenViewPlans) {
      onOpenViewPlans();
    } else {
      // Fallback
      navigate('/');
    }
  };

  // Handle Logout for all users (authenticated and trial)
  const handleGuestLogout = () => {
    // Clear guest user data
    localStorage.removeItem('guest_user');
    localStorage.removeItem('session_id');
    localStorage.removeItem('user_id');
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');

    sessionStorage.removeItem('guest_user');
    sessionStorage.removeItem('session_id');
    sessionStorage.removeItem(
      `guest_synced_${sessionStorage.getItem('user_id')}`,
    );
    sessionStorage.removeItem('user_id');

    // Refresh the page to reset state
    window.location.href = '/';
  };

  // --- Grouping: Today / Last 7 / Last 30 / Older ---
  const { today, last7, last30, older } = useMemo(() => {
    const byTsDesc = (a: ChatSession, b: ChatSession) =>
      getActivityTs(b) - getActivityTs(a);

    const now = new Date();
    const startOfDay = (d: Date) =>
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const startOfToday = startOfDay(now);
    const DAY = 24 * 60 * 60 * 1000;

    const g = {
      today: [] as ChatSession[],
      last7: [] as ChatSession[],
      last30: [] as ChatSession[],
      older: [] as ChatSession[],
    };

    // ALWAYS filter out sessions that belong to projects
    // Sessions in projects should NEVER appear in time-grouped sections
    const sessionsToGroup = sessions.filter((s) => !s.project_id);

    for (const s of sessionsToGroup) {
      const ts = getActivityTs(s);
      if (!ts) {
        g.older.push(s);
        continue;
      }

      // Compare by local day (avoids UTC/offset issues)
      const tsStart = startOfDay(new Date(ts));
      const diffDays = Math.floor((startOfToday - tsStart) / DAY);

      if (diffDays === 0) g.today.push(s); // today
      else if (diffDays >= 1 && diffDays <= 6)
        g.last7.push(s); // yesterday..6 days ago
      else if (diffDays >= 7 && diffDays <= 29)
        g.last30.push(s); // 7..29 days ago
      else g.older.push(s);
    }

    g.today.sort(byTsDesc);
    g.last7.sort(byTsDesc);
    g.last30.sort(byTsDesc);
    g.older.sort(byTsDesc);
    return g;
  }, [sessions]);

  const [showOlder, setShowOlder] = useState(false);

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [menuFor, setMenuFor] = useState<ChatSession | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [addToProjectOpen, setAddToProjectOpen] = useState(false);
  const [selectedSessionForProject, setSelectedSessionForProject] = useState<
    string | null
  >(null);

  // Profile expand/collapse state. Default to expanded when sidebar is open.
  const [profileExpanded, setProfileExpanded] = useState<boolean>(true);
  React.useEffect(() => {
    // keep profile expanded state in sync when sidebar opens/closes
    setProfileExpanded(open ? profileExpanded : false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggleProfile = (e?: React.MouseEvent | React.KeyboardEvent) => {
    if (e && 'stopPropagation' in e) e.stopPropagation();
    setProfileExpanded((v) => !v);
  };

  const openMenu = (e: React.MouseEvent<HTMLElement>, session: ChatSession) => {
    e.stopPropagation();
    setMenuAnchor(e.currentTarget);
    setMenuFor(session);
  };
  const closeMenu = () => {
    setMenuAnchor(null);
    setMenuFor(null);
  };

  const { mutate: deleteSession, isLoading: deleting } = useMutation(
    async (id: string) => sessionHistoryService.deleteSession(id),
    {
      onSuccess: (_res, id) => {
        const current = sessionStorage.getItem('session_id');
        if (menuFor?.session_id && menuFor.session_id === current) {
          sessionStorage.removeItem('session_id');

          // CRITICAL FIX: Clear URL parameters to prevent session ID reuse
          const url = new URL(window.location.href);
          if (url.searchParams.has('session_id')) {
            url.searchParams.delete('session_id');
            window.history.replaceState({}, '', url.toString());
          }

          window.dispatchEvent(new Event('lexy:reset-chat'));
        }
        if (menuFor?.session_id) {
          try {
            localStorage.removeItem(titleKey(menuFor.session_id));
          } catch {}
        }

        if (viewerId) {
          queryClient.setQueryData<ChatSession[]>(
            ['chat-sessions', viewerId],
            (old) => (old ?? []).filter((s) => s.session_id !== id),
          );
          queryClient.invalidateQueries(['chat-sessions', viewerId]);
        } else {
          queryClient.invalidateQueries('chat-sessions');
        }

        showSuccessToast('Session deleted successfully');
      },
      onError: (err: any) => {
        showErrorToast(err?.message || 'Failed to delete session');
      },
    },
  );

  const confirmDelete = () => {
    if (menuFor?.session_id)
      { deleteSession(menuFor.session_id);
        sessionStorage.removeItem('session_history_clicked');
      }
    setConfirmOpen(false);
    closeMenu();
  };

  const handleAddToProject = () => {
    if (menuFor) {
      setSelectedSessionForProject(menuFor.session_id);
      setAddToProjectOpen(true);
      closeMenu();
    }
  };

  const handleRemoveFromFolder = async () => {
    if (menuFor && menuFor.project_id) {
      try {
        const { projectService } = await import('../services/project.service');
        const result = await projectService.removeSessionFromProject(
          menuFor.session_id,
          menuFor.project_id,
        );

        // Show appropriate message based on whether session is still in other folders
        if (result.still_in_projects) {
          showSuccessToast(
            `Session removed from folder. Still in ${result.remaining_project_count} other folder(s)`,
          );
        } else {
          showSuccessToast(
            'Session removed from folder and moved to standalone sessions',
          );
        }

        // Invalidate ALL related queries to ensure UI updates everywhere
        queryClient.invalidateQueries(['chat-sessions']);
        queryClient.invalidateQueries(['project-detail']);
        queryClient.invalidateQueries(['projects']);
        queryClient.invalidateQueries(['projects-list']);
      } catch (err: any) {
        showErrorToast(err?.message || 'Failed to remove from folder');
      }
    }
    closeMenu();
  };

  const handleProjectSuccess = () => {
    // Toast already shown in AddToProjectDialog - don't duplicate
    // Invalidate ALL related queries to ensure UI updates everywhere
    queryClient.invalidateQueries(['chat-sessions']);
    queryClient.invalidateQueries(['project-detail']);
    queryClient.invalidateQueries(['projects']);
    queryClient.invalidateQueries(['projects-list']);
  };

  // Enhanced session click handler - only respond to explicit user clicks
  const handleSessionClick = (session: ChatSession & { share_id?: string }) => {
    // Track session history link click
    sessionStorage.setItem('session_history_clicked', 'true');
    analytics.trackEvent('session_history_click', {
      event_category: 'engagement',
      event_label: 'sidebar_session_history',
      session_id: session.session_id,
    });

    //console.log('🔵 Session clicked:', session.session_id, 'Current active:', activeSessionId)

    // Check if this is a shared session
    const isSharedSession =
      session.share_id ||
      (session.session_id && session.session_id.startsWith('shared:'));

    // Always call onSelectSession when user explicitly clicks
    // This will handle navigation for both regular and shared sessions
    if (onSelectSession) {
      onSelectSession(session);
      // For shared sessions, onSelectSession handles navigation, so return early
      if (isSharedSession) {
        return;
      }
    }

    // Update sessionStorage only for regular sessions
    if (!isSharedSession) {
      sessionStorage.setItem('session_id', session.session_id);
      localStorage.setItem('session_id', session.session_id);

      // Update URL if different
      if (urlSessionId !== session.session_id) {
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.set('session_id', session.session_id);
        window.history.replaceState({}, '', newUrl.toString());
      }
    }
  };

  const renderChatRow = (s: ChatSession, idx = 0) => {
    const title = computeSessionTitle(s);
    const isActive = s.session_id === activeSessionId;
    const isShared = isSharedSession(s);

    return (
      <Box
        key={s.session_id}
        className={`chat-item ${isActive ? 'is-active' : ''}`}
        style={{ animationDelay: `${120 + idx * 60}ms` }}
        onClick={() => handleSessionClick(s)}
        role='option'
        aria-selected={isActive}
      >
        <Tooltip
          title={title}
          placement='bottom'
          arrow
          componentsProps={{
            tooltip: { className: 'chat-tooltip' },
            arrow: { className: 'chat-tooltip-arrow' },
          }}
        >
          <Typography variant='body2' className='chat-item__title'>
            {title}
          </Typography>
        </Tooltip>

        {/* Hide menu button for shared sessions (public view) */}
        {!isShared && (
          <IconButton
            size='small'
            className='chat-more'
            onClick={(e) => openMenu(e, s)}
            aria-label='chat actions'
          >
            <MoreVertIcon fontSize='small' />
          </IconButton>
        )}
      </Box>
    );
  };

  const handleNewChat = () => {
    //console.log('🆕 Starting new chat session')

    // Clear current session data
    try {
      sessionStorage.removeItem('session_id');

      // Also clear URL parameters to prevent session ID reuse
      const url = new URL(window.location.href);
      if (url.searchParams.has('session_id')) {
        url.searchParams.delete('session_id');
        window.history.replaceState({}, '', url.toString());
      }
    } catch (e) {
      console.warn('Failed to clear session storage:', e);
    }

    window.dispatchEvent(new Event('lexy:reset-chat'));

    if (viewerId) {
      queryClient.invalidateQueries(['chat-sessions', viewerId]);
    }

    navigate('/', { replace: true });
  };

  const renderGroup = (label: string, items: ChatSession[]) =>
    items.length > 0 ? (
      <>
        <Typography className='section-label'>{label}</Typography>
        {items.map((s, i) => renderChatRow(s, i))}
      </>
    ) : null;

  // Detect screen sizes
  const [isMobileOrTablet, setIsMobileOrTablet] = React.useState(() => {
    return typeof window !== 'undefined' && window.innerWidth <= 1023;
  });
  const [isMobileOnly, setIsMobileOnly] = React.useState(() => {
    return typeof window !== 'undefined' && window.innerWidth < 768;
  });
  const [isTablet, setIsTablet] = React.useState(() => {
    return (
      typeof window !== 'undefined' &&
      window.innerWidth >= 768 &&
      window.innerWidth <= 1023
    );
  });

  React.useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      setIsMobileOrTablet(width <= 1023);
      setIsMobileOnly(width < 768);
      setIsTablet(width >= 768 && width <= 1023);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Sidebar class logic:
  // - Desktop: compact when closed, wide when open
  // - Tablet: compact when closed (show complete compact sidebar), wide when open
  // - Mobile: closed when closed (hidden), wide when open
  const sidebarClass = !open
    ? isMobileOnly
      ? ' closed'
      : ' compact' // Mobile: closed, Tablet/Desktop: compact
    : '';

  // Show logo: always on mobile, or when sidebar is open on tablet/desktop
  const showLogo = isMobileOnly || open;
  const complianceContactEmail =
    compliancePages?.support?.mypara?.email || 'info@mypara.ai';
  const myParaWebsiteLink =
    'https://mypara.ai?utm_source=slm_dot_mypara&utm_medium=footer_link&utm_campaign=slm_dot_mypara_footer_link';

  return (
    <Box className={`lexy-sidebar${sidebarClass} ${className || ''}`}>
      {/* Logo section - always show on mobile, show when open on tablet/desktop */}
      {showLogo && (
        <Box
          className='logo-section'
          role='button'
          tabIndex={0}
          onClick={goHome}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && goHome()}
          title='Go to home'
          style={{ cursor: 'pointer' }}
        >
          <Box className='logo'>
            <Box
              component='img'
              src='/images/myPara_logo.svg'
              alt='myPara logo'
              sx={{
                width: 70,
                height: 39,
                // Adjust margin for mobile/tablet
                // marginTop: '10px',
                display: 'block',
                zIndex: 1103,
              }}
            />
          </Box>
        </Box>
      )}

      {/* Spacer to reserve logo height when logo is fixed (prevents content jump) */}
      {/* <Box className='logo-spacer' aria-hidden='true' /> */}

      {/* Navigation menu - always visible, but labels hidden when collapsed */}
      <Box className='nav-menu'>
        {navigationItems.map((item, index) => {
          const labelText = typeof item.label === 'string' ? item.label : '';
          const isNewChat =
            labelText.toLowerCase() === 'new chat' ||
            labelText.toLowerCase() === 'new session';

          // Extract label text for tooltip
          const extractLabelText = (label: ReactNode): string => {
            if (typeof label === 'string') return label;
            if (React.isValidElement(label)) {
              // Try to extract text from React element
              const props = label.props as any;
              if (props.children) {
                if (typeof props.children === 'string') return props.children;
                if (React.isValidElement(props.children)) {
                  const childProps = props.children.props as any;
                  if (typeof childProps.children === 'string')
                    return childProps.children;
                }
              }
            }
            return '';
          };

          const tooltipText = extractLabelText(item.label);

          const navItem = (
            <Box
              key={index}
              className={`nav-item ${item.active ? 'active' : ''} ${
                isNewChat ? 'is-clickable' : ''
              } ${item.disabled ? 'disabled' : ''}`}
              onClick={
                item.disabled
                  ? undefined
                  : isNewChat
                  ? handleNewChat
                  : item.onClick
              }
              sx={{
                cursor: item.disabled
                  ? 'not-allowed'
                  : isNewChat
                  ? 'pointer'
                  : 'default',
                opacity: item.disabled ? 0.5 : 1,
                '&:hover': item.disabled
                  ? {}
                  : isNewChat
                  ? {
                      backgroundColor: 'action.hover',
                      borderRadius: 1,
                    }
                  : {},
              }}
            >
              {item.icon}
              <Typography variant='body2'>{item.label}</Typography>
            </Box>
          );

          // Wrap with tooltip only when sidebar is collapsed
          return !open && tooltipText ? (
            <Tooltip key={index} title={tooltipText} placement='right' arrow>
              {navItem}
            </Tooltip>
          ) : (
            navItem
          );
        })}
      </Box>

      {/* Chat history and bottom area: always rendered so CSS can animate them */}
      {/* <Divider className="side-sep" /> */}

      <Box className='chat-history'>
        {/* Time-grouped Sessions */}
        {renderGroup('SESSION HISTORY', today)}

        {/* Combine Last 7 days, Last 30 days and older into a single "Older Sessions" group */}
        {(last7.length || last30.length || older.length) > 0 && (
          <>
            <Box className='older-header'>
              <Typography className='section-label'>Older Sessions </Typography>
              <Button
                size='small'
                variant='text'
                className='text-btn'
                sx={{
                  marginTop: '16px !important',
                }}
                onClick={() => setShowOlder((v) => !v)}
              >
                {showOlder ? 'Hide' : 'More'}
              </Button>
            </Box>
            {showOlder &&
              [...last7, ...last30, ...older].map((s, i) =>
                renderChatRow(s, i),
              )}
          </>
        )}
      </Box>

      {/*R1 : Comment Out for now*/}
      {/*{(user || showTrialProfile) && (<Divider className="side-sep side-sep--bottom" />)}*/}

      <Box className='sidebar-bottom'>
        {/* Profile section for ALL authenticated users (Google/Email/OTP) and trial users */}
        {showProfileSection ? (
          <Box className='trial-profile'>
            {profileExpanded && (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Tooltip
                  title={user?.email || guestUser?.email || ''}
                  placement='right'
                  arrow
                >
                  <Typography variant='caption' className='trial-profile-email'>
                    {user?.email || guestUser?.email || 'Free Plan User'}
                  </Typography>
                </Tooltip>

                <IconButton
                  size='small'
                  aria-label={
                    profileExpanded ? 'Collapse profile' : 'Expand profile'
                  }
                  onClick={toggleProfile}
                  sx={{ ml: 1 }}
                >
                  {profileExpanded ? (
                    <ExpandMore sx={{ color: '#1F1E2466', fontSize: '24px' }} />
                  ) : (
                    <ExpandLess sx={{ color: '#1F1E2466', fontSize: '24px' }} />
                  )}
                </IconButton>
              </Box>
            )}

            <Box
              className='trial-profile-info'
              style={{ alignItems: 'center' }}
            >
              <Box className='trial-profile-avatar'>
                {user ? userInitial : guestInitial}
              </Box>

              {/* Keep the details element in the same place — show/hide content only so CSS layout stays identical */}
              <Box className='trial-profile-details'>
                <Stack direction='column' alignItems='flex-start'>
                  <Typography
                    variant='body2'
                    className='trial-profile-name'
                    role='button'
                    tabIndex={0}
                    aria-expanded={profileExpanded}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleProfile(e as any);
                    }}
                    onKeyDown={(e: React.KeyboardEvent) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        toggleProfile(e as any);
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                    sx={{
                      width: '100%',
                      textOverflow: 'ellipsis !important',
                    }}
                  >
                    {user
                      ? user.full_name || user.email?.split('@')[0] || 'User'
                      : getProfileName(
                          guestUser?.email,
                          guestUser?.fingerprint_id,
                        )}
                  </Typography>
                  <Typography variant='caption' className='trial-profile-plan'>
                    {user || guestUser?.access_type === 'trial'
                      ? 'Trial Plan'
                      : formatPlanName(guestUser?.access_type)}
                  </Typography>
                </Stack>

                <IconButton
                  size='small'
                  aria-label={
                    profileExpanded ? 'Collapse profile' : 'Expand profile'
                  }
                  onClick={toggleProfile}
                  sx={{ ml: '-4px' }}
                >
                  {!profileExpanded && (
                    <ExpandLess sx={{ color: '#1F1E2466', fontSize: '24px' }} />
                  )}
                </IconButton>
              </Box>

              {/* Note: expand/collapse is triggered by clicking the profile name below */}
            </Box>

            <Box
              className='trial-profile-actions'
              style={{ display: profileExpanded ? undefined : 'none' }}
            >
              <Button
                variant='text'
                size='small'
                onClick={handleUpgrade}
                className='trial-action-btn  upgrade-button'
                fullWidth
              >
                Upgrade
              </Button>
              <Button
                variant='text'
                size='small'
                onClick={handleGuestLogout}
                className='trial-action-btn'
                fullWidth
              >
                Logout
              </Button>
            </Box>

            <Box
              sx={{
                background: '#F1F5FF',
                borderRadius: '12px',
                mt: '10px',
                padding: '12px ',
                fontcolor: '#504E59 !important',
                fontFamily: 'Figtree, sans-serif',
                fontSize: '14px',
                display: {
                  lg: 'none', // hide at 1200+
                  xl: 'none', // hide above 1536
                  xs: open && profileExpanded ? 'block' : 'none', // show below 1200
                  sm: open && profileExpanded ? 'block' : 'none',
                  md: open && profileExpanded ? 'block' : 'none',
                },
              }}
            >
              <Typography
                variant='body2'
                sx={{
                  height: '30px !important',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                }}
              >
                <a
                  href={myParaWebsiteLink}
                  target='_blank'
                  rel='noopener noreferrer'
                  style={{
                    color: '#504E59',
                    textDecoration: 'none',
                  }}
                >
                  <span style={{ fontStyle: 'italic' }}>my</span>Para Website
                </a>
              </Typography>
              {/* Render compliance links directly from API */}
              {compliancePages?.data?.compliance_pages &&
                Object.values(compliancePages.data.compliance_pages).map(
                  (page) => (
                    <Typography
                      key={page?.url || page?.label}
                      variant='body2'
                      sx={{
                        cursor: 'pointer',
                        display: 'block',
                        color: '#504E59',
                        height: '30px !important',
                        textOverflow: 'ellipsis',
                        overflow: 'hidden',
                        whiteSpace: 'nowrap',
                      }}
                      component='a'
                      href={page?.url}
                      target='_blank'
                      rel='noopener noreferrer'
                      color='inherit'
                    >
                      {page?.label}
                    </Typography>
                  ),
                )}
              <Typography
                variant='caption'
                sx={{
                  mt: '8px',
                  display: 'block',
                  color: '#504E59',
                  fontSize: '12px',
                  fontWeight: 500,
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                }}
              >
                CONTACT:{' '}
                <a
                  href={`mailto:${complianceContactEmail}`}
                  style={{
                    color: '#504E59',
                    textDecoration: 'none',
                    fontWeight: 500,
                  }}
                >
                  {complianceContactEmail?.toUpperCase()}
                </a>
              </Typography>
            </Box>
          </Box>
        ) : (
          /* Show simple Upgrade button for anonymous/fingerprint free users */
          <Box className='sidebar-upgrade-wrapper'>
            <Button
              variant='outlined'
              onClick={handleUpgrade}
              className='sidebar-upgrade-btn'
            >
              Upgrade
            </Button>
          </Box>
        )}
      </Box>

      {/* Collapsed sidebar - show only icon for authenticated/trial users on desktop/tablet */}
      {!open && showProfileSection && !isMobileOnly && (
        <Box className='sidebar-bottom-compact'>
          <Tooltip title={''} placement='right' arrow>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box className='trial-profile-avatar-compact'>
                {user ? userInitial : guestInitial}
              </Box>
              <Typography variant='body2' sx={{ color: '#fff', fontSize: 13 }}>
                {user
                  ? user.full_name || user.email?.split('@')[0]
                  : getProfileName(guestUser?.email, guestUser?.fingerprint_id)}
              </Typography>
              <IconButton
                size='small'
                aria-label={
                  profileExpanded ? 'Collapse profile' : 'Expand profile'
                }
                onClick={toggleProfile}
                sx={{ color: '#fff', ml: 0.5 }}
              >
                {profileExpanded ? <ArrowDropUpIcon /> : <ArrowDropDownIcon />}
              </IconButton>
            </Box>
          </Tooltip>
        </Box>
      )}

      {/* Collapsed sidebar - show vertical Upgrade button for NON-LOGGED-IN users only on desktop/tablet */}
      {!open && !showProfileSection && !isMobileOnly && (
        <Box className='sidebar-bottom-compact sidebar-bottom-compact-with-upgrade'>
          <Tooltip title='Upgrade' placement='right' arrow>
            <Button
              variant='outlined'
              onClick={handleUpgrade}
              className='sidebar-upgrade-btn-vertical'
            >
              Upgrade
            </Button>
          </Tooltip>
        </Box>
      )}

      {/* Profile icon - only show on mobile WHEN SIDEBAR IS OPEN (NOT when closed) */}
      {open && showProfileSection && isMobileOnly && (
        <Box className='sidebar-bottom-compact'>
          <Tooltip title={''} placement='right' arrow>
            <Box className='trial-profile-avatar-compact'>
              {user ? userInitial : guestInitial}
            </Box>
            {/* <Typography variant='body2' sx={{ color: '#fff', fontSize: 13 }}>
                {user
                  ? user.full_name || user.email?.split('@')[0]
                  : getProfileName(guestUser?.email, guestUser?.fingerprint_id)}
              </Typography> */}
          </Tooltip>
        </Box>
      )}

      {/* Menus and dialogs - always available */}
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={closeMenu}
        anchorOrigin={{ vertical: 'center', horizontal: 'right' }}
        transformOrigin={{ vertical: 'center', horizontal: 'left' }}
        classes={{ paper: 'chat-menu-paper' }}
      >
        {/* Hide menu items for shared sessions (public view) */}
        {!isSharedSession(menuFor) && (
          <>
            {/* Show Add to Folder for authenticated users and trial/guest users */}
            {(isAuthenticated || !!guestUser) && (
              <>
                {menuFor?.project_id ? (
                  <MenuItem
                    onClick={handleRemoveFromFolder}
                    className='chat-menu-item'
                  >
                    <WorkOutlineIcon
                      fontSize='small'
                      sx={{ mr: 1, color: '#FF6B6B' }}
                    />
                    Remove from Folder
                  </MenuItem>
                ) : (
                  guestUser?.access_type !== 'free' && (
                    <MenuItem
                      onClick={handleAddToProject}
                      className='chat-menu-item'
                    >
                      <WorkOutlineIcon
                        fontSize='small'
                        sx={{ mr: 1, color: '#95AEFF' }}
                      />
                      Add to Folder
                    </MenuItem>
                  )
                )}
                {/* <Divider sx={{ my: 0.5 }} /> */}
              </>
            )}
            <MenuItem
              onClick={() => setConfirmOpen(true)}
              className='delete-menu-item'
            >
              <DeleteIcon
                sx={{ mr: 1, color: '#95AEFF' }}
                fontSize='small'
                // className='delete-menu-icon'
              />
              Delete
            </MenuItem>
          </>
        )}
      </Menu>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        PaperProps={{ className: 'delete-dialog-paper' }}
      >
        <DialogTitle className='delete-dialog-title'>
          Delete Session
        </DialogTitle>

        <Typography
          variant='body1'
          sx={{ textAlign: 'center !important' }}
          className='delete-dialog-text'
        >
          Are you sure you want to delete this session?
        </Typography>

        <DialogActions className='delete-dialog-actions'>
          <Button
            onClick={confirmDelete}
            variant='outlined'
            disabled={deleting}
            sx={{
              backgroundColor: '#FEFFFF !important',
              border: '1px solid #adacaf !important',
              borderRadius: '16px !important',
              color: '#adacaf',
            }}
          >
            Yes, Delete
          </Button>
          <Button
            onClick={() => setConfirmOpen(false)}
            disabled={deleting}
            sx={{
              backgroundColor: '#504E59 !important',
              border: '1px solid #504E59 !important',
              borderRadius: '16px !important',
              color: '#ffff !important',
              margin: '0 !important',
            }}
          >
            No, Keep
          </Button>
        </DialogActions>
      </Dialog>

      {/* Add to Folder Dialog */}
      {selectedSessionForProject && (
        <AddToProjectDialog
          open={addToProjectOpen}
          onClose={() => {
            setAddToProjectOpen(false);
            setSelectedSessionForProject(null);
          }}
          sessionId={selectedSessionForProject}
          onSuccess={handleProjectSuccess}
        />
      )}
    </Box>
  );
};
