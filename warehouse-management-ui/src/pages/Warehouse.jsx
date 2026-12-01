import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { request } from '../api.js'
import { useAuth } from '../auth.js'
import ConfirmDialog from '../ConfirmDialog.jsx'
import LoadDialog from '../LoadDialog.jsx'
import Notice from '../Notice.jsx'
import { usePolling } from '../usePolling.js'

const COLUMNS = ['A', 'B', 'C', 'D', 'E']
const ROWS = [1, 2, 3, 4, 5]
const REFRESH_MS = 3000 // other sessions' changes show up within 3 s (the brief asks for 5)

export default function Warehouse() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { code } = useParams()
  const selectedCode = code?.toUpperCase() ?? null
  const { data: locations, error: refreshError, updatedAt, refresh } = usePolling('/api/locations/', REFRESH_MS)
  const [notice, setNotice] = useState(null)
  const [loadDestination, setLoadDestination] = useState(null) // null = closed, '' = no preset
  const [unloadTarget, setUnloadTarget] = useState(null) // {code, pallet} as shown when Unload was pressed
  const [unloading, setUnloading] = useState(false)
  const details = useRef(null)
  const canOperate = user.role === 'ADMIN' || user.role === 'TECHNICIAN'
  const dismissNotice = useCallback(() => setNotice(null), [])

  const byCode = useMemo(() => Object.fromEntries((locations ?? []).map((location) => [location.code, location])), [locations])
  const storage = (locations ?? []).filter((location) => location.kind === 'STORAGE')
  const freeCodes = storage.filter((location) => !location.pallet).map((location) => location.code)
  const selected = selectedCode ? byCode[selectedCode] : null

  // On narrow screens the details sit below the grid: bring them into view when a location is chosen.
  useEffect(() => {
    if (selectedCode && window.matchMedia('(max-width: 1023px)').matches) {
      details.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedCode])

  function handleLoaded(pallet) {
    setLoadDestination(null)
    setNotice({ kind: 'success', text: `Pallet ${pallet.pallet_number} loaded into ${pallet.location}.` })
    refresh()
    navigate(`/locations/${pallet.location}`)
  }

  async function confirmUnload() {
    const { code: from, pallet } = unloadTarget
    setUnloading(true)
    try {
      // Unload by pallet id: if this location changed since it was shown, the API answers 409.
      await request(`/api/pallets/${pallet.id}/unload/`, { method: 'POST' })
      setNotice({ kind: 'success', text: `Pallet ${pallet.pallet_number} unloaded from ${from}.` })
    } catch (failure) {
      setNotice({ kind: 'error', text: failure.message })
    } finally {
      setUnloading(false)
      setUnloadTarget(null)
      refresh()
    }
  }

  const presetDestination = selected?.kind === 'STORAGE' && !selected.pallet ? selected.code : ''

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id="page-title" className="font-display text-3xl font-semibold">
            Floor map
          </h1>
          <p className="mt-1 text-steel">Select a location to see its pallet. The map refreshes every 3 seconds.</p>
        </div>
        {canOperate && (
          <button
            type="button"
            onClick={() => setLoadDestination(presetDestination)}
            disabled={!locations || freeCodes.length === 0}
            className="font-display min-h-12 rounded bg-ink px-6 text-lg font-semibold text-white disabled:opacity-50"
          >
            Load pallet
          </button>
        )}
      </div>

      <Notice notice={notice} onDismiss={dismissNotice} />

      {refreshError && locations && (
        <p role="status" className="mt-4 border-l-4 border-safety bg-white px-4 py-2">
          Live updates paused: {refreshError.message} Retrying every few seconds.
        </p>
      )}

      {!locations ? (
        <FloorPlaceholder error={refreshError} onRetry={refresh} />
      ) : (
        // The grid is capped at 34rem so the whole floor fits on a laptop screen without scrolling.
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,34rem)_minmax(18rem,1fr)]">
          <section aria-label="Warehouse floor" className="max-w-[34rem]">
            <Summary storage={storage} updatedAt={updatedAt} />
            <FloorGrid byCode={byCode} selectedCode={selectedCode} onSelect={(next) => navigate(`/locations/${next}`)} />
            <Legend />
          </section>
          <section ref={details} aria-labelledby="details-title" className="rounded-lg border border-steel/25 bg-white p-5">
            <LocationDetails
              code={selectedCode}
              location={selected}
              canOperate={canOperate}
              onLoad={setLoadDestination}
              onUnload={(location) => setUnloadTarget({ code: location.code, pallet: location.pallet })}
            />
          </section>
        </div>
      )}

      {loadDestination !== null && (
        <LoadDialog destination={loadDestination} freeCodes={freeCodes} onClose={() => setLoadDestination(null)} onLoaded={handleLoaded} />
      )}
      {unloadTarget && (
        <ConfirmDialog
          title={`Unload pallet ${unloadTarget.pallet.pallet_number}?`}
          confirmLabel="Unload pallet"
          busyLabel="Unloading…"
          busy={unloading}
          onConfirm={confirmUnload}
          onCancel={() => setUnloadTarget(null)}
        >
          <p>
            The shuttle takes it from {unloadTarget.code} to the transfer point A1, and it leaves warehouse stock. {unloadTarget.code}{' '}
            becomes free.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}

function Summary({ storage, updatedAt }) {
  const occupied = storage.filter((location) => location.pallet).length
  return (
    <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-2">
      <div>
        <dt className="text-sm text-steel">Occupied</dt>
        <dd className="font-display text-2xl font-semibold tabular-nums">
          {occupied} <span className="text-base text-steel">of {storage.length}</span>
        </dd>
      </div>
      <div>
        <dt className="text-sm text-steel">Free</dt>
        <dd className="font-display text-2xl font-semibold tabular-nums">{storage.length - occupied}</dd>
      </div>
      <div>
        <dt className="text-sm text-steel">Updated</dt>
        <dd className="font-display text-2xl font-semibold tabular-nums">{updatedAt?.toLocaleTimeString()}</dd>
      </div>
    </dl>
  )
}

function FloorGrid({ byCode, selectedCode, onSelect }) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-1.5 sm:border-spacing-2">
      <caption className="sr-only">Warehouse floor: columns A to E, rows 1 to 5</caption>
      <thead>
        <tr>
          <td className="w-5 sm:w-7" />
          {COLUMNS.map((column) => (
            <th key={column} scope="col" className="font-display font-semibold text-steel">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ROWS.map((row) => (
          <tr key={row}>
            <th scope="row" className="font-display font-semibold text-steel">
              {row}
            </th>
            {COLUMNS.map((column) => {
              const location = byCode[`${column}${row}`]
              return (
                <td key={column} className="p-0">
                  {location && <Cell location={location} selected={location.code === selectedCode} onSelect={onSelect} />}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Cell({ location, selected, onSelect }) {
  const { code, kind, pallet } = location
  const transfer = kind === 'TRANSFER'
  const status = transfer ? 'Transfer' : pallet ? 'Occupied' : 'Free'
  const label = transfer
    ? `${code}, transfer point`
    : pallet
      ? `${code}, occupied by pallet ${pallet.pallet_number}`
      : `${code}, free`
  const colours = transfer ? 'hazard' : pallet ? 'bg-occupied text-white' : 'bg-free text-white'
  const chip = transfer ? 'rounded bg-ink px-1.5 py-0.5 text-white' : ''
  return (
    <button
      type="button"
      onClick={() => onSelect(code)}
      aria-label={label}
      aria-current={selected ? 'true' : undefined}
      className={`flex aspect-square w-full flex-col items-start justify-between rounded-md p-1.5 text-left sm:p-2.5 ${colours} ${
        selected ? 'ring-4 ring-ink ring-offset-2 ring-offset-concrete' : ''
      }`}
    >
      <span className={`font-display text-lg leading-none font-semibold sm:text-3xl ${chip}`}>{code}</span>
      <span className="w-full">
        <span className={`font-display block text-xs leading-tight font-semibold sm:text-base ${chip}`}>{status}</span>
        {pallet && <span className="hidden truncate text-sm sm:block">{pallet.pallet_number}</span>}
      </span>
    </button>
  )
}

function Legend() {
  const items = [
    ['bg-free', 'Free storage location'],
    ['bg-occupied', 'Occupied storage location'],
    ['hazard', 'A1 transfer point: pallets pass through, never stored'],
  ]
  return (
    <ul aria-label="Legend" className="mt-4 flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:gap-x-6">
      {items.map(([swatch, text]) => (
        <li key={text} className="flex items-center gap-2">
          <span aria-hidden="true" className={`size-4 shrink-0 rounded-sm ${swatch}`} />
          {text}
        </li>
      ))}
    </ul>
  )
}

function LocationDetails({ code, location, canOperate, onLoad, onUnload }) {
  const heading = (text) => (
    <h2 id="details-title" className="font-display text-2xl font-semibold">
      {text}
    </h2>
  )
  const actionClass = 'font-display mt-5 min-h-11 w-full rounded px-5 font-semibold sm:w-auto'

  if (!code) {
    return (
      <>
        {heading('Location details')}
        <p className="mt-2 text-steel">Select a location on the floor to see its status and pallet.</p>
      </>
    )
  }
  if (!location) {
    return (
      <>
        {heading(code)}
        <p className="mt-2">There's no location {code} on this floor. Columns run from A to E and rows from 1 to 5.</p>
      </>
    )
  }
  if (location.kind === 'TRANSFER') {
    return (
      <>
        {heading('A1, transfer point')}
        <p className="mt-2">
          Pallets are built here when they are loaded and pass through here when they are unloaded. A1 never holds stock, so there is
          nothing to clear.
        </p>
      </>
    )
  }
  if (!location.pallet) {
    return (
      <>
        {heading(code)}
        <p className="mt-2">Free storage location.</p>
        {canOperate && (
          <button type="button" onClick={() => onLoad(code)} className={`${actionClass} bg-ink text-white`}>
            Load pallet into {code}
          </button>
        )}
      </>
    )
  }

  const { pallet } = location
  const rows = [
    ['Pallet number', pallet.pallet_number],
    ['Barcode', pallet.barcode],
    ['Product', pallet.product_name],
    ['Quantity', pallet.quantity.toLocaleString()],
    ['Loaded', `${new Date(pallet.loaded_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}${pallet.loaded_by ? ` by ${pallet.loaded_by}` : ''}`],
  ]
  return (
    <>
      {heading(code)}
      <p className="mt-1 font-semibold text-occupied">Occupied</p>
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-steel">{term}</dt>
            <dd className="font-semibold break-words tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {canOperate && (
        <button type="button" onClick={() => onUnload(location)} className={`${actionClass} border-2 border-occupied text-occupied hover:bg-occupied hover:text-white`}>
          Unload pallet
        </button>
      )}
    </>
  )
}

function FloorPlaceholder({ error, onRetry }) {
  if (error) {
    return (
      <div role="alert" className="mt-6 border-l-4 border-occupied bg-white px-4 py-3">
        <p className="font-semibold">Can't load the floor map. {error.message}</p>
        <button type="button" onClick={onRetry} className="font-display mt-3 min-h-11 rounded bg-ink px-5 font-semibold text-white">
          Try again
        </button>
      </div>
    )
  }
  return (
    <div className="mt-6" aria-busy="true">
      <p className="sr-only">Loading the floor map…</p>
      <div aria-hidden="true" className="grid max-w-2xl grid-cols-5 gap-2">
        {Array.from({ length: 25 }, (_, cell) => (
          <span key={cell} className="aspect-square rounded-md bg-steel/15" />
        ))}
      </div>
    </div>
  )
}
