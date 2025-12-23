import React, { useState } from 'react'
import {
  Box,
  Paper,
  TextField,
  Button,
  Typography,
  IconButton,
  InputAdornment,
  Alert,
} from '@mui/material'
import { Visibility, VisibilityOff } from '@mui/icons-material'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { authService, type LoginRequest } from '../services/auth.service'
import '../styles/Login.css'
import { Footer } from '../components/Footer'

export const Login: React.FC = () => {
  const navigate = useNavigate()
  const goHome = () => navigate('/', { replace: true })
  const { login } = useAuth()
  const [form, setForm] = useState<LoginRequest>({ email: '', password: '' })
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleChange =
    (field: keyof LoginRequest) =>
      (e: React.ChangeEvent<HTMLInputElement>) =>
        setForm((f) => ({ ...f, [field]: e.target.value }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!form.email || !form.password) {
      setError('Please enter your email and password.')
      return
    }

    try {
      setLoading(true)
      const emailNorm = form.email.trim().toLowerCase()
      await login(emailNorm, form.password)
      // Persist user id for downstream usage
      const userEmail = authService.getUser()?.email || emailNorm
      sessionStorage.setItem('user_id', userEmail)
      localStorage.setItem('user_id', userEmail)
      navigate('/?autosession=1', { replace: true })
    } catch (err: any) {
      setError(err?.message || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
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
      {/* Topbar with branding */}
      <header className="login-topbar">
        <div className="brand" role="button" tabIndex={0} onClick={goHome} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && goHome()} title="Go to home" style={{ cursor: 'pointer' }}>
          <Box
            component="img"
            src="/images/myPara_logo.svg"
            alt="LEXY logo"
            sx={{ width: 140, height: 30, display: 'block' }}
          />
          {/*<span>LEXY</span>*/}
        </div>
      </header>

      {/* Main hero */}
      <main className="login-hero">
        <section className="login-content">
          <Paper className="login-card" elevation={10}>
            <Typography variant="h4" className="login-heading">Login</Typography>
            <Typography className="login-caption-2">Login or signup to access Lexy</Typography>
            {/*<Typography className="login-caption-2">researched responses.</Typography>*/}

            {error && <Alert severity="error" className="mb-16">{error}</Alert>}

            <Box component="form" onSubmit={handleSubmit}>
              <TextField
                fullWidth
                type="email"
                placeholder="Enter E-Mail ID"
                value={form.email}
                onChange={handleChange('email')}
                className="login-input"
                required
                autoComplete="email"
                InputLabelProps={{ shrink: false }}
              />

              <TextField
                fullWidth
                placeholder="enter password"
                type={showPwd ? 'text' : 'password'}
                value={form.password}
                onChange={handleChange('password')}
                className="login-input login-input--password"
                required
                autoComplete="current-password"
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        onClick={() => setShowPwd((s) => !s)}
                        edge="end"
                        aria-label="toggle password visibility"
                      >
                        {showPwd ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
                InputLabelProps={{ shrink: false }}
              />

              <div className="row-right">
                <button
                  type="button"
                  className="forgot-link"
                  onClick={() => navigate('/forgot-password')}
                >
                  Forgot Password
                </button>
              </div>

              <Button
                fullWidth
                type="submit"
                className="login-cta"
                disabled={loading}
              >
                {loading ? 'Logging in…' : 'Log in'}
              </Button>

              <Typography align="center" className="login-register-row">
                Don’t have an account?{' '}
                <Button
                  variant="text"
                  size="small"
                  onClick={() => navigate('/register')}
                  className="register-link"
                >
                  Register
                </Button>
              </Typography>
            </Box>
          </Paper>
        </section>
      </main>

      {/*<Footer
        links={['About', 'Proprietary Content', 'Pricing', 'Privacy', 'T&C', 'Contact']}
        brand="Whiteband AI, 2025"
        floating={false}
        showLogo={true}
      />*/}
      <Footer links={['About', 'Content Database']} brand="Whiteband AI, 2025" floating={false} showLogo={true} showEmail={true} />

      <div className="glass-pane" aria-hidden="true" />
    </div>
  )
}
