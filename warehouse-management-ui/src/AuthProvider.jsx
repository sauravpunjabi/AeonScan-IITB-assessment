import { useCallback, useEffect, useMemo, useState } from 'react'
import { handleSessionRejected, readSession, request, saveSession } from './api.js'
import { AuthContext, focusAfterLogin } from './auth.js'

export default function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession)
  const [notice, setNotice] = useState(null) // shown on the login page

  const endSession = useCallback((message = null) => {
    saveSession(null)
    setSession(null)
    setNotice(message)
  }, [])

  useEffect(() => {
    handleSessionRejected(() => endSession('Your session has ended. Log in again.'))
  }, [endSession])

  const login = useCallback(async (username, password) => {
    const data = await request('/api/auth/login/', { method: 'POST', body: { username, password } })
    saveSession(data)
    focusAfterLogin.pending = true
    setSession(data)
    setNotice(null)
  }, [])

  const logout = useCallback(async () => {
    // Revoke the token on the server; leave locally even if the server can't be reached.
    await request('/api/auth/logout/', { method: 'POST' }).catch(() => {})
    endSession()
  }, [endSession])

  const value = useMemo(
    () => ({ user: session?.user ?? null, notice, login, logout }),
    [session, notice, login, logout],
  )
  return <AuthContext value={value}>{children}</AuthContext>
}
