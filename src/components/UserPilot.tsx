import React, { useState, useEffect, useMemo } from 'react';
import Joyride, { STATUS, EVENTS, ACTIONS } from 'react-joyride';
import type { Step, CallBackProps } from 'react-joyride';

interface UserPilotProps {
  run?: boolean;
  onComplete?: () => void;
  onSkip?: () => void;
}

const UserPilot: React.FC<UserPilotProps> = ({
  run = false,
  onComplete,
  onSkip,
}) => {
  const [runTour, setRunTour] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // Detect mobile screen size
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const theme = typeof window !== 'undefined' ? window : undefined;
  const isTablet = theme
    ? window.innerWidth >= 768 && window.innerWidth < 1200
    : false;

  // Define tour steps with responsive placement
  const steps = useMemo<Step[]>(
    () => [
      // {
      //   target: '.chat-search',
      //   content: 'This AI model has currently been trained only on Indian corporate laws & cases (as set out on the mypara landing page). Please use it accordingly and keep this in mind - happy researching!',
      //   title: 'ATTENTION!',
      //   placement: isMobile ? 'center' : 'top',
      //   disableBeacon: true,
      // },
      {
        target: '.nav-item:first-child',
        content:
          'Begin a new or separate research thread to keep different topics organised.',
        title: 'New Session',
        placement: isMobile ? 'center' : 'right',
        disableBeacon: true,
      },
      {
        target: isMobile
          ? 'body'
          : isTablet
          ? '.trial-profile-avatar-compact'
          : '.upgrade-button',
        content:
          'Upgrade to paid plan to continue your research and unlock advanced features.',
        title: 'Upgrade to Paid Plan',
        placement: isMobile ? 'center' : 'top',
        disableBeacon: true,
      },
      {
        target: '.signup-btn',
        content: 'Signup to get 7 days of free trial access.',
        title: 'Signup',
        placement: isMobile ? 'center' : 'left',
        disableBeacon: true,
      },
      {
        target: '.chat-search',
        content: 'Ask away! Begin your myPara legal research here.',
        title: 'Start here',
        placement: isMobile ? 'center' : 'top',
        disableBeacon: true,
      },
    ],
    [isMobile, isTablet],
  );

  useEffect(() => {
    // Only run if explicitly told to via prop
    if (run) {
      setRunTour(true);
    }
  }, [run]);

  // Prevent body scrollbars when tour is active
  useEffect(() => {
    if (runTour) {
      // Disable scrolling on body and html when tour is active
      const originalBodyOverflow = document.body.style.overflow;
      const originalBodyOverflowX = document.body.style.overflowX;
      const originalBodyOverflowY = document.body.style.overflowY;
      const originalBodyPosition = document.body.style.position;
      const originalBodyWidth = document.body.style.width;
      const originalHtmlOverflow = document.documentElement.style.overflow;
      const originalHtmlOverflowX = document.documentElement.style.overflowX;
      const originalHtmlOverflowY = document.documentElement.style.overflowY;
      const originalHtmlWidth = document.documentElement.style.width;

      // Prevent both horizontal and vertical scrolling
      document.body.style.overflow = 'hidden';
      document.body.style.overflowX = 'hidden';
      document.body.style.overflowY = 'hidden';
      document.body.style.position = 'relative';
      document.body.style.width = '100%';
      document.documentElement.style.overflow = 'hidden';
      document.documentElement.style.overflowX = 'hidden';
      document.documentElement.style.overflowY = 'hidden';
      document.documentElement.style.width = '100%';

      // Also prevent scrolling on main content container if it exists
      const mainContent = document.querySelector(
        '.main-content',
      ) as HTMLElement;
      const originalMainContentOverflow = mainContent?.style.overflow;
      const originalMainContentOverflowX = mainContent?.style.overflowX;
      const originalMainContentOverflowY = mainContent?.style.overflowY;

      if (mainContent) {
        mainContent.style.overflow = 'hidden';
        mainContent.style.overflowX = 'hidden';
        mainContent.style.overflowY = 'hidden';
      }

      return () => {
        // Restore original overflow when tour ends
        document.body.style.overflow = originalBodyOverflow;
        document.body.style.overflowX = originalBodyOverflowX;
        document.body.style.overflowY = originalBodyOverflowY;
        document.body.style.position = originalBodyPosition;
        document.body.style.width = originalBodyWidth;
        document.documentElement.style.overflow = originalHtmlOverflow;
        document.documentElement.style.overflowX = originalHtmlOverflowX;
        document.documentElement.style.overflowY = originalHtmlOverflowY;
        document.documentElement.style.width = originalHtmlWidth;

        // Restore main content scrolling
        if (mainContent) {
          mainContent.style.overflow = originalMainContentOverflow || '';
          mainContent.style.overflowX = originalMainContentOverflowX || '';
          mainContent.style.overflowY = originalMainContentOverflowY || '';
        }
      };
    }
  }, [runTour]);

  const handleJoyrideCallback = (data: CallBackProps) => {
    const { status, action, type } = data;
    const finishedStatuses: string[] = [STATUS.FINISHED, STATUS.SKIPPED];

    // Tour completed or skipped
    if (finishedStatuses.includes(status)) {
      setRunTour(false);

      if (status === STATUS.FINISHED) {
        onComplete?.();
      } else if (status === STATUS.SKIPPED) {
        onSkip?.();
      }
    }

    // Handle close button click
    if (type === EVENTS.STEP_AFTER && action === ACTIONS.CLOSE) {
      setRunTour(false);
      onSkip?.();
    }
  };

  return (
    <Joyride
      steps={steps}
      run={runTour}
      continuous
      showProgress={false}
      showSkipButton
      scrollToFirstStep
      scrollOffset={100}
      disableOverlayClose
      spotlightClicks={false}
      callback={handleJoyrideCallback}
      floaterProps={{
        disableFlip: false,
        disableAnimation: false,
        styles: {
          floater: {
            maxWidth: isMobile ? 'calc(100vw - 32px)' : '400px',
            boxSizing: 'border-box',
            ...(isMobile
              ? {
                  left: '50%',
                  transform: 'translateX(-50%)',
                }
              : {}),
          },
        },
      }}
      disableScrollParentFix={false}
      styles={{
        options: {
          primaryColor: '#1935FF',
          zIndex: 10000,
          arrowColor: '#fff',
          backgroundColor: '#fff',
          textColor: '#333',
          overlayColor: 'rgba(0, 0, 0, 0.5)',
        },
        overlay: {
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          overflow: 'hidden',
        },
        tooltip: {
          borderRadius: 12,
          fontSize: isMobile ? 13 : 14,
          padding: isMobile ? 16 : 20,
          fontFamily: 'Figtree, sans-serif !important',
          maxWidth: isMobile ? 'calc(100vw - 32px)' : '400px',
          margin: isMobile ? '8px auto' : '0',
          boxSizing: 'border-box',
          wordWrap: 'break-word',
          overflowWrap: 'break-word',
          overflow: 'hidden',
          position: 'relative',
          left: isMobile ? '50%' : 'auto',
          right: isMobile ? 'auto' : 'auto',
          transform: isMobile ? 'translateX(-50%)' : 'none',
        },
        tooltipTitle: {
          fontSize: isMobile ? 16 : 18,
          fontWeight: 600,
          marginBottom: 8,
          color: '#1F1D1A',
          fontFamily: 'Figtree, sans-serif !important',
        },
        tooltipContent: {
          fontSize: isMobile ? 13 : 14,
          lineHeight: 1.6,
          color: '#5f6368',
          padding: '8px 0',
          fontFamily: 'Figtree, sans-serif !important',
        },
        buttonNext: {
          backgroundColor: '#1935FF',
          borderRadius: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: isMobile ? 13 : 14,
          padding: isMobile ? '6px 12px' : '8px 16px',
          outline: 'none',
          fontWeight: 500,
        },
        buttonBack: {
          color: '#5f6368',
          marginRight: 8,
          fontSize: isMobile ? 13 : 14,
        },
        buttonSkip: {
          color: '#9ca3af',
          fontSize: isMobile ? 12 : 13,
        },
        spotlight: {
          borderRadius: 8,
        },
      }}
      locale={{
        back: 'Previous',
        close: 'Close',
        last: 'Finish',
        next: 'Next',
        skip: 'Skip Tour',
      }}
    />
  );
};

export default UserPilot;
