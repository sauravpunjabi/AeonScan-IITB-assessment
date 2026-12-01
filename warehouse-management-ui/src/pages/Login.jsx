import { useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '../auth.js'

const SLOW_AFTER_MS = 3000

export default function Login() {
  const { user, notice, login } = useAuth()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [slow, setSlow] = useState(false)
  const [error, setError] = useState(null)
  const passwordInput = useRef(null)

  const from = location.state?.from
  if (user) return <Navigate to={from ? from.pathname + from.search : '/'} replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    const slowTimer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    try {
      await login(username.trim(), password)
    } catch (failure) {
      setError(failure)
      setPassword('')
      passwordInput.current?.focus()
    } finally {
      clearTimeout(slowTimer)
      setSlow(false)
      setSubmitting(false)
    }
  }

  const fieldErrors = error?.fields ?? {}
  const wrongCredentials = error?.status === 400 && !fieldErrors.username && !fieldErrors.password
  const formError = wrongCredentials ? 'Wrong username or password. Check both and try again.' : error?.message
  const showFormError = error && !fieldErrors.username && !fieldErrors.password

  return (
    <main className="flex min-h-dvh justify-center px-4 py-12 sm:items-center">
      <div className="w-full max-w-sm">
        <FloorMark />
        <h1 className="font-display mt-6 text-4xl font-semibold">Warehouse floor</h1>
        <p className="mt-1 text-steel">Log in with your warehouse account.</p>

        {notice && (
          <p role="status" className="mt-6 border-l-4 border-safety bg-white px-4 py-3">
            {notice}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label htmlFor="username" className="block font-semibold">
              Username
            </label>
            <input
              id="username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={fieldErrors.username ? 'username-error' : undefined}
              className="mt-1 block min-h-11 w-full rounded border border-steel bg-white px-3 text-base"
            />
            {fieldErrors.username && (
              <p id="username-error" className="mt-1 text-sm text-occupied">
                {fieldErrors.username}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block font-semibold">
              Password
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="password"
                name="password"
                ref={passwordInput}
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={Boolean(error)}
                aria-describedby={fieldErrors.password ? 'password-error' : showFormError ? 'login-error' : undefined}
                className="block min-h-11 w-full rounded border border-steel bg-white px-3 text-base"
              />
              <button
                type="button"
                onClick={() => setShowPassword((shown) => !shown)}
                aria-pressed={showPassword}
                aria-controls="password"
                className="font-display min-h-11 min-w-16 rounded border border-steel bg-white px-3 font-semibold"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.password && (
              <p id="password-error" className="mt-1 text-sm text-occupied">
                {fieldErrors.password}
              </p>
            )}
            {showFormError && (
              <p id="login-error" role="alert" className="mt-3 font-semibold text-occupied">
                {formError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="font-display min-h-12 w-full rounded bg-ink text-lg font-semibold text-white disabled:opacity-60"
          >
            {submitting ? 'Logging in…' : 'Log in'}
          </button>
          <p aria-live="polite" className="min-h-5 text-sm text-steel">
            {slow ? 'Waking up the server. On the free host this can take up to a minute.' : ''}
          </p>
        </form>
      </div>
    </main>
  )
}

// A small 5×5 floor plan: A1 is the striped transfer point. Decorative only.
const OCCUPIED_CELLS = new Set([3, 7, 11, 12, 18, 21])

function FloorMark() {
  return (
    <div aria-hidden="true" className="grid w-20 grid-cols-5 gap-0.5">
      {Array.from({ length: 25 }, (_, cell) => (
        <span
          key={cell}
          className={`aspect-square rounded-[2px] ${cell === 0 ? 'hazard' : OCCUPIED_CELLS.has(cell) ? 'bg-occupied' : 'bg-free'}`}
        />
      ))}
    </div>
  )
}
