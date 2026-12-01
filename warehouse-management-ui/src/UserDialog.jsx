import { useRef, useState } from 'react'
import { request } from './api.js'
import { useModal } from './useModal.js'

const FIELD_ORDER = ['username', 'role', 'password']

/** Add a user (no `user`), or change an existing user's role or password. Mount it to open. */
export default function UserDialog({ user, onClose, onSaved }) {
  const editing = Boolean(user)
  const dialog = useRef(null)
  const form = useRef(null)
  const [username, setUsername] = useState('')
  const [role, setRole] = useState(user?.role ?? 'TECHNICIAN')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  useModal(dialog)

  async function handleSubmit(event) {
    event.preventDefault()
    if (editing && role === user.role && !password) return onClose() // nothing changed
    setError(null)
    setSaving(true)
    try {
      const saved = editing
        ? await request(`/api/users/${user.id}/`, { method: 'PATCH', body: { role, ...(password ? { password } : {}) } })
        : await request('/api/users/', { method: 'POST', body: { username: username.trim(), password, role } })
      onSaved(saved, editing)
    } catch (failure) {
      setError(failure)
      const firstInvalid = FIELD_ORDER.find((name) => failure.fields[name])
      if (firstInvalid) form.current.elements[firstInvalid].focus()
    } finally {
      setSaving(false)
    }
  }

  const fieldError = (name) => error?.fields[name]
  const inputClass = 'mt-1 block min-h-11 w-full rounded border border-steel bg-white px-3 text-base'
  const errorText = (name) =>
    fieldError(name) && (
      <p id={`user-${name}-error`} className="mt-1 text-sm text-occupied">
        {fieldError(name)}
      </p>
    )

  return (
    <dialog
      ref={dialog}
      aria-labelledby="user-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) onClose()
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100%-2rem))] overflow-y-auto rounded-lg bg-white p-6 text-ink backdrop:bg-ink/60"
    >
      <h2 id="user-dialog-title" className="font-display text-2xl font-semibold">
        {editing ? `Edit ${user.username}` : 'Add user'}
      </h2>

      <form ref={form} onSubmit={handleSubmit} className="mt-5 space-y-4">
        {error && (
          <p role="alert" className="border-l-4 border-occupied bg-concrete px-3 py-2 font-semibold text-occupied">
            {error.message}
          </p>
        )}

        {!editing && (
          <div>
            <label htmlFor="user-username" className="block font-semibold">
              Username
            </label>
            <input
              id="user-username"
              name="username"
              required
              maxLength={150}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              aria-invalid={Boolean(fieldError('username'))}
              aria-describedby={fieldError('username') ? 'user-username-error' : undefined}
              className={inputClass}
            />
            {errorText('username')}
          </div>
        )}

        <div>
          <label htmlFor="user-role" className="block font-semibold">
            Role
          </label>
          <select
            id="user-role"
            name="role"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            aria-invalid={Boolean(fieldError('role'))}
            aria-describedby={fieldError('role') ? 'user-role-error' : undefined}
            className={inputClass}
          >
            <option value="TECHNICIAN">Technician: loads and unloads pallets</option>
            <option value="AUDITOR">Auditor: read-only, sees the dashboard</option>
          </select>
          {errorText('role')}
        </div>

        <div>
          <label htmlFor="user-password" className="block font-semibold">
            {editing ? 'New password' : 'Password'}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="user-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              required={!editing}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldError('password'))}
              aria-describedby={`user-password-hint${fieldError('password') ? ' user-password-error' : ''}`}
              className="block min-h-11 w-full rounded border border-steel bg-white px-3 text-base"
            />
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-pressed={showPassword}
              aria-controls="user-password"
              className="font-display min-h-11 min-w-16 rounded border border-steel bg-white px-3 font-semibold"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          <p id="user-password-hint" className="mt-1 text-sm text-steel">
            At least 12 characters, not a common or all-number password.{editing && ' Leave empty to keep the current one.'}
          </p>
          {errorText('password')}
        </div>

        {editing && <p className="text-sm text-steel">Saving logs {user.username} out, so their next login uses the new settings.</p>}

        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={saving} className="font-display min-h-11 rounded border border-steel px-5 font-semibold">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="font-display min-h-11 rounded bg-ink px-5 font-semibold text-white disabled:opacity-60">
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add user'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
