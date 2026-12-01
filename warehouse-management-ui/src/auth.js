import { createContext, useContext } from 'react'

export const AuthContext = createContext(null)

/** `{user, notice, login, logout}` from AuthProvider. */
export function useAuth() {
  return useContext(AuthContext)
}

/** Set by a successful login so the app shell moves focus to the page it opens. */
export const focusAfterLogin = { pending: false }

const ALL_ROLES = ['ADMIN', 'AUDITOR', 'TECHNICIAN']

/** Top-level sections and the roles that may open them. The API enforces the same rules. */
export const SECTIONS = [
  { path: '/', label: 'Floor map', roles: ALL_ROLES },
  { path: '/shuttle', label: 'Shuttle', roles: ALL_ROLES },
  { path: '/dashboard', label: 'Dashboard', roles: ['ADMIN', 'AUDITOR'] },
  { path: '/users', label: 'Users', roles: ['ADMIN'] },
]

export const ROLE_LABELS = { ADMIN: 'Admin', AUDITOR: 'Auditor', TECHNICIAN: 'Technician' }

export function sectionsFor(user) {
  return SECTIONS.filter((section) => section.roles.includes(user.role))
}
