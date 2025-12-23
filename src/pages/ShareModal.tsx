import React, { useState, useRef, useEffect } from 'react';
import '../styles/ShareModal.css';
import { shareService } from '../services/share.service';
import { useSearchParams } from 'react-router-dom';

interface ShareModalProps {
  onClose?: () => void;
}

const ShareModal: React.FC<ShareModalProps> = ({ onClose }) => {
  const [searchParams] = useSearchParams();
  const [linkUrl, setLinkUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  
  // Get current session ID
  const sessionId = 
    searchParams.get('session_id') || 
    sessionStorage.getItem('session_id') || 
    localStorage.getItem('session_id') || 
    '';

  const handleClose = () => {
    if (onClose) {
      onClose();
    }
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      handleClose();
    }
  };

  // Create shared session on mount
  useEffect(() => {
    const createShareLink = async () => {
      if (!sessionId) {
        setError('No session found. Please start a conversation first.');
        setLoading(false);
        return;
      }
      
      try {
        setLoading(true);
        setError(null);
        const response = await shareService.createSharedSession(sessionId);
        const fullUrl = shareService.getFullShareUrl(response.share_url);
        setLinkUrl(fullUrl);
      } catch (err: any) {
        console.error('Error creating share link:', err);
        setError(err.response?.data?.detail || err.message || 'Failed to create share link');
      } finally {
        setLoading(false);
      }
    };
    
    createShareLink();
  }, [sessionId]);

  const handleGetLink = async () => {
    if (!linkUrl) return;
    
    try {
      await navigator.clipboard.writeText(linkUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy link:', err);
      // Fallback: select the input text
      const input = document.querySelector('.link-input') as HTMLInputElement;
      if (input) {
        input.select();
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    }
  };

  const handleSocialShare = (platform: string) => {
    const shareUrl = encodeURIComponent(linkUrl);
    const shareText = encodeURIComponent('Check out this content on myPara!');
    let shareLink = '';

    switch (platform) {
      case 'instagram':
        navigator.clipboard.writeText(linkUrl);
        //console.log('Link copied for Instagram sharing');
        break;
      case 'facebook':
        shareLink = `https://www.facebook.com/sharer/sharer.php?u=${shareUrl}`;
        break;
      case 'whatsapp':
        shareLink = `https://wa.me/?text=${shareText}%20${shareUrl}`;
        break;
    }

    if (shareLink) {
      window.open(shareLink, '_blank', 'width=600,height=400');
    }
  };

  useEffect(() => {
    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    document.addEventListener('keydown', handleEscapeKey);
    return () => document.removeEventListener('keydown', handleEscapeKey);
  }, []);

  return (
    <div className="share-modal-overlay" onClick={handleOverlayClick}>
      <div className="share-modal" ref={modalRef}>
        <div className="share-modal-content">
          <div className="share-section">
            <h1 className="share-title">SHARE</h1>
            <div className="social-icons">
              <button
                className="social-icon instagram"
                onClick={() => handleSocialShare('instagram')}
              >
                <img src="/images/instagram.svg" alt="Instagram" />
              </button>
              <button
                className="social-icon facebook"
                onClick={() => handleSocialShare('facebook')}
              >
                <img src="/images/facebook.svg" alt="Facebook" />
              </button>
              <button
                className="social-icon whatsapp"
                onClick={() => handleSocialShare('whatsapp')}
              >
                <img src="/images/whatsapp.svg" alt="WhatsApp" />
              </button>
            </div>
          </div>

          <div className="link-section">
            <div className="link-header">
              <img src="/images/link.svg" alt="" className="link-icon" />
              <span className="link-label">Share this URL</span>
            </div>
            {loading ? (
              <div style={{ padding: '20px', textAlign: 'center' }}>
                <p>Creating shareable link...</p>
              </div>
            ) : error ? (
              <div style={{ padding: '20px', textAlign: 'center', color: '#ef4444' }}>
                <p>{error}</p>
              </div>
            ) : (
            <div className="link-controls">
              <div className="text-field-share">
                <input
                  type="text"
                  value={linkUrl}
                    readOnly
                  className="link-input"
                />
              </div>
              <button className="get-link-btn" onClick={handleGetLink}>
                  {copied ? 'Copied!' : 'Copy URL'}
              </button>
            </div>
            )}
            {linkUrl && !loading && !error && (
              <p style={{ fontSize: '12px', color: '#666', marginTop: '8px', textAlign: 'center' }}>
                This link will expire in 24 hours
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ShareModal;