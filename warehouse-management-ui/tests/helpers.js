import { test as base, expect } from '@playwright/test'

export { expect }

/** The API the tests call directly for setup, clean-up and server-side permission checks. */
export const API = (process.env.API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')

const USERNAMES = { ADMIN: 'demo_admin', AUDITOR: 'demo_auditor', TECHNICIAN: 'demo_technician' }

/** Credentials come from the evaluator's EVAL_* variables; nothing is hard-coded. */
export function account(role) {
  const password = process.env[`EVAL_${role}_PASSWORD`]
  if (!password) throw new Error(`Set EVAL_${role}_PASSWORD before running the tests (see the README).`)
  return { username: process.env[`EVAL_${role}_USERNAME`] || USERNAMES[role], password }
}

/** Call the API directly. Returns `{status, body}`. */
export async function api(request, token, method, path, data) {
  const response = await request.fetch(`${API}${path}`, {
    method,
    headers: token ? { Authorization: `Token ${token}` } : {},
    data,
  })
  return { status: response.status(), body: await response.json().catch(() => null) }
}

/** Unique values, so repeated runs on the same database never collide. */
export const unique = (prefix) =>
  `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`.toUpperCase()

export const test = base.extend({
  // One API login per role for the whole run, shared by every test. Only the login tests use the
  // form, which keeps a full run well under the API's 20-per-minute login limit.
  sessions: [
    async ({ playwright }, provide) => {
      const request = await playwright.request.newContext()
      const cache = {}
      await provide(async (role) => {
        if (!cache[role]) {
          const { status, body } = await api(request, null, 'POST', '/api/auth/login/', account(role))
          if (status !== 200) throw new Error(`API login as ${role} failed with HTTP ${status}. Check EVAL_${role}_* and API_BASE_URL.`)
          cache[role] = body
        }
        return cache[role]
      })
      await request.dispose()
    },
    { scope: 'worker' },
  ],

  // Opens the app in a fresh browser context that is already logged in as `role`.
  openAs: async ({ browser, baseURL, sessions }, provide) => {
    const contexts = []
    await provide(async (role, path = '/') => {
      const session = await sessions(role)
      const context = await browser.newContext({ baseURL })
      contexts.push(context)
      await context.addInitScript((saved) => sessionStorage.setItem('warehouse.session', saved), JSON.stringify(session))
      const page = await context.newPage()
      await page.goto(path)
      return page
    })
    for (const context of contexts) await context.close()
  },

  // Direct API calls as `role`, for setup, clean-up and permission checks.
  apiAs: async ({ request, sessions }, provide) => {
    await provide(async (role, method, path, data) => api(request, (await sessions(role)).token, method, path, data))
  },
})

/** A free storage location, found through the API so the tests don't depend on the seed layout. */
export async function freeLocation(apiAs) {
  const { body } = await apiAs('TECHNICIAN', 'GET', '/api/locations/')
  const free = body.find((location) => location.kind === 'STORAGE' && !location.pallet)
  if (!free) throw new Error('No free storage location is left. Unload a pallet or reseed the database.')
  return free.code
}

/** An occupied location and its pallet, found through the API. */
export async function occupiedLocation(apiAs) {
  const { body } = await apiAs('TECHNICIAN', 'GET', '/api/locations/')
  const occupied = body.find((location) => location.pallet)
  if (!occupied) throw new Error('The warehouse is empty. Run `python manage.py seed_demo` on a fresh database.')
  return occupied
}

export async function logInWithForm(page, role, password = account(role).password) {
  await page.goto('/login')
  await page.getByLabel('Username').fill(account(role).username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
}

/** A cell of the floor map, e.g. cell(page, 'B2'). */
export const cell = (page, code) => page.getByRole('table').getByRole('button', { name: new RegExp(`^${code},`) })
