import { useState, type FormEvent, type ReactNode } from 'react'
import { validateRec, type Exchange, type RecInput, type Recommendation } from '../domain/recommendations'
import { todayStr } from '../lib/format'

interface Props {
  initial?: Recommendation
  saving: boolean
  serverError?: string
  onSave: (input: RecInput) => void
  onCancel: () => void
}

const s = (n: number | null | undefined) => (n === null || n === undefined || Number.isNaN(n) ? '' : String(n))
/** Blank -> null ("not provided"); otherwise the number (NaN if not numeric, caught by validation). */
const num = (v: string): number | null => (v.trim() === '' ? null : Number(v))

function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 text-xs font-semibold text-slate-500 ${full ? 'col-span-2' : ''}`}>
      {label}
      {children}
    </label>
  )
}

export default function RecForm({ initial, saving, serverError, onSave, onCancel }: Props) {
  const [f, setF] = useState({
    symbol: initial?.symbol ?? '',
    exchange: (initial?.exchange ?? 'NSE') as Exchange,
    companyName: initial?.companyName ?? '',
    recDate: initial?.recDate ?? todayStr(),
    buyLow: s(initial?.buyLow),
    buyHigh: s(initial?.buyHigh),
    stopLoss: s(initial?.stopLoss),
    targetLow: s(initial?.targetLow),
    targetHigh: s(initial?.targetHigh),
    holdingText: initial?.holdingText ?? '',
    holdingMonths: s(initial?.holdingMonths),
    allocationPct: s(initial?.allocationPct ? initial.allocationPct : null),
    rationale: initial?.rationale ?? '',
  })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }))

  // A single suggested price is fine: if only one buy field is filled, use it for both ends.
  const bl = num(f.buyLow)
  const bh = num(f.buyHigh)
  const input: RecInput = {
    symbol: f.symbol.trim().toUpperCase(),
    exchange: f.exchange,
    companyName: f.companyName.trim(),
    recDate: f.recDate,
    buyLow: bl ?? bh,
    buyHigh: bh ?? bl,
    stopLoss: num(f.stopLoss),
    targetLow: num(f.targetLow),
    targetHigh: num(f.targetHigh),
    holdingText: f.holdingText.trim(),
    holdingMonths: num(f.holdingMonths),
    allocationPct: num(f.allocationPct) ?? 0,
    rationale: f.rationale.trim(),
  }
  const [touched, setTouched] = useState(false)
  const errors = validateRec(input)

  function submit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (errors.length === 0) onSave(input)
  }

  const numInput = (k: keyof typeof f, step = '0.05') => (
    <input className="input font-normal text-slate-900" type="number" step={step} value={f[k]} onChange={set(k)} />
  )

  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-3">
      <Field label="Symbol*">
        <input
          className="input font-normal uppercase text-slate-900"
          value={f.symbol}
          onChange={set('symbol')}
          placeholder="RELIANCE"
          required
        />
      </Field>
      <Field label="Exchange">
        <select className="input font-normal text-slate-900" value={f.exchange} onChange={set('exchange')}>
          <option value="NSE">NSE</option>
          <option value="BSE">BSE</option>
        </select>
      </Field>
      <Field label="Company name" full>
        <input className="input font-normal text-slate-900" value={f.companyName} onChange={set('companyName')} />
      </Field>
      <Field label="Recommendation date*">
        <input className="input font-normal text-slate-900" type="date" value={f.recDate} onChange={set('recDate')} required />
      </Field>
      <Field label="Allocation % (optional)">{numInput('allocationPct', '0.5')}</Field>
      <Field label="Buy price – low">{numInput('buyLow')}</Field>
      <Field label="Buy price – high">{numInput('buyHigh')}</Field>
      <div className="col-span-2 -mt-1 text-xs text-slate-400">
        For a single suggested price, fill either buy field (or both with the same number).
      </div>
      <Field label="Stop loss (optional)">{numInput('stopLoss')}</Field>
      <Field label="Holding period (as written)">
        <input className="input font-normal text-slate-900" value={f.holdingText} onChange={set('holdingText')} placeholder="e.g. 8-12 Months, Long Term" />
      </Field>
      <Field label="Sell range – low (optional)">{numInput('targetLow')}</Field>
      <Field label="Sell range – high (optional)">{numInput('targetHigh')}</Field>
      <Field label="Holding months (for expiry; blank = open-ended)">{numInput('holdingMonths', '1')}</Field>
      <div />
      <Field label="Rationale" full>
        <textarea className="input font-normal text-slate-900" rows={3} value={f.rationale} onChange={set('rationale')} />
      </Field>
      {touched && errors.length > 0 && (
        <div className="col-span-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">
          {errors.map((er) => (
            <div key={er}>⚠ {er}</div>
          ))}
        </div>
      )}
      {serverError && <div className="col-span-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">⚠ {serverError}</div>}
      <div className="col-span-2 mt-2 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}
