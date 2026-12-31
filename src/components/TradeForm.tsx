import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { previewTrade, validateTrade, type Transaction, type TxType } from '../domain/portfolio'
import type { Recommendation } from '../domain/recommendations'
import type { TradeDoc } from '../lib/api'
import { dstr, fmt, inr, pct, todayStr } from '../lib/format'

export interface TradeDefaults {
  symbol?: string
  type?: TxType
  price?: number
  recId?: string | null
}

interface Props {
  initial?: Transaction // editing
  defaults?: TradeDefaults // prefill when adding
  recs: Recommendation[]
  txs: Transaction[] // the whole ledger (for the live preview)
  saving: boolean
  serverError?: string
  onSave: (trade: TradeDoc, markTaken: boolean) => void
  onCancel: () => void
}

function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 text-xs font-semibold text-slate-500 ${full ? 'col-span-2' : ''}`}>
      {label}
      {children}
    </label>
  )
}

const numOrNaN = (v: string): number => (v.trim() === '' ? NaN : Number(v))

export default function TradeForm({ initial, defaults, recs, txs, saving, serverError, onSave, onCancel }: Props) {
  const [f, setF] = useState({
    type: (initial?.type ?? defaults?.type ?? 'BUY') as TxType,
    symbol: initial?.symbol ?? defaults?.symbol ?? '',
    recId: initial ? (initial.recId ?? '') : (defaults?.recId ?? ''),
    qty: initial ? String(initial.qty) : '',
    price: initial ? String(initial.price) : defaults?.price ? String(defaults.price) : '',
    fees: initial ? String(initial.fees) : '0',
    date: initial?.date ?? todayStr(),
    notes: initial?.notes ?? '',
  })
  const [touched, setTouched] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }))

  const symbol = f.symbol.trim().toUpperCase()
  const symbols = useMemo(
    () => Array.from(new Set([...recs.map((r) => r.symbol), ...txs.map((t) => t.symbol)])).sort(),
    [recs, txs],
  )
  const symbolRecs = recs.filter((r) => r.symbol === symbol)
  const linked = symbolRecs.find((r) => r.id === f.recId)

  const trade = {
    symbol,
    type: f.type,
    qty: numOrNaN(f.qty),
    price: numOrNaN(f.price),
    fees: f.fees.trim() === '' ? 0 : Number(f.fees),
    date: f.date,
  }
  const errors = validateTrade(trade, todayStr())
  const valid = errors.length === 0

  const preview = useMemo(
    () =>
      valid
        ? previewTrade(txs, { id: initial?.id ?? '', ...trade, recId: f.recId || null }, initial?.id)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [valid, txs, initial?.id, symbol, f.type, f.qty, f.price, f.fees, f.date, f.recId],
  )

  // How the price compares with the PM's suggested zone (BUY only, and only when the PM gave one).
  let zoneNote: { text: string; ok: boolean } | null = null
  if (linked && f.type === 'BUY' && valid && linked.buyLow !== null && linked.buyHigh !== null) {
    if (trade.price < linked.buyLow) zoneNote = { text: `Below the PM's buy zone (${fmt(linked.buyLow)}–${fmt(linked.buyHigh)})`, ok: true }
    else if (trade.price > linked.buyHigh) zoneNote = { text: `Above the PM's buy zone (${fmt(linked.buyLow)}–${fmt(linked.buyHigh)})`, ok: false }
    else zoneNote = { text: `Inside the PM's buy zone (${fmt(linked.buyLow)}–${fmt(linked.buyHigh)})`, ok: true }
  }

  const blocking = preview?.oversell
    ? `You only hold ${fmt(preview.before?.qty ?? 0)} ${symbol || 'shares'} on or before ${dstr(f.date)} — this sale (or a later one) would exceed it.`
    : null

  function pickSymbol(v: string) {
    const sym = v.trim().toUpperCase()
    const rs = recs.filter((r) => r.symbol === sym)
    setF((p) => ({ ...p, symbol: v, recId: rs.some((r) => r.id === p.recId) ? p.recId : (rs[0]?.id ?? '') }))
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (!valid || blocking) return
    const rec = symbolRecs.find((r) => r.id === f.recId)
    onSave(
      {
        symbol,
        exchange: rec?.exchange ?? recs.find((r) => r.symbol === symbol)?.exchange ?? 'NSE',
        type: f.type,
        qty: trade.qty,
        price: trade.price,
        fees: trade.fees,
        date: f.date,
        recId: f.recId || null,
        notes: f.notes.trim(),
      },
      f.type === 'BUY' && rec?.decision === 'pending',
    )
  }

  const amount = valid ? trade.qty * trade.price : 0

  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-3">
      <div className="col-span-2 inline-flex w-fit overflow-hidden rounded-lg border border-slate-300">
        {(['BUY', 'SELL'] as TxType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setF((p) => ({ ...p, type: t }))}
            className={`px-5 py-1.5 text-sm font-semibold ${
              f.type === t ? (t === 'BUY' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white') : 'bg-white hover:bg-slate-50'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <Field label="Stock*">
        <input
          className="input font-normal uppercase text-slate-900"
          list="trade-symbols"
          value={f.symbol}
          onChange={(e) => pickSymbol(e.target.value)}
          placeholder="RELIANCE"
          required
        />
        <datalist id="trade-symbols">
          {symbols.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </Field>
      <Field label="Linked recommendation (optional)">
        <select className="input font-normal text-slate-900" value={f.recId} onChange={set('recId')}>
          <option value="">— none (own idea) —</option>
          {symbolRecs.map((r) => (
            <option key={r.id} value={r.id}>
              {r.symbol} · {dstr(r.recDate)}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Quantity*">
        <input className="input font-normal text-slate-900" type="number" step="1" min="1" value={f.qty} onChange={set('qty')} />
      </Field>
      <Field label="Price per share (₹)*">
        <input className="input font-normal text-slate-900" type="number" step="0.05" min="0" value={f.price} onChange={set('price')} />
      </Field>
      <Field label="Fees & taxes (₹)">
        <input className="input font-normal text-slate-900" type="number" step="0.01" min="0" value={f.fees} onChange={set('fees')} />
      </Field>
      <Field label="Trade date*">
        <input className="input font-normal text-slate-900" type="date" max={todayStr()} value={f.date} onChange={set('date')} required />
      </Field>
      <Field label="Notes" full>
        <input className="input font-normal text-slate-900" value={f.notes} onChange={set('notes')} />
      </Field>

      {preview && (
        <div className="col-span-2 rounded-xl bg-slate-50 p-3 text-sm">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Preview</div>
          <div>
            Amount <b>{inr(amount, 2)}</b>
            {trade.fees > 0 && <span className="text-slate-500"> + fees {inr(trade.fees, 2)}</span>}
          </div>
          {f.type === 'BUY' && preview.after && (
            <div>
              New holding: <b>{fmt(preview.after.qty)}</b> shares at average cost <b>{inr(preview.after.avg, 2)}</b>
              {preview.before && preview.before.qty > 0 && (
                <span className="text-slate-500"> (was {fmt(preview.before.qty)} @ {fmt(preview.before.avg, 2)})</span>
              )}
            </div>
          )}
          {f.type === 'SELL' && preview.realized && (
            <div>
              Realized P&amp;L:{' '}
              <b className={preview.realized.pnl >= 0 ? 'text-gain' : 'text-loss'}>
                {inr(preview.realized.pnl)} ({pct(preview.realized.pct)})
              </b>
              <span className="text-slate-500"> · {fmt(preview.after?.qty ?? 0)} shares remain</span>
            </div>
          )}
          {zoneNote && <div className={zoneNote.ok ? 'text-gain' : 'text-amber-700'}>{zoneNote.ok ? '✅' : '⚠'} {zoneNote.text}</div>}
        </div>
      )}

      {blocking && <div className="col-span-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">⚠ {blocking}</div>}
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
        <button className="btn btn-primary" disabled={saving || Boolean(blocking)}>
          {saving ? 'Saving…' : initial ? 'Save changes' : `Record ${f.type === 'BUY' ? 'buy' : 'sale'}`}
        </button>
      </div>
    </form>
  )
}
