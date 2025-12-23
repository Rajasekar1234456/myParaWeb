import React, { useState, useEffect } from 'react';
import CloseIcon from '@mui/icons-material/Close';
import '../styles/DisclaimerNotification.css';

interface DisclaimerNotificationProps {
  autoCloseDuration?: number;
}

export const DisclaimerNotification: React.FC<DisclaimerNotificationProps> = ({
  autoCloseDuration = 5000,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [shouldRender, setShouldRender] = useState(false);

  useEffect(() => {
    //console.log('🔔 DisclaimerNotification mounted');

    // ALWAYS show for testing - comment out the check
    // const disclaimerShown = sessionStorage.getItem('disclaimer_shown');

    //console.log('✨ Showing disclaimer');
    setShouldRender(true);

    // Show disclaimer after a short delay
    const showTimer = setTimeout(() => {
      //console.log('👁️ Making disclaimer visible');
      setIsVisible(true);
    }, 100);

    // Auto-close after duration
    const closeTimer = setTimeout(() => {
      //console.log('⏰ Auto-closing disclaimer');
      handleClose();
    }, autoCloseDuration + 100);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(closeTimer);
    };
  }, [autoCloseDuration]);

  const handleClose = () => {
    //console.log('❌ Closing disclaimer');
    setIsVisible(false);
    setTimeout(() => {
      setShouldRender(false);
    }, 300);
  };

  //console.log('🎨 Render state:', { shouldRender, isVisible });

  if (!shouldRender) {
    return null;
  }

  return (
    <div
      className="disclaimer-notification-figma"
      style={{
        position: 'fixed',
        bottom: '20px',
        right: '20px',
        opacity: isVisible ? 1 : 0,
        transform: isVisible ? 'translateY(0)' : 'translateY(20px)',
        transition: 'opacity 0.3s ease, transform 0.3s ease',
        pointerEvents: isVisible ? 'auto' : 'none',
      }}
    >
      {/* Close button positioned half above the box */}
      <button
        onClick={handleClose}
        className="disclaimer-close-btn-figma"
        aria-label="Close disclaimer"
      >
        <CloseIcon />
      </button>

      {/* Content wrapper */}
      <div className="disclaimer-content-wrapper">
        {/* Header with just the title */}
        <div className="disclaimer-header-figma">
          <span className="disclaimer-title-figma">
            DISCLAIMER
          </span>
        </div>
        {/* Body text */}
        <div className="disclaimer-body-figma">
          The content on myPara is sourced from verified materials and offers
          AI-powered insights. It does not constitute legal advice.
        </div>
      </div>
    </div>
  );
};
