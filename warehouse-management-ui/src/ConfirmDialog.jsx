import { useRef } from 'react'
import { useModal } from './useModal.js'

/** Modal confirmation for a destructive action. Mount it to open; Escape or Cancel calls onCancel. */
export default function ConfirmDialog({ title, children, confirmLabel, busyLabel, busy, onConfirm, onCancel }) {
  const dialog = useRef(null)
  useModal(dialog)

  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onCancel()
      }}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-lg bg-white p-6 text-ink backdrop:bg-ink/60"
    >
      <h2 id="confirm-title" className="font-display text-2xl font-semibold">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" autoFocus onClick={onCancel} disabled={busy} className="font-display min-h-11 rounded border border-steel px-5 font-semibold">
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="font-display min-h-11 rounded bg-occupied px-5 font-semibold text-white disabled:opacity-60"
        >
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
