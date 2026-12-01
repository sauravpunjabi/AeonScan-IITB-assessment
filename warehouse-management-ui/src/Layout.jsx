import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { request } from './api.js'
import { ROLE_LABELS, focusAfterLogin, sectionsFor, useAuth } from './auth.js'

const desktopLinkClass = (active) =>
  `font-display flex min-h-14 items-center border-b-4 px-3 text-lg font-semibold ${
    active ? 'border-safety text-white' : 'border-transparent text-white/80 hover:text-white'
  }`

const mobileLinkClass = (active) =>
  `font-display flex min-h-12 items-center border-l-4 px-4 text-lg font-semibold ${
    active ? 'border-safety bg-white/10 text-white' : 'border-transparent text-white/85 hover:bg-white/5'
  }`

const logoutClass =
  'font-display min-h-11 rounded border border-white/60 px-4 font-semibold hover:bg-white hover:text-ink'

export default function Layout({ children }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef(null)
  const main = useRef(null)
  const previousPath = useRef(pathname)
  const sections = sectionsFor(user)
  // Location pages belong to the floor map.
  const isActive = (path, active) => active || (path === '/' && pathname.startsWith('/locations/'))

  // Confirm the saved session when the app opens and whenever the tab becomes visible again.
  // A revoked token answers 401, and the API client then ends the session.
  useEffect(() => {
    const confirmSession = () => {
      if (document.visibilityState === 'visible') request('/api/shuttles/').catch(() => {})
    }
    confirmSession()
    document.addEventListener('visibilitychange', confirmSession)
    return () => document.removeEventListener('visibilitychange', confirmSession)
  }, [])

  // After logging in or navigating, move focus to the new page so keyboard and
  // screen-reader users start there. A fresh page load keeps the browser's default.
  useEffect(() => {
    const changedPage = previousPath.current !== pathname
    previousPath.current = pathname
    if (!changedPage && !focusAfterLogin.pending) return
    focusAfterLogin.pending = false
    main.current?.focus({ preventScroll: true })
  }, [pathname])

  useEffect(() => {
    if (!menuOpen) return
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      menuButton.current?.focus()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  const account = (
    <span className="flex items-center gap-2">
      <span className="font-semibold">{user.username}</span>
      <span className="rounded bg-white/15 px-2 py-0.5 text-sm">{ROLE_LABELS[user.role]}</span>
    </span>
  )

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded focus:bg-safety focus:px-4 focus:py-3 focus:font-semibold focus:text-ink"
      >
        Skip to content
      </a>

      <header className="on-ink bg-ink text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 md:px-6">
          <NavLink to="/" className="font-display flex min-h-14 items-center text-xl font-semibold">
            Warehouse floor
          </NavLink>

          <nav aria-label="Main" className="hidden md:block">
            <ul className="flex">
              {sections.map(({ path, label }) => (
                <li key={path}>
                  <NavLink to={path} end className={({ isActive: active }) => desktopLinkClass(isActive(path, active))}>
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="ml-auto hidden items-center gap-4 md:flex">
            {account}
            <span aria-hidden="true" className="h-6 w-px bg-white/30" />
            <button type="button" onClick={handleLogout} className={logoutClass}>
              Log out
            </button>
          </div>

          <button
            type="button"
            ref={menuButton}
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            className="font-display ml-auto min-h-11 min-w-11 rounded border border-white/60 px-4 font-semibold md:hidden"
          >
            {menuOpen ? 'Close' : 'Menu'}
          </button>
        </div>

        {menuOpen && (
          <div id="mobile-menu" className="border-t border-white/15 pb-3 md:hidden">
            <nav aria-label="Main">
              <ul>
                {sections.map(({ path, label }) => (
                  <li key={path}>
                    <NavLink
                      to={path}
                      end
                      onClick={() => setMenuOpen(false)}
                      className={({ isActive: active }) => mobileLinkClass(isActive(path, active))}
                    >
                      {label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mx-4 mt-3 flex items-center justify-between gap-4 border-t border-white/15 pt-3">
              {account}
              <button type="button" onClick={handleLogout} className={logoutClass}>
                Log out
              </button>
            </div>
          </div>
        )}
      </header>

      <main id="main" ref={main} tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none md:px-6 md:py-8">
        {children}
      </main>
    </div>
  )
}
