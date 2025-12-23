import React, { useRef, useState } from 'react'
import { Button, Typography, Alert, Stack, TextField, InputAdornment, IconButton, Box } from '@mui/material'
import { useLocation, useNavigate } from 'react-router-dom'
import { resetPasswordWithOtp } from '../services/passwordReset.service'
import '../styles/VerifyOTPPassword.css'
import { Visibility, VisibilityOff } from '@mui/icons-material'
import { Footer } from '../components/Footer'

const DIGITS = 6

const VerifyOTPPassword: React.FC = () => {

  const goHome = () => navigate('/', { replace: true })
  const [showPwd, setShowPwd] = useState(false)
  const navigate = useNavigate()
  const location = useLocation() as any
  const email = location?.state?.email || ''

  const [otpDigits, setOtpDigits] = useState<string[]>(
    Array.from({ length: DIGITS }, () => '')
  )
  const inputsRef = useRef<Array<HTMLInputElement | null>>([])
  const [pwd, setPwd] = useState('')
  const [confirm, setConfirm] = useState('')

  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const otp = otpDigits.join('')

  const handleDigitChange = (i: number, v: string) => {
    const val = v.replace(/\D/g, '').slice(0, 1)
    const next = [...otpDigits]
    next[i] = val
    setOtpDigits(next)
    if (val && i < DIGITS - 1) inputsRef.current[i + 1]?.focus()
  }

  const handleKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[i] && i > 0) {
      inputsRef.current[i - 1]?.focus()
    }
    if (e.key === 'ArrowLeft' && i > 0) inputsRef.current[i - 1]?.focus()
    if (e.key === 'ArrowRight' && i < DIGITS - 1) inputsRef.current[i + 1]?.focus()
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, DIGITS)
    if (!text) return
    e.preventDefault()
    const next = text.split('')
    while (next.length < DIGITS) next.push('')
    setOtpDigits(next)
    inputsRef.current[Math.min(text.length, DIGITS) - 1]?.focus()
  }

  const onUpdate = async () => {
    setErr(null); setInfo(null)
    if (otp.length !== DIGITS) { setErr(`Enter the ${DIGITS}-digit verification code.`); return }
    if (pwd.length < 8) { setErr('Password must be at least 8 characters.'); return }
    if (pwd !== confirm) { setErr('Passwords do not match.'); return }
    try {
      setLoading(true)
      await resetPasswordWithOtp(email, otp, pwd)
      setInfo('Password updated. You can now log in.')
      setTimeout(() => navigate('/login'), 900)
    } catch (e: any) {
      setErr(e?.response?.data?.detail || e.message || 'Reset failed')
    } finally { setLoading(false) }
  }

  return (
    <div className="votp-page">
      <header className="lp-topbar">
        <div className="brand">
          <Box component="img" src="/images/myPara_logo.svg" alt="LEXY logo" sx={{ width: 140, height: 30, display: 'block' }} />
        </div>
        <div className="lp-actions">
          <button className="lp-btn lp-btn--ghost" onClick={() => navigate('/login')}>Login</button>
          <button className="lp-btn lp-btn--primary" onClick={() => navigate('/register')}>Get Started</button>
        </div>
      </header>
      <main className="votp-hero">
        <section className="votp-content">
          <div className="votp-card">
            <Typography variant="h5" className="votp-heading">Enter OTP</Typography>

            {err && <Alert severity="error" className="votp-mb-16">{err}</Alert>}
            {info && <Alert severity="success" className="votp-mb-16">{info}</Alert>}

            {/* OTP boxes */}
            <div className="votp-otp">
              {otpDigits.map((d, i) => (
                <input
                  key={i}
                  ref={el => (inputsRef.current[i] = el)}
                  className="votp-otp-box"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={1}
                  value={d}
                  onChange={(e) => handleDigitChange(i, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(i, e)}
                  onPaste={handlePaste}
                  aria-label={`OTP digit ${i + 1}`}
                />
              ))}
            </div>

            {/* Password fields */}
            <Stack spacing={1.2} sx={{ mt: 2.5 }}>
              <TextField
                type={showPwd ? 'text' : 'password'}
                placeholder="new password"
                value={pwd}
                onChange={(e) => setPwd(e.target.value)}
                className="votp-input"
                variant="outlined"
                InputLabelProps={{ shrink: false }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowPwd((s) => !s)} edge="end">
                        {showPwd ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />
              <TextField
                type={showPwd ? 'text' : 'password'}
                placeholder="confirm password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="votp-input"
                variant="outlined"
                InputLabelProps={{ shrink: false }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowPwd((s) => !s)} edge="end">
                        {showPwd ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />
            </Stack>

            <Button fullWidth onClick={onUpdate} className="votp-cta" disabled={loading}>
              {loading ? 'Updating…' : 'Confirm'}
            </Button>

            <div className="votp-orlogin">
              <Typography component="span">or&nbsp;</Typography>
              <Button variant="text" onClick={() => navigate('/login')} className="votp-textlink">Login</Button>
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

export default VerifyOTPPassword
