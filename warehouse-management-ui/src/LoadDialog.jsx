import { useRef, useState } from 'react'
import { request } from './api.js'
import { useModal } from './useModal.js'

const TEXT_FIELDS = [
  { name: 'pallet_number', label: 'Pallet number', maxLength: 32 },
  { name: 'barcode', label: 'Barcode', maxLength: 64 },
  { name: 'product_name', label: 'Product name', maxLength: 120 },
]
const FIELD_ORDER = ['pallet_number', 'barcode', 'product_name', 'quantity', 'location']

/** Load form: palletize at A1 and send the pallet to a free storage location. Mount it to open. */
export default function LoadDialog({ destination, freeCodes, onClose, onLoaded }) {
  const dialog = useRef(null)
  const form = useRef(null)
  const [values, setValues] = useState({ pallet_number: '', barcode: '', product_name: '', quantity: '', location: destination })
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  useModal(dialog)

  const update = (name) => (event) => setValues((previous) => ({ ...previous, [name]: event.target.value }))

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const pallet = await request('/api/pallets/', { method: 'POST', body: { ...values, quantity: Number(values.quantity) } })
      onLoaded(pallet)
    } catch (failure) {
      setError(failure)
      const firstInvalid = FIELD_ORDER.find((name) => failure.fields[name])
      if (firstInvalid) form.current.elements[firstInvalid].focus()
    } finally {
      setSubmitting(false)
    }
  }

  const fieldError = (name) => error?.fields[name]
  const describe = (name) => (fieldError(name) ? `load-${name}-error` : undefined)
  const inputClass = 'mt-1 block min-h-11 w-full rounded border border-steel bg-white px-3 text-base'
  const errorText = (name) =>
    fieldError(name) && (
      <p id={`load-${name}-error`} className="mt-1 text-sm text-occupied">
        {fieldError(name)}
      </p>
    )

  return (
    <dialog
      ref={dialog}
      aria-labelledby="load-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!submitting) onClose()
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100%-2rem))] overflow-y-auto rounded-lg bg-white p-6 text-ink backdrop:bg-ink/60"
    >
      <h2 id="load-title" className="font-display text-2xl font-semibold">
        Load pallet
      </h2>
      <p className="mt-1 text-steel">The pallet is built at A1 and the shuttle moves it to the destination.</p>

      <form ref={form} onSubmit={handleSubmit} className="mt-5 space-y-4">
        {error && (
          <p role="alert" className="border-l-4 border-occupied bg-concrete px-3 py-2 font-semibold text-occupied">
            {error.message}
          </p>
        )}

        {TEXT_FIELDS.map(({ name, label, maxLength }) => (
          <div key={name}>
            <label htmlFor={`load-${name}`} className="block font-semibold">
              {label}
            </label>
            <input
              id={`load-${name}`}
              name={name}
              required
              maxLength={maxLength}
              autoComplete="off"
              value={values[name]}
              onChange={update(name)}
              aria-invalid={Boolean(fieldError(name))}
              aria-describedby={describe(name)}
              className={inputClass}
            />
            {errorText(name)}
          </div>
        ))}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="load-quantity" className="block font-semibold">
              Quantity
            </label>
            <input
              id="load-quantity"
              name="quantity"
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={1000000}
              step={1}
              value={values.quantity}
              onChange={update('quantity')}
              aria-invalid={Boolean(fieldError('quantity'))}
              aria-describedby={describe('quantity')}
              className={`${inputClass} tabular-nums`}
            />
            {errorText('quantity')}
          </div>
          <div>
            <label htmlFor="load-location" className="block font-semibold">
              Destination
            </label>
            <select
              id="load-location"
              name="location"
              required
              value={values.location}
              onChange={update('location')}
              aria-invalid={Boolean(fieldError('location'))}
              aria-describedby={describe('location')}
              className={inputClass}
            >
              <option value="">Choose a free location</option>
              {freeCodes.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            {errorText('location')}
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={submitting} className="font-display min-h-11 rounded border border-steel px-5 font-semibold">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="font-display min-h-11 rounded bg-ink px-5 font-semibold text-white disabled:opacity-60">
            {submitting ? 'Loading…' : 'Load pallet'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
