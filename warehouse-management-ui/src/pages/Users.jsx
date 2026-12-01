import { useCallback, useState } from 'react'
import { request } from '../api.js'
import { ROLE_LABELS } from '../auth.js'
import ConfirmDialog from '../ConfirmDialog.jsx'
import Notice from '../Notice.jsx'
import UserDialog from '../UserDialog.jsx'
import { usePolling } from '../usePolling.js'

export default function Users() {
  const { data: users, error, refresh } = usePolling('/api/users/', 15000)
  const [dialog, setDialog] = useState(null) // null = closed, {user: null} = add, {user} = edit
  const [deactivating, setDeactivating] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const dismissNotice = useCallback(() => setNotice(null), [])

  function handleSaved(saved, edited) {
    setDialog(null)
    setNotice({
      kind: 'success',
      text: edited ? `Saved changes to ${saved.username}. They need to log in again.` : `Added ${saved.username} as ${ROLE_LABELS[saved.role].toLowerCase()}.`,
    })
    refresh()
  }

  async function changeAccess(user, active) {
    setBusy(true)
    try {
      await request(`/api/users/${user.id}/`, { method: 'PATCH', body: { is_active: active } })
      setNotice({
        kind: 'success',
        text: active ? `Reactivated ${user.username}.` : `Deactivated ${user.username}. They were logged out and can't log in.`,
      })
    } catch (failure) {
      setNotice({ kind: 'error', text: failure.message })
    } finally {
      setBusy(false)
      setDeactivating(null)
      refresh()
    }
  }

  const buttonClass = 'font-display min-h-11 rounded border px-4 font-semibold'

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id="page-title" className="font-display text-3xl font-semibold">
            Users
          </h1>
          <p className="mt-1 max-w-prose text-steel">
            Add auditors and technicians, change roles, reset passwords and remove access. Admin and evaluator accounts are protected.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDialog({ user: null })}
          className="font-display min-h-12 rounded bg-ink px-6 text-lg font-semibold text-white"
        >
          Add user
        </button>
      </div>

      <Notice notice={notice} onDismiss={dismissNotice} />

      {!users && error && (
        <div role="alert" className="mt-6 border-l-4 border-occupied bg-white px-4 py-3">
          <p className="font-semibold">Can't load the users. {error.message}</p>
          <button type="button" onClick={refresh} className="font-display mt-3 min-h-11 rounded bg-ink px-5 font-semibold text-white">
            Try again
          </button>
        </div>
      )}
      {!users && !error && <p className="mt-6 text-steel">Loading users…</p>}

      {users && (
        <ul aria-label="Users" className="mt-6 divide-y divide-steel/20 rounded-lg border border-steel/25 bg-white">
          {users.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
              <div className="min-w-48 flex-1">
                <p className="font-display text-lg font-semibold">{user.username}</p>
                <p className="text-sm text-steel">{ROLE_LABELS[user.role]}</p>
              </div>
              <p className={`w-28 font-semibold ${user.is_active ? 'text-free' : 'text-occupied'}`}>{user.is_active ? 'Active' : 'Deactivated'}</p>
              {user.protected ? (
                <p className="w-full text-sm text-steel sm:w-56">Protected: can't be changed here</p>
              ) : (
                <div className="flex w-full gap-2 sm:w-56">
                  <button
                    type="button"
                    onClick={() => setDialog({ user })}
                    aria-label={`Edit ${user.username}`}
                    className={`${buttonClass} border-steel`}
                  >
                    Edit
                  </button>
                  {user.is_active ? (
                    <button
                      type="button"
                      onClick={() => setDeactivating(user)}
                      aria-label={`Deactivate ${user.username}`}
                      className={`${buttonClass} border-occupied text-occupied`}
                    >
                      Deactivate
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => changeAccess(user, true)}
                      disabled={busy}
                      aria-label={`Reactivate ${user.username}`}
                      className={`${buttonClass} border-free text-free`}
                    >
                      Reactivate
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {dialog && <UserDialog user={dialog.user} onClose={() => setDialog(null)} onSaved={handleSaved} />}
      {deactivating && (
        <ConfirmDialog
          title={`Deactivate ${deactivating.username}?`}
          confirmLabel="Deactivate"
          busyLabel="Deactivating…"
          busy={busy}
          onConfirm={() => changeAccess(deactivating, false)}
          onCancel={() => setDeactivating(null)}
        >
          <p>They are logged out at once and can't log in until an admin reactivates them. Their past loads and unloads stay in the history.</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
