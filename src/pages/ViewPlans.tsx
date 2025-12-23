import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { deviceAuthService } from '../services/deviceAuth.service';
import { showErrorToast } from '../utils/toast';
import { analytics } from '../utils/analytics';
import '../styles/ViewPlans.css';

interface ViewPlansProps {
  open?: boolean;
  onClose?: () => void;
}

const ViewPlans: React.FC<ViewPlansProps> = ({
  open = true,
  onClose = () => {},
}) => {
  const [isAnnual, setIsAnnual] = useState(true); // Annual plan selected by default
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const modalRef = useRef<HTMLDivElement>(null);

  const handleStartNow = async () => {
    // Track buy now click
    analytics.trackEvent('buy_now_click', {
      event_category: 'engagement',
      event_label: isAnnual ? 'buy_now_annually' : 'buy_now_monthly',
      plan_type: isAnnual ? 'annual' : 'monthly',
    });

    setIsLoading(true);
    try {
      const days = isAnnual ? 365 : 30;
      const redirectUrl = await deviceAuthService.buySubscription(days);

      // Open redirect URL in new tab
      window.open(redirectUrl, '_blank');
    } catch (error: any) {
      console.error('Failed to initiate payment:', error);
      showErrorToast(error.message || 'Failed to initiate payment');
    } finally {
      setIsLoading(false);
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
    <div className='view-plans-overlay' onClick={handleOverlayClick}>
      <div className='view-plans-modal' ref={modalRef}>
        <div className='plans-content'>
          <div className='plans-header'>
            <h1 className='plans-title'>Explore Plans</h1>
          </div>

          <div className='plans-body'>
            <div className='content-switcher'>
              <button
                className={`switcher-section ${!isAnnual ? 'active' : ''}`}
                onClick={() => setIsAnnual(false)}
              >
                <span className='switcher-label'>Monthly</span>
              </button>
              <button
                className={`switcher-section ${isAnnual ? 'active' : ''}`}
                onClick={() => setIsAnnual(true)}
              >
                <span className='switcher-label'>Annual</span>
              </button>
            </div>

            <div className='monthly-plan'>
              <div className='plan-details'>
                <div className='plan-icon-wrapper'>
                  <img
                    src={
                      isAnnual ? '/images/diamond.svg' : '/images/favorite.svg'
                    }
                    alt='Plan'
                    className='plan-icon'
                  />
                </div>

                <div className='plan-pricing'>
                  <div className='most-purchased-badge'>
                    {isAnnual ? 'MOST VALUE' : 'MOST PURCHASED'}
                  </div>

                  <div className='price-container'>
                    <div className='price-row'>
                      <img
                        src='/images/currency_rupee.svg'
                        alt='₹'
                        className='currency-icon'
                      />
                      <span className='price-value'>
                        {isAnnual ? '9,000' : '900'}
                      </span>
                    </div>
                  </div>

                  <p className='plan-desc'>
                    Unlimited usage for {isAnnual ? '365 days' : '30 days'}
                  </p>
                </div>
              </div>

              <button
                className='start-btn'
                onClick={handleStartNow}
                disabled={isLoading}
              >
                {isLoading ? 'Loading...' : 'Buy Now!'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ViewPlans;
