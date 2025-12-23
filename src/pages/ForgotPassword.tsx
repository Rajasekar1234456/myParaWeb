import React, { useState } from 'react'
import { Box, Paper, TextField, Button, Typography, Alert, IconButton } from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { useNavigate } from 'react-router-dom'
import { requestPasswordOtp } from '../services/passwordReset.service'
import '../styles/ForgotPassword.css'
import { Footer } from '../components/Footer'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const ForgotPassword: React.FC = () => {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const goHome = () => navigate('/', { replace: true })
  const goBack = () => navigate(-1)

  const handleSend = async () => {
    setError(null); setInfo(null)
    if (!EMAIL_RE.test(email)) { setError('Enter a valid email.'); return }
    try {
      setLoading(true)
      await requestPasswordOtp(email, 'email')
      setInfo('We sent a verification code to your email.')
      navigate('/forgot-password/verify', { state: { email } })
    } catch (e: any) {
      setError(e?.response?.data?.detail || e.message || 'Failed to send code')
    } finally { setLoading(false) }
  }

  return (
    <div className="fp-page">
      <header className="fp-topbar" role="button" tabIndex={0}
        onClick={goHome} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && goHome()}>
        <div className="fp-brand">
          <Box component="img" src="/images/myPara_logo.svg" alt="LEXY logo" sx={{ width: 140, height: 30, display: 'block' }} />
        </div>
      </header>

      <main className="fp-hero">
        <section className="fp-content">
          <div className="fp-card">
            <div className="fp-backrow">
              <IconButton size="small" onClick={goBack} className="fp-backbtn">
                <ArrowBackIcon fontSize="small" />
              </IconButton>
              <Typography className="fp-backtxt">Back</Typography>
            </div>

            <Typography variant="h5" className="fp-heading">Reset Password</Typography>

            {error && <Alert severity="error" className="fp-mb-16">{error}</Alert>}
            {info && <Alert severity="success" className="fp-mb-16">{info}</Alert>}

            <TextField
              fullWidth
              type="email"
              placeholder="enter registered email id"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="fp-input"
              autoComplete="email"
              variant="outlined"
              InputLabelProps={{ shrink: false }}
            />

            <Button fullWidth onClick={handleSend} className="fp-cta" disabled={loading}>
              {loading ? 'Sending…' : 'Confirm'}
            </Button>

            <div className="fp-orlogin">
              <Typography component="span">or&nbsp;</Typography>
              <Button variant="text" onClick={() => navigate('/login')} className="fp-textlink">Login</Button>
            </div>
          </div>
        </section>
      </main>

      <Footer
        links={['About', 'Content Database']}
        brand="Whiteband AI, 2025"
        floating={false}
        showLogo={true}
        showEmail={true}
      />
    </div>
  )
}

export default ForgotPassword
