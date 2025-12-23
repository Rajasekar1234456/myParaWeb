import { useEffect } from 'react'
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from './contexts/AuthContext'
import { analytics } from './utils/analytics'

import { Layout } from './components/Layout'
import { LoadingSpinner } from './components/LoadingSpinner'
import { Home } from './pages/Home'
import { Folders } from './pages/Folders'
import { FolderDetail } from './pages/FolderDetail'
import ContentDatabase from './pages/ContentDatabase'
import ForgotPassword from './pages/ForgotPassword'
import ForgotPasswordVerify from './pages/VerifyOTPPassword'
import SignupModal from './pages/SignupModal'
import FreeQuestionsOverModal from './pages/FreeQuestionsOverModal'
import TrialEndedModal from './pages/TrialEndedModal'
import VerificationCode from './pages/VerificationCode'
import ShareModal from './pages/ShareModal'
import SharedSession from './pages/SharedSession'
import OAuthCallback from './pages/OAuthCallback'

// Component to render Home page with modal overlay
const HomeWithModal: React.FC<{ modal: string }> = ({ modal }) => {
  const navigate = useNavigate();
  
  const renderModal = () => {
    switch (modal) {
      case 'signup':
        return <SignupModal 
          open={true} 
          onClose={() => navigate('/')} 
          onViewPlansClick={() => {
            //console.log('ViewPlans clicked in route-based SignupModal');
            // Navigate to home with a flag to open ViewPlans
            navigate('/?openViewPlans=true');
          }}
        />;
      case 'verification':
        return <VerificationCode />;
      case 'free-questions-over':
        return <FreeQuestionsOverModal />;
      case 'trial-ended':
        return <TrialEndedModal />;
      case 'share':
        return <ShareModal />;
      default:
        return null;
    }
  };

  return (
    <>
      <Home />
      {renderModal()}
    </>
  );
};

function App() {
  const { isLoading } = useAuth()
  const location = useLocation()

  // Track page views on route changes
  useEffect(() => {
    // Get landing page hostname/IP from environment variable
    // Supports both hostnames (e.g., slm.mypara.ai) and IP addresses (e.g., 192.168.1.9)
    const landingPageHost = import.meta.env.VITE_LANDING_PAGE_HOSTNAME || 'slm.mypara.ai';
    const currentHost = window.location.hostname;
    
    // Track page view for landing page (root path)
    // Check if current hostname matches configured hostname/IP (exact match or contains)
    const isLandingPage = location.pathname === '/' && 
      (currentHost === landingPageHost || currentHost.includes(landingPageHost));
    
    if (isLandingPage) {
      analytics.trackPageView('/', 'Landing Page')
      analytics.trackEvent('landing_page_view', {
        event_category: 'page_view',
        event_label: 'landing_page',
      })
    } else {
      // Track other page views
      analytics.trackPageView(location.pathname)
    }
  }, [location.pathname])

  if (isLoading) return <LoadingSpinner />

  return (
    <Routes>
      {/* Public shared session route - inside Layout for sidebar and header */}
      <Route path="/shared/:shareId" element={
        <Layout>
          <SharedSession />
        </Layout>
      } />
      
      {/* All other routes wrapped in Layout */}
      <Route path="/" element={
        <Layout>
          <Home />
        </Layout>
      } />
      
      <Route path="/folders" element={
        <Layout>
          <Folders />
        </Layout>
      } />
      
      <Route path="/folders/create" element={
        <Layout>
          <Folders />
        </Layout>
      } />
      
      <Route path="/folders/:folderId" element={
        <Layout>
          <FolderDetail />
        </Layout>
      } />
      
      <Route path="/content-database" element={
    <Layout>
          <ContentDatabase />
        </Layout>
      } />
      
      <Route path="/forgot-password" element={
        <Layout>
          <ForgotPassword />
        </Layout>
      } />
      
      <Route path="/forgot-password/verify" element={
        <Layout>
          <ForgotPasswordVerify />
        </Layout>
      } />
        
        {/* New Modal and Plan Routes - These will overlay on top of Home */}
      <Route path="/signup" element={
        <Layout>
          <HomeWithModal modal="signup" />
        </Layout>
      } />
      
      <Route path="/verification" element={
        <Layout>
          <HomeWithModal modal="verification" />
        </Layout>
      } />
      
      <Route path="/free-questions-over" element={
        <Layout>
          <HomeWithModal modal="free-questions-over" />
        </Layout>
      } />
      
      <Route path="/trial-ended" element={
        <Layout>
          <HomeWithModal modal="trial-ended" />
        </Layout>
      } />
      
      <Route path="/share" element={
        <Layout>
          <HomeWithModal modal="share" />
        </Layout>
      } />
      
      {/* OAuth Callback Route - No Layout needed */}
      <Route path="/oauth/callback" element={<OAuthCallback />} />
      <Route path="/auth/google/callback" element={<OAuthCallback />} />
        
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
  )
}

export default App
