import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Box } from '@mui/material'
import '../styles/Landing.css'
import { Footer } from '../components/Footer'
import { GuestAuthDialog } from '../components/GuestAuthDialog'
import FreeLimitDialog from '../components/FreeLimitDialog'
import TrialEndedModal from './TrialEndedModal'
import { useGuestAuth } from '../hooks/useGuestAuth'
import { authService } from '../services/auth.service'
import { analytics } from '../utils/analytics'

export default function Landing() {
  const [q, setQ] = useState('')
  const [authOpen, setAuthOpen] = useState(false)
  const [limitOpen, setLimitOpen] = useState(false)
  const [trialEndedOpen, setTrialEndedOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const navigate = useNavigate()
  const { guestUser, updateGuestUser, canAskQuestion, isTrial, isTrialExpired } = useGuestAuth()

  const isAuthenticated = authService.isAuthenticated()
  const hasGuest = !!(guestUser?.email || guestUser?.fingerprint_id)
  const canAsk = useMemo(
    () => {
      if (isAuthenticated) return true
      if (isTrial && isTrialExpired()) return false
      return canAskQuestion()
    },
    [isAuthenticated, isTrial, isTrialExpired, canAskQuestion]
  )

  useEffect(() => {
    const prev = sessionStorage.getItem('landing_q')
    if (prev) setQ(prev)
    
    // Track landing page view
    analytics.trackPageView('/landing', 'Landing Page');
    analytics.trackEvent('landing_page_view', {
      event_category: 'page_view',
      event_label: 'landing_page',
    });
  }, [])

  const routeWithAutostart = (text: string, email?: string) => {
    const trimmed = text.trim()
    if (!trimmed) return

    //console.log('🚀 Routing with autostart:', { text: trimmed, email })

    // Persist question for resilience
    sessionStorage.setItem('landing_q', trimmed)

    const params = new URLSearchParams({
      autostart: '1',
      q: trimmed,
      ...(email ? { email } : {})
    })

    // Navigate to home with autostart params
    navigate(`/?${params.toString()}`)
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    const text = q.trim()
    if (!text) return

    // Track ask question event from landing page
    analytics.trackEvent('ask_question_click', {
      event_category: 'engagement',
      event_label: 'ask_question_landing',
    });

    //console.log('📝 Form submitted:', { text, isAuthenticated, hasGuest, canAsk })

    setSubmitting(true)
    try {
      if (isAuthenticated) {
        // Authenticated users can proceed immediately
        routeWithAutostart(text)
        return
      }

      if (!hasGuest) {
        // No guest auth yet - trigger OTP flow
        //console.log('🔐 Starting guest auth flow')
        setAuthOpen(true)
        return
      }

      // Check if trial has expired
      if (isTrial && isTrialExpired()) {
        //console.log('⚠️ Trial has expired')
        setTrialEndedOpen(true)
        return
      }

      if (!canAsk) {
        // Guest limit reached
        //console.log('⚠️ Guest limit reached')
        setLimitOpen(true)
        return
      }

      // Guest user with remaining questions
      routeWithAutostart(text, guestUser?.email)
    } finally {
      setSubmitting(false)
    }
  }

  const onGuestAuthenticated = (data: any) => {
    //console.log('✅ Guest authentication completed:', data)
    updateGuestUser(data)
    setAuthOpen(false)

    // Check server-returned quota if present
    const allowed =
      typeof data?.remaining_questions === 'number'
        ? data.remaining_questions > 0
        : canAskQuestion

    if (!allowed) {
      //console.log('❌ No questions remaining after auth')
      setLimitOpen(true)
      return
    }

    // Process the pending question
    const text = q.trim() || sessionStorage.getItem('landing_q') || ''
    if (text) {
      //console.log('🎯 Processing question after guest auth:', text)
      routeWithAutostart(text, data?.email)
    }
  }

  const setExampleQuestion = (question: string) => {
    setQ(question)
  }

  return (
    <div className="lp-page">
      <div className="lp-bg-video" aria-hidden="true">
        <video
          className="lp-bg-video__el"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          poster="/images/0_Abstract_Blurred_1280x720.svg"    // optional fallback image
        >
          <source src="/images/0_Abstract_Blurred_1280x720.mp4" type="video/mp4" />
        </video>

        {/* Optional soft overlay to keep text readable */}
        <div className="lp-bg-video__scrim"></div>
      </div>
      <header className="lp-topbar">
        <div className="brand">
          <Box component="img" src="/images/lexy_logo.svg" alt="LEXY logo" sx={{ width: 140, height: 30, display: 'block' }} />
        </div>
        <div className="lp-actions">
          <button 
            className="lp-btn lp-btn--ghost" 
            onClick={() => {
              analytics.trackEvent('login_button_click', {
                event_category: 'engagement',
                event_label: 'login_button_landing',
              });
              navigate('/login');
            }}
          >
            Login
          </button>
          <button 
            className="lp-btn lp-btn--primary" 
            onClick={() => {
              analytics.trackEvent('signup_button_click', {
                event_category: 'engagement',
                event_label: 'signup_button_landing',
              });
              navigate('/register');
            }}
          >
            Get Started
          </button>
        </div>
      </header>

      <main className="lp-hero">
        <h1 className="lp-title">Lexy</h1>
        <h2 className="lp-subtitle">Your AI Junior</h2>
        <h5>Search over <strong>17,000 Judgments, 100+ Statutes,</strong> and expertly <strong>curated legal content</strong> - all in one place!</h5>

        <form className="lp-search" onSubmit={onSubmit}>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ask any question on Indian Corporate Law"
            aria-label="Your question"
            disabled={submitting}
          />
          <button type="submit" className="lp-search-icon" aria-label="Ask" disabled={submitting || !q.trim()}>
            <img src="/images/Search.svg" alt="" />
          </button>
        </form>

        <div className="lp-links">
          <span className="lp-links-label">ASK ANY QUESTION ON:</span>
          <a 
            className="lp-link" 
            onClick={() => {
              analytics.trackEvent('sample_question_click', {
                event_category: 'engagement',
                event_label: 'sample_question_companies_act',
                question_text: 'Key provisions of the Companies Act?',
              });
              setExampleQuestion('Key provisions of the Companies Act?');
            }}
          >
            Companies Act
          </a>
          <span className="lp-separator">|</span>
          <a 
            className="lp-link" 
            onClick={() => {
              analytics.trackEvent('sample_question_click', {
                event_category: 'engagement',
                event_label: 'sample_question_sebi',
                question_text: 'Important SEBI regulations for listed companies?',
              });
              setExampleQuestion('Important SEBI regulations for listed companies?');
            }}
          >
            SEBI Regulations
          </a>
          <span className="lp-separator">|</span>
          <a 
            className="lp-link" 
            onClick={() => {
              analytics.trackEvent('sample_question_click', {
                event_category: 'engagement',
                event_label: 'sample_question_ibc',
                question_text: 'Main provisions under IBC?',
              });
              setExampleQuestion('Main provisions under IBC?');
            }}
          >
            IBC
          </a>
          <span className="lp-separator">|</span>
          <a 
            className="lp-link" 
            onClick={() => {
              analytics.trackEvent('sample_question_click', {
                event_category: 'engagement',
                event_label: 'sample_question_competition_act',
                question_text: 'Basics of the Competition Act?',
              });
              setExampleQuestion('Basics of the Competition Act?');
            }}
          >
            Competition Act
          </a>
        </div>
      </main>

      <Footer links={['About', 'Content Database']} brand="Whiteband AI, 2025" floating={false} showLogo={true} showEmail={true} />

      {/* Guest authentication dialog */}
      <GuestAuthDialog
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onGuestAuthenticated={onGuestAuthenticated}
        onVerifiedStart={(g) => {
          // Immediately start the flow after OTP
          const text = q.trim() || sessionStorage.getItem('landing_q') || ''
          if (text) {
            //console.log('🎯 Starting flow immediately after OTP verification:', text)
            routeWithAutostart(text, g?.email)
          }
        }}
      />

      {/* Free limit dialog */}
      <FreeLimitDialog
        open={limitOpen}
        onClose={() => setLimitOpen(false)}
      />
      
      {/* Trial ended dialog */}
      <TrialEndedModal 
        open={trialEndedOpen} 
        onClose={() => setTrialEndedOpen(false)}
        onViewPlansClick={() => {
          setTrialEndedOpen(false)
          navigate('/view-plans')
        }}
      />
    </div>
  )
}