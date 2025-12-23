import React, { useRef, useState } from 'react'
import { Box, Paper, TextField, Button, Typography, IconButton, InputAdornment, Alert } from '@mui/material'
import { Visibility, VisibilityOff } from '@mui/icons-material'
import { useNavigate } from 'react-router-dom'
import { authService } from '../services/auth.service'
import type { RegisterRequest } from '../services/auth.service'
import '../styles/Register.css'
import { Footer } from '../components/Footer'

type ExtendedRegisterRequest = RegisterRequest & {
  full_name: string
  mobile: string
}

const normalizeSpaces = (s: string) => s.replace(/\s+/g, ' ').trim()

export const Register: React.FC = () => {
  const navigate = useNavigate()
  const goHome = () => navigate('/', { replace: true })

  const [form, setForm] = useState<ExtendedRegisterRequest>({
    email: '',
    password: '',
    full_name: '',
    mobile: '',
  })
  const [confirm, setConfirm] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // for native tooltip on confirm mismatch
  const confirmRef = useRef<HTMLInputElement>(null)

  const onChange =
    (field: keyof ExtendedRegisterRequest) =>
      (e: React.ChangeEvent<HTMLInputElement>) =>
        setForm((f) => ({ ...f, [field]: e.target.value }))

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    // If any required/pattern/type validations fail, the browser will block submit
    // and this handler won't run — that’s how we get the native tooltips.
    e.preventDefault()
    setError(null)

    // Native check passed, now enforce password match with native tooltip
    if (form.password !== confirm) {
      // set a temporary custom validity on the confirm field
      confirmRef.current?.setCustomValidity('Passwords do not match')
      confirmRef.current?.reportValidity()
      // clear it so next attempt re-validates cleanly
      setTimeout(() => confirmRef.current?.setCustomValidity(''), 0)
      return
    }

    const payload: ExtendedRegisterRequest = {
      ...form,
      email: form.email.trim().toLowerCase(),     // lowercase email for API
      full_name: normalizeSpaces(form.full_name), // collapse multiple spaces
      mobile: form.mobile.trim(),
      password: form.password,
    }

    try {
      setLoading(true)
      await authService.register(payload)
      navigate('/login')
    } catch (err: any) {
      setError(err.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="ru-page">
      <div className="ru-bg-video" aria-hidden="true">
        <video
          className="ru-bg-video__el"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          poster="/images/0_Abstract_Blurred_1280x720.svg"
        >
          <source src="/images/0_Abstract_Blurred_1280x720.mp4" type="video/mp4" />
        </video>
        <div className="ru-bg-video__scrim"></div>
      </div>

      <header className="ru-topbar">
        <div
          className="brand"
          role="button"
          tabIndex={0}
          onClick={goHome}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && goHome()}
          title="Go to home"
          style={{ cursor: 'pointer' }}
        >
          <Box component="img" src="/images/myPara_logo.svg" alt="LEXY logo" sx={{ width: 140, height: 30, display: 'block' }} />
        </div>
        <div className="ru-actions">
          <button className="ru-btn ru-btn--ghost" onClick={() => navigate('/login')}>Login</button>
        </div>
      </header>

      <main className="ru-hero">
        <section className="ru-content">
          <Typography variant="h4" className="ru-title">Register on Lexy</Typography>
          <Typography className="ru-subtitle">Your AI Junior.</Typography>

          {error && <Alert severity="error" className="mb-16">{error}</Alert>}

          <Paper className="ru-card" elevation={6}>
            <Box component="form" onSubmit={submit}>
              {/* Full Name: require at least two words using native pattern */}
              <TextField
                fullWidth
                placeholder="Full Name"
                value={form.full_name}
                onChange={onChange('full_name')}
                className="field"
                required
                InputLabelProps={{ shrink: false }}
                inputProps={{
                  // at least "word space word"
                  pattern: '\\S+\\s+\\S+.*',
                  title: 'Enter first & last name',
                }}
              />

              <TextField
                fullWidth
                type="email"
                placeholder="Enter E-Mail ID"
                value={form.email}
                onChange={onChange('email')}
                className="field"
                required
                autoComplete="email"
                InputLabelProps={{ shrink: false }}
              />

              <TextField
                fullWidth
                placeholder="Enter Mobile Number"
                value={form.mobile}
                onChange={onChange('mobile')}
                className="field"
                required
                inputProps={{ inputMode: 'numeric', pattern: '[0-9]*' }}
                InputLabelProps={{ shrink: false }}
              />

              <TextField
                fullWidth
                placeholder="Enter Password"
                type={showPwd ? 'text' : 'password'}
                value={form.password}
                onChange={onChange('password')}
                className="field"
                required
                autoComplete="new-password"
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowPwd((s) => !s)} edge="end">
                        {showPwd ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
                InputLabelProps={{ shrink: false }}
              />

              <TextField
                fullWidth
                placeholder="Confirm Password"
                type={showPwd ? 'text' : 'password'}
                value={confirm}
                onChange={(e) => {
                  setConfirm(e.target.value)
                  // clear custom validity when user edits
                  if (confirmRef.current) confirmRef.current.setCustomValidity('')
                }}
                inputRef={confirmRef}
                className="field"
                required
                autoComplete="new-password"
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowPwd((s) => !s)} edge="end">
                        {showPwd ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
                InputLabelProps={{ shrink: false }}
              />

              <Button fullWidth type="submit" className="cta-purple" disabled={loading}>
                {loading ? 'Creating account…' : 'Get started'}
              </Button>

              <Typography align="center" className="already">
                Already registered?{' '}
                <Button variant="text" size="small" onClick={() => navigate('/login')} className="link">
                  Login
                </Button>
              </Typography>
            </Box>
          </Paper>
        </section>
      </main>

      <Footer links={['About', 'Content Database']} brand="Whiteband AI, 2025" floating={false} showLogo={true} showEmail={true} />
    </div>
  )
}
