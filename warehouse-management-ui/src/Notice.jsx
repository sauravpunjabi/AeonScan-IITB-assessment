import { useEffect } from 'react'

/** The result of the last action. Success hides itself after a few seconds; errors stay until dismissed. */
export default function Notice({ notice, onDismiss }) {
  useEffect(() => {
    if (notice?.kind !== 'success') return
    const timer = setTimeout(onDismiss, 6000)
    return () => clearTimeout(timer)
  }, [notice, onDismiss])

  const error = notice?.kind === 'error'
  return (
    <div aria-live="polite">
      {notice && (
        <div
          role={error ? 'alert' : undefined}
          className={`mt-4 flex items-center gap-3 border-l-4 bg-white py-2 pr-2 pl-4 ${error ? 'border-occupied' : 'border-free'}`}
        >
          <p className={`flex-1 ${error ? 'font-semibold text-occupied' : ''}`}>{notice.text}</p>
          <button type="button" onClick={onDismiss} className="font-display min-h-11 rounded px-3 font-semibold text-steel hover:text-ink">
            Dismiss
          </button>
        </div>
      )}
    </div>
  )
}
