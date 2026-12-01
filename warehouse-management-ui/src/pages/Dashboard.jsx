import { Link } from 'react-router'
import { usePolling } from '../usePolling.js'

const REFRESH_MS = 5000

export default function Dashboard() {
  const { data: stats, error, refresh } = usePolling('/api/dashboard/', REFRESH_MS)
  const { data: locations } = usePolling('/api/locations/', REFRESH_MS)
  const pallets = (locations ?? []).filter((location) => location.pallet).map((location) => location.pallet)

  return (
    <div>
      <h1 id="page-title" className="font-display text-3xl font-semibold">
        Dashboard
      </h1>
      <p className="mt-1 text-steel">Occupancy now, the last 7 days, and every pallet in stock. Refreshes every 5 seconds.</p>

      {!stats && error && (
        <div role="alert" className="mt-6 border-l-4 border-occupied bg-white px-4 py-3">
          <p className="font-semibold">Can't load the dashboard. {error.message}</p>
          <button type="button" onClick={refresh} className="font-display mt-3 min-h-11 rounded bg-ink px-5 font-semibold text-white">
            Try again
          </button>
        </div>
      )}
      {!stats && !error && <p className="mt-6 text-steel">Loading the dashboard…</p>}

      {stats && (
        <>
          <dl className="mt-6 grid grid-cols-3 gap-3 sm:max-w-xl">
            <Stat label="Occupied" value={stats.occupied} unit={`of ${stats.storage_locations}`} />
            <Stat label="Free" value={stats.free} />
            <Stat label="Occupancy" value={`${stats.occupancy_percent} %`} />
          </dl>
          <HistoryChart history={stats.history} capacity={stats.storage_locations} />
        </>
      )}

      {locations && <PalletTable pallets={pallets} />}
    </div>
  )
}

function Stat({ label, value, unit }) {
  return (
    <div className="rounded-lg border border-steel/25 bg-white px-4 py-3">
      <dt className="text-sm text-steel">{label}</dt>
      <dd className="font-display text-3xl font-semibold tabular-nums">
        {value} {unit && <span className="text-base text-steel">{unit}</span>}
      </dd>
    </div>
  )
}

const dayLabel = (date, today) =>
  date === today ? 'Today' : new Date(`${date}T00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })

/** Occupied (filled) and free capacity (empty track) per day, out of all storage locations. */
function HistoryChart({ history, capacity }) {
  const today = history.at(-1).date
  const values = history.map((day) => day.occupied)
  return (
    <section aria-labelledby="history-title" className="mt-8 rounded-lg border border-steel/25 bg-white p-5">
      <h2 id="history-title" className="font-display text-2xl font-semibold">
        Occupancy, last 7 days
      </h2>
      <ul aria-label="Legend" className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-4 rounded-sm bg-occupied" /> Occupied locations
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-4 rounded-sm border border-steel/40 bg-concrete" /> Free capacity
        </li>
      </ul>

      <ol
        role="img"
        aria-label={`Occupied storage locations per day, out of ${capacity}: ${values.join(', ')}. Details are in the table below.`}
        className="mt-5 grid h-56 grid-cols-7 gap-2 sm:gap-4"
      >
        {history.map((day) => (
          <li
            key={day.date}
            title={`${dayLabel(day.date, today)}: ${day.occupied} occupied, ${day.free} free`}
            className="flex min-w-0 flex-col items-center"
          >
            <span className="text-sm font-semibold tabular-nums">{day.occupied}</span>
            <span className="mt-1 flex w-full max-w-14 flex-1 flex-col gap-0.5">
              <span className="rounded-t-[4px] bg-concrete" style={{ flex: `${day.free} 1 0` }} />
              <span className="rounded-t-[4px] bg-occupied" style={{ flex: `${day.occupied} 1 0` }} />
            </span>
            <span className="mt-2 w-full truncate text-center text-xs text-steel sm:text-sm">{dayLabel(day.date, today)}</span>
          </li>
        ))}
      </ol>

      <p className="mt-5 max-w-prose text-sm text-steel">
        Each day shows how many of the {capacity} storage locations held a pallet at midnight (IST) at the end of that day; today shows the
        live count. Free capacity is {capacity} minus occupied. The values come from the pallet records themselves, so every load and unload
        changes them. The seed adds a week of sample history ending on the day it ran.
      </p>

      <details className="mt-4">
        <summary className="font-display min-h-11 cursor-pointer py-2 font-semibold">Show the numbers</summary>
        <table className="mt-2 w-full max-w-md text-left tabular-nums">
          <thead>
            <tr className="border-b border-steel/30 text-sm text-steel">
              <th scope="col" className="py-2 font-normal">Day</th>
              <th scope="col" className="py-2 font-normal">Occupied</th>
              <th scope="col" className="py-2 font-normal">Free</th>
            </tr>
          </thead>
          <tbody>
            {history.map((day) => (
              <tr key={day.date} className="border-b border-steel/15">
                <th scope="row" className="py-2 font-normal">
                  {day.date === today ? `Today (${day.date})` : day.date}
                </th>
                <td className="py-2">{day.occupied}</td>
                <td className="py-2">{day.free}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}

function PalletTable({ pallets }) {
  const sorted = [...pallets].sort((a, b) => a.location.localeCompare(b.location))
  return (
    <section aria-labelledby="pallets-title" className="mt-8">
      <h2 id="pallets-title" className="font-display text-2xl font-semibold">
        Pallets in stock ({sorted.length})
      </h2>
      {sorted.length === 0 ? (
        <p className="mt-2 text-steel">The warehouse is empty.</p>
      ) : (
        <div role="region" aria-labelledby="pallets-title" tabIndex={0} className="mt-3 overflow-x-auto rounded-lg border border-steel/25 bg-white">
          <table className="w-full min-w-[40rem] text-left">
            <thead>
              <tr className="border-b border-steel/30 text-sm text-steel">
                {['Location', 'Pallet', 'Barcode', 'Product', 'Quantity', 'Loaded'].map((heading) => (
                  <th key={heading} scope="col" className="px-4 py-3 font-normal">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((pallet) => (
                <tr key={pallet.id} className="border-b border-steel/15 last:border-0">
                  <th scope="row" className="px-4 py-3">
                    <Link to={`/locations/${pallet.location}`} className="font-display font-semibold underline underline-offset-2">
                      {pallet.location}
                    </Link>
                  </th>
                  <td className="px-4 py-3 font-semibold">{pallet.pallet_number}</td>
                  <td className="px-4 py-3 tabular-nums">{pallet.barcode}</td>
                  <td className="px-4 py-3">{pallet.product_name}</td>
                  <td className="px-4 py-3 tabular-nums">{pallet.quantity.toLocaleString()}</td>
                  <td className="px-4 py-3 text-sm">
                    {new Date(pallet.loaded_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                    {pallet.loaded_by && <span className="block text-steel">by {pallet.loaded_by}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
