import { Box, Button, IconButton, useMediaQuery } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import { useAuth } from '../contexts/AuthContext';
import { useModals } from './Layout';
import { useGuestAuth } from '../hooks/useGuestAuth';
import { useLocation } from 'react-router-dom';
import { analytics } from '../utils/analytics';

interface TopBarProps {
  onHamburgerClick?: () => void;
  sidebarOpen?: boolean; // Add sidebar state to control button visibility
}

export default function TopBar({
  onHamburgerClick,
  sidebarOpen = false,
}: TopBarProps) {
  const { user } = useAuth();
  const { guestUser } = useGuestAuth();
  const { openShareModal, openSignupModal, openLoginModal } = useModals();
  const location = useLocation();
  const isMobile = useMediaQuery('(max-width: 767px)'); // < 768px to match CSS breakpoint
  const isTablet = useMediaQuery('(min-width: 768px) and (max-width: 1023px)'); // 768px - 1023px
  const isFolderPage =
    location.pathname === '/folders' ||
    location.pathname === '/folders/create' ||
    location.pathname.startsWith('/folders/');

  // Determine user type
  const isFingerprintFreeUser =
    !user && guestUser?.is_fingerprint && guestUser?.access_type === 'free';
  const isTrialUser = !user && guestUser?.access_type === 'trial';

  // Show Share button for authenticated users OR trial users (PRIORITY: if user exists, always show)
  // BUT hide it on Folders or Create Folder pages for all screen sizes
  const showShareButton = (Boolean(user) || isTrialUser) && !isFolderPage;

  // On mobile, hide Login/Signup buttons and Share button when sidebar is open
  const shouldHideButtonsOnMobile = isMobile && sidebarOpen;

  // Check if any buttons (Share/Login/Signup) are visible
  // On mobile, always use topbar-right-2 (with padding) regardless of sidebar state
  const hasVisibleButtons =
    (showShareButton && !shouldHideButtonsOnMobile) ||
    (isFingerprintFreeUser && !shouldHideButtonsOnMobile) ||
    (!user && !guestUser && !shouldHideButtonsOnMobile);

  // On mobile, always use topbar-right-2 (with padding)
  const shouldUseTopbar2 = isMobile || hasVisibleButtons;

  const handleShareClick = () => {
    analytics.trackEvent('share_button_click', {
      event_category: 'engagement',
      event_label: 'share_button',
    });
    openShareModal();
  };

  const handleSignupClick = () => {
    analytics.trackEvent('signup_button_click', {
      event_category: 'engagement',
      event_label: 'signup_button',
    });
    openSignupModal();
  };

  const handleLoginClick = () => {
    analytics.trackEvent('login_button_click', {
      event_category: 'engagement',
      event_label: 'login_button',
    });
    openLoginModal();
  };

  return (
    <Box
      className={shouldUseTopbar2 ? 'topbar-right-2' : 'topbar-right-1'}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        marginRight: {
          xs: '40px !important', // Mobile (0–600px)
          sm: '40px !important', // Tablet
          md: '40px !important', // Web/Desktop
        },
      }}
    >
      {/*R1 : Removed icon Button for Share />*/}
      {/*<IconButton
        className="share-btn"
        color="inherit"
        size="small"
        aria-label="Share"
        onClick={() => {}}
        sx={{ p: 0 }}
      >
        <img src="/images/Share.svg" alt="Share" style={{ display: 'block' }} />
      </IconButton> */}

      {/* Show Share button ONLY for authenticated users OR trial users - Hide on mobile when sidebar is open, hide on all screens for folder pages */}
      {showShareButton && (
        <Button
          className='share-btn'
          variant='text'
          size='small'
          onClick={handleShareClick}
        >
          Share
        </Button>
      )}

      {/* Show Login and Signup buttons for fingerprint free users - Hide on mobile when sidebar is open */}
      {isFingerprintFreeUser && (
        <>
          <Button
            className='login-btn'
            variant='text'
            size='small'
            onClick={handleLoginClick}
          >
            Login
          </Button>
          <Button
            className='signup-btn'
            variant='text'
            size='small'
            onClick={handleSignupClick}
          >
            Signup
          </Button>
        </>
      )}

      {/*R1 : Removed register button */}
      {/*{!user && (
        <Button
          className="register-btn"
          variant="contained"
          onClick={() => navigate('/register')}
        >
          Get Started
        </Button>
      )} */}

      {/* Show Signup button only for completely anonymous users (no auth, no guest) - Hide on mobile when sidebar is open */}
      {!user && !guestUser && !shouldHideButtonsOnMobile && (
        <Button
          className='signup-btn'
          variant='text'
          onClick={handleSignupClick}
        >
          Signup
        </Button>
      )}

      {/* Hamburger menu for mobile only (< 768px), placed to the right of Signup button */}
      {onHamburgerClick && (
        <IconButton
          className='hamburger-menu'
          onClick={onHamburgerClick}
          sx={{
            display: { xs: 'flex', sm: 'none' },
            p: 1,
            ml: 0.5,
            color: '#1F1E24',
          }}
          aria-label='Toggle sidebar'
        >
          <MenuIcon />
        </IconButton>
      )}
    </Box>
  );
}
