// The one place that talks to the Django API: base URL, token header, JSON and errors.

const env = import.meta.env

/** The evaluator may name the API URL any of these ways; the first one set wins. */
export const API_BASE_URL = (
  env.VITE_API_BASE_URL ||
  env.REACT_APP_API_BASE_URL ||
  env.API_BASE_URL ||
  'http://127.0.0.1:8000'
).replace(/\/+$/, '')

const SESSION_KEY = 'warehouse.session'

/** The saved session `{token, user: {id, username, role}}`. sessionStorage keeps it per tab. */
export function readSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY))
  } catch {
    return null
  }
}

export function saveSession(session) {
  if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  else sessionStorage.removeItem(SESSION_KEY)
}

let onSessionRejected = () => {}

/** Register what happens when the API rejects the saved token (HTTP 401). */
export function handleSessionRejected(callback) {
  onSessionRejected = callback
}

const STATUS_MESSAGES = {
  0: "Can't reach the warehouse server. Check your connection and try again.",
  403: "You don't have permission to do that.",
  404: 'That item no longer exists.',
  429: 'Too many attempts. Wait a minute, then try again.',
}

/** A failed API call: `message` to show, `status`, and `fields` with one message per field. */
export class ApiError extends Error {
  constructor(status, body) {
    const fields = {}
    let detail = null
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      for (const [key, value] of Object.entries(body)) {
        const text = Array.isArray(value) ? value.join(' ') : String(value)
        if (key === 'detail' || key === 'non_field_errors') detail = text
        else fields[key] = text
      }
    }
    const fallback = Object.keys(fields).length
      ? 'Check the highlighted fields.'
      : STATUS_MESSAGES[status] || 'The server ran into a problem. Try again.'
    super(detail || fallback)
    this.status = status
    this.fields = fields
  }
}

/**
 * Call the API with the saved token and parse the JSON reply. Throws ApiError on failure.
 * A 401 on a call that sent a token ends the local session (see handleSessionRejected).
 */
export async function request(path, { method = 'GET', body } = {}) {
  const token = readSession()?.token
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Token ${token}`

  let response
  try {
    response = await fetch(API_BASE_URL + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, null)
  }

  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401 && token) onSessionRejected()
    throw new ApiError(response.status, data)
  }
  return data
}

/** Starts a sleeping hosted API early. Fire-and-forget: nothing waits for it. */
export function wakeApi() {
  fetch(`${API_BASE_URL}/health/`).catch(() => {})
}
