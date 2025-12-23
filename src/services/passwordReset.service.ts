import api from '../config/api'

export async function requestPasswordOtp(email: string, channel: 'email'|'sms'='email', phone?: string) {
  const { data } = await api.post('/api/v1/auth/forgot-password/request-otp', { email, channel, phone })
  return data as { ok: boolean }
}

export async function resetPasswordWithOtp(email: string, otp: string, newPassword: string) {
  const { data } = await api.post('/api/v1/auth/forgot-password/reset', { email, otp, new_password: newPassword })
  return data as { ok: boolean }
}
