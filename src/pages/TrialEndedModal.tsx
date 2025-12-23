import React, { useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import '../styles/TrialEndedModal.css';

interface TrialEndedModalProps {
  open?: boolean;
  onClose?: () => void;
  onViewPlansClick?: () => void;
}

const TrialEndedModal: React.FC<TrialEndedModalProps> = ({ 
  open = true, 
  onClose = () => {}, 
  onViewPlansClick 
}) => {
  const navigate = useNavigate();
  const modalRef = useRef<HTMLDivElement>(null);

  const handleViewPlans = () => {
    if (onViewPlansClick) {
      onViewPlansClick();
    } else {
      navigate('/view-plans');
    }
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
    <div className="trial-ended-overlay" onClick={handleOverlayClick}>
      <div className="trial-ended-modal" ref={modalRef}>
        <div className="modal-content">
          <div className="modal-header">
            <h1 className="trial-ended-title">Your Free Trial has ended</h1>
            <p className="trial-ended-subtitle">
              Upgrade now to keep enjoying myPara
            </p>
          </div>
          
          <button 
            className="trial-ended-view-plans-btn"
            onClick={handleViewPlans}
          >
            View Plans
          </button>
        </div>
      </div>
    </div>
  );
};

export default TrialEndedModal;