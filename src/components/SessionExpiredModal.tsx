import React, { useEffect } from 'react';
import '../styles/SessionExpiredModal.css';

interface SessionExpiredModalProps {
  open: boolean;
  onClose?: () => void;
  handleLogin: () => void;
}

export const SessionExpiredModal: React.FC<SessionExpiredModalProps> = ({
  open,
  onClose,
  handleLogin,
}) => {
  // Prevent body scroll when modal is open (important for mobile)
  useEffect(() => {
    if (open) {
      // Save current scroll position
      const scrollY = window.scrollY;
      document.body.style.position = 'fixed';
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = '100%';
      document.body.style.overflow = 'hidden';

      return () => {
        // Restore scroll position when modal closes
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.width = '';
        document.body.style.overflow = '';
        window.scrollTo(0, scrollY);
      };
    }
  }, [open]);

  if (!open) return null;

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only close if clicking directly on overlay, not modal content
    if (e.target === e.currentTarget && onClose) {
      onClose();
    }
  };

  return (
    <div
      className='session-expired-overlay'
      onClick={handleOverlayClick}
      role='dialog'
      aria-modal='true'
      aria-labelledby='session-expired-message'
    >
      <div
        className='session-expired-modal'
        onClick={(e) => e.stopPropagation()}
      >
        <div className='session-expired-content'>
          <p id='session-expired-message' className='session-expired-message'>
            Your session has expired. Please login again to continue
          </p>
          <button
            className='session-expired-login-btn'
            onClick={handleLogin}
            aria-label='Login to continue'
          >
            Login
          </button>
        </div>
      </div>
    </div>
  );
};

export default SessionExpiredModal;
