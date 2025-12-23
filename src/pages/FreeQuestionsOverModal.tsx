import React, { useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import '../styles/FreeQuestionsOverModal.css';

interface FreeQuestionsOverModalProps {
  open?: boolean;
  onClose?: () => void;
  onSignupClick?: () => void;
  onViewPlansClick?: () => void;
}

const FreeQuestionsOverModal: React.FC<FreeQuestionsOverModalProps> = ({ open = true, onClose = () => {}, onSignupClick, onViewPlansClick }) => {
  const navigate = useNavigate();
  const modalRef = useRef<HTMLDivElement>(null);

  const handleSignup = () => {
    if (onSignupClick) {
      onSignupClick();
    } else {
      const currentUrl = window.location.search;
      navigate(`/signup${currentUrl}`, { replace: true });
    }
    onClose();
  };

  const handleViewPlans = () => {
    if (onViewPlansClick) {
      onViewPlansClick();
    } else {
      const currentUrl = window.location.search;
      navigate(`/view-plans${currentUrl}`, { replace: true });
    }
    onClose();
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  useEffect(() => {
    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscapeKey);
    return () => document.removeEventListener('keydown', handleEscapeKey);
  }, [onClose]);

  if (!open) return null;

  return (
    <div className="free-questions-overlay" onClick={handleOverlayClick}>
      <div className="free-questions-modal" ref={modalRef}>
        <div className="modal-content">
          <div className="modal-header">
            <h1 className="modal-title">
              3 questions done!
            </h1>
            <h1 className="modal-title">
              Signup to continue seamlessly
            </h1>
          </div>
          
          <div className="modal-actions">
            <button
              className="modal-signup-btn"
              onClick={handleSignup}
            >
              Signup
            </button>
            
            <div className="modal-separator">or</div>
            
            <button
              className="modal-viewplans-btn"
              onClick={handleViewPlans}
            >
              View Plans
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FreeQuestionsOverModal;