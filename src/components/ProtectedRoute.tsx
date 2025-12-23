import React, { useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { guestAuthService } from '../services/guestAuth.service'

interface ProtectedRouteProps {
  children: ReactNode
  requiredPlan?: string
  allowGuest?: boolean
  requireSession?: boolean
}

export const ProtectedRoute = ({
  children,
  requiredPlan,
  allowGuest = true,
  requireSession = false,
}: ProtectedRouteProps) => {
  const { isAuthenticated, isLoading, user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  // --- helpers (not hooks) ---
  const getUrl = () => new URL(window.location.href)
  const sanitizeRedirect = (raw: string) => {
    try {
      if (raw.includes('://')) return '/'
      return raw.startsWith('/') ? raw : `/${raw.replace(/^\/+/, '')}`
    } catch { return '/' }
  }
  const getStoredSessionId = () =>
    sessionStorage.getItem('session_id') ||
    localStorage.getItem('session_id') ||
    getUrl().searchParams.get('session_id')

  // --- state/hooks (all BEFORE any early return) ---
  const [guestLoading, setGuestLoading] = useState(true)
  const [guestOK, setGuestOK] = useState(false)

  const hasAutostartHandoff = useMemo(() => {
    const url = getUrl()
    const autostart = url.searchParams.get('autostart') === '1'
    const hasQ = !!(url.searchParams.get('q') || sessionStorage.getItem('landing_q'))
    return autostart && hasQ
  }, [location.search])

  // validate guest (light server check)
  useEffect(() => {
    let mounted = true
    ;(async () => {
      if (!allowGuest) { setGuestOK(false); setGuestLoading(false); return }
      const g = guestAuthService.getGuestUser()
      if (!g?.is_guest || !g?.session_id) { setGuestOK(false); setGuestLoading(false); return }
      try {
        const status = await guestAuthService.getGuestStatus(g.email)
        if (mounted && status?.exists) setGuestOK(true)
        else if (mounted) { guestAuthService.clearGuestUser(); setGuestOK(false) }
      } catch {
        if (mounted) setGuestOK(false)
      } finally {
        if (mounted) setGuestLoading(false)
      }
    })()
    return () => { mounted = false }
  }, [location.key, allowGuest])

  const isAuthed = isAuthenticated || (allowGuest && !isAuthenticated && guestOK)

  // cleanup orphaned session bits if not authed (hook must always be declared)
  useEffect(() => {
    if (isAuthed) return
    try {
      const url = getUrl()
      if (url.searchParams.has('session_id')) {
        url.searchParams.delete('session_id')
        window.history.replaceState({}, '', url.toString())
      }
      sessionStorage.removeItem('user_id')
      sessionStorage.removeItem('user')
    } catch (err) {
      console.warn('Session cleanup failed:', err)
    }
  }, [isAuthed, location.key])

  // --- early returns (safe now) ---
  if (isLoading || guestLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
      </div>
    )
  }

  if (!isAuthed) {
    return <Navigate to={`/`} replace />
  }

  if (requiredPlan && isAuthenticated) {
    if (user?.subscription.plan !== requiredPlan) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4">
          <div className="text-center">
            <h2 className="text-xl font-semibold mb-4">Upgrade Required</h2>
            <p className="text-gray-600 mb-6">
              This feature requires a {requiredPlan} subscription.
            </p>
            <button
              onClick={() => navigate('/upgrade')}
              className="bg-blue-600 text-white px-6 py-2 rounded-md hover:bg-blue-700"
            >
              Upgrade Now
            </button>
          </div>
        </div>
      )
    }
  }

  if (requireSession) {
    const hasSession = !!getStoredSessionId()
    if (!hasSession && !hasAutostartHandoff) {
      return <Navigate to="/" replace />
    }
  }

  return <>{children}</>
}
