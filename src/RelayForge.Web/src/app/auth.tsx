import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { api, onUnauthorized, setAccessToken } from '../lib/api'
import { normalizeAdmin } from '../lib/adapters'
import type { Admin } from '../lib/types'
import { AuthContext, useAuth } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(null)
  const navigate = useNavigate()

  const logout = useCallback(() => {
    setAccessToken(null)
    setAdmin(null)
    navigate('/login', { replace: true })
  }, [navigate])

  useEffect(() => onUnauthorized(logout), [logout])

  const login = useCallback(async (username: string, password: string) => {
    const result = await api.post<unknown>('/auth/login', { username, password }, { skipAuth: true })
    const wrapper = result && typeof result === 'object' ? (result as Record<string, unknown>) : {}
    const data = wrapper.data && typeof wrapper.data === 'object' ? (wrapper.data as Record<string, unknown>) : {}
    const payload = { ...wrapper, ...data }
    const token = [payload.accessToken, payload.token, payload.jwt, payload.access_token].find((value): value is string => typeof value === 'string' && value.length > 0)
    if (!token) throw new Error('登录响应中缺少访问令牌')
    setAccessToken(token)
    try {
      const me = await api.get<unknown>('/auth/me')
      setAdmin(normalizeAdmin(me))
    } catch (error) {
      setAccessToken(null)
      throw error
    }
  }, [])

  const value = useMemo(() => ({ admin, isAuthenticated: Boolean(admin), login, logout }), [admin, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()
  const location = useLocation()
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return children
}
