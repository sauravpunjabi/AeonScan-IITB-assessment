import { usePolling } from '../usePolling.js'

const STATUS_TEXT = {
  IDLE: 'Idle, ready for the next move',
  BUSY: 'Busy moving a pallet',
  CHARGING: 'Charging',
  OFFLINE: 'Offline',
}

export default function Shuttle() {
  const { data: shuttles, error, refresh } = usePolling('/api/shuttles/', 10000)

  return (
    <div>
      <h1 id="page-title" className="font-display text-3xl font-semibold">
        Shuttle
      </h1>
      <p className="mt-1 text-steel">The shuttle moves pallets between A1 and the storage locations. Status and battery come from the database.</p>

      {!shuttles && error && (
        <div role="alert" className="mt-6 border-l-4 border-occupied bg-white px-4 py-3">
          <p className="font-semibold">Can't load the shuttle status. {error.message}</p>
          <button type="button" onClick={refresh} className="font-display mt-3 min-h-11 rounded bg-ink px-5 font-semibold text-white">
            Try again
          </button>
        </div>
      )}
      {!shuttles && !error && <p className="mt-6 text-steel">Loading the shuttle status…</p>}
      {shuttles?.length === 0 && <p className="mt-6">No shuttle is registered yet. Run the seed command to add one.</p>}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shuttles?.map((shuttle) => (
          <section key={shuttle.code} aria-labelledby={`shuttle-${shuttle.code}`} className="rounded-lg border border-steel/25 bg-white p-5">
            <h2 id={`shuttle-${shuttle.code}`} className="font-display text-3xl font-semibold">
              {shuttle.code}
            </h2>
            <dl className="mt-4 space-y-4">
              <div>
                <dt className="text-sm text-steel">Status</dt>
                <dd className="font-display text-xl font-semibold">{STATUS_TEXT[shuttle.status] ?? shuttle.status}</dd>
              </div>
              <div>
                <dt className="text-sm text-steel">Battery</dt>
                <dd>
                  <span className="font-display text-xl font-semibold tabular-nums">{shuttle.battery_percent} %</span>
                  {shuttle.battery_percent < 20 && <span className="ml-2 font-semibold text-occupied">Low battery</span>}
                  <span aria-hidden="true" className="mt-2 block h-3 overflow-hidden rounded-full bg-concrete">
                    <span className="block h-full rounded-full bg-ink" style={{ width: `${shuttle.battery_percent}%` }} />
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-sm text-steel">Last updated</dt>
                <dd>{new Date(shuttle.updated_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
              </div>
            </dl>
          </section>
        ))}
      </div>
    </div>
  )
}
