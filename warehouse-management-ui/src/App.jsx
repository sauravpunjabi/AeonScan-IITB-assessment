import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router'
import AuthProvider from './AuthProvider.jsx'
import { ROLE_LABELS, SECTIONS, sectionsFor, useAuth } from './auth.js'
import Layout from './Layout.jsx'
import Login from './pages/Login.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<RequireLogin />}>
            <Route path="/" element={<Placeholder title="Floor map" />} />
            <Route path="/locations/:code" element={<LocationPlaceholder />} />
            <Route path="/shuttle" element={<Placeholder title="Shuttle" />} />
            <Route path="/dashboard" element={<RequireRole path="/dashboard"><Placeholder title="Dashboard" /></RequireRole>} />
            <Route path="/users" element={<RequireRole path="/users"><Placeholder title="Users" /></RequireRole>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

/** Sends visitors without a session to /login and remembers where they were going. */
function RequireLogin() {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return (
    <Layout>
      <Outlet />
    </Layout>
  )
}

/** Shows a no-access page when the user's role can't open this section. The API enforces the same rule. */
function RequireRole({ path, children }) {
  const { user } = useAuth()
  const section = SECTIONS.find((candidate) => candidate.path === path)
  if (section.roles.includes(user.role)) return children
  const allowed = sectionsFor(user).map((candidate) => candidate.label)
  return (
    <section aria-labelledby="page-title" className="max-w-prose">
      <h1 id="page-title" className="font-display text-3xl font-semibold">
        No access to {section.label}
      </h1>
      <p className="mt-3">
        {ROLE_LABELS[user.role]} accounts can open {allowed.join(' and ')}. Ask an admin if you need a different role.
      </p>
      <Link to="/" className="font-display mt-6 inline-flex min-h-11 items-center rounded bg-ink px-5 font-semibold text-white">
        Go to the floor map
      </Link>
    </section>
  )
}

// Placeholders for pages built in later phases.
function Placeholder({ title }) {
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className="font-display text-3xl font-semibold">
        {title}
      </h1>
      <p className="mt-2 text-steel">This page is being built.</p>
    </section>
  )
}

function LocationPlaceholder() {
  const { code } = useParams()
  return <Placeholder title={`Location ${code.toUpperCase()}`} />
}

function NotFound() {
  return (
    <section aria-labelledby="page-title" className="max-w-prose">
      <h1 id="page-title" className="font-display text-3xl font-semibold">
        Page not found
      </h1>
      <p className="mt-3">Check the address, or go back to the floor map.</p>
      <Link to="/" className="font-display mt-6 inline-flex min-h-11 items-center rounded bg-ink px-5 font-semibold text-white">
        Go to the floor map
      </Link>
    </section>
  )
}
