import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { addMonths, type RecDecision, type RecStatusKey, type Transaction } from '../domain/portfolio'
import type { Recommendation } from '../domain/recommendations'
import type { PriceInfo } from '../lib/api'
import { dshort, dstr, fmt, inr, pct } from '../lib/format'
import PriceLadder from './PriceLadder'
import StatusPill from './StatusPill'

interface Props {
  rec: Recommendation
  price?: PriceInfo
  status: RecStatusKey
  capital: number
  txs: Transaction[]
  busy: boolean
  onEdit: () => void
  onDelete: () => void
  onRecordTrade: (type: 'BUY' | 'SELL') => void
  onDecision: (d: RecDecision) => void
  onSetPrice: (p: number) => void
  onClearPrice: () => void
}

const DECISIONS: RecDecision[] = ['pending', 'taken', 'skipped']
const DASH = '—'

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`text-base font-bold ${tone ?? ''}`}>{value}</div>
      {sub && <div className="text-xs text-slate-400">{sub}</div>}
    </div>
  )
}

export default function RecDetail(p: Props) {
  const { rec: r, price } = p
  const [manual, setManual] = useState('')
  const navigate = useNavigate()

  // Everything here depends on levels the PM may not have given — show "—" instead of guessing.
  const mid = r.buyLow !== null && r.buyHigh !== null ? (r.buyLow + r.buyHigh) / 2 : null
  const risk = mid !== null && r.stopLoss !== null ? ((mid - r.stopLoss) / mid) * 100 : null
  const rewardLo = mid !== null && r.targetLow !== null ? ((r.targetLow - mid) / mid) * 100 : null
  const rewardHi = mid !== null && r.targetHigh !== null ? ((r.targetHigh - mid) / mid) * 100 : null
  const rr = risk !== null && risk > 0 && rewardLo !== null && rewardHi !== null ? (rewardLo + rewardHi) / 2 / risk : null
  const amount = (p.capital * r.allocationPct) / 100
  const shares = r.buyHigh !== null && r.allocationPct > 0 ? Math.floor(amount / r.buyHigh) : null
  const change = price && price.prevClose ? (price.price / price.prevClose - 1) * 100 : null
  const manualNum = Number(manual)
  const periodEnd = r.holdingMonths !== null ? addMonths(r.recDate, r.holdingMonths) : null

  return (
    <div>
      <div className="-mt-2 text-sm text-slate-500">
        {r.companyName || r.symbol} · {r.exchange} · Recommended {dstr(r.recDate)}
      </div>

      <div className="my-3 flex flex-wrap items-center gap-3">
        <b className="text-xl">{price ? `₹${fmt(price.price, 2)}` : 'No price yet'}</b>
        {change != null && <span className={change >= 0 ? 'text-gain' : 'text-loss'}>{pct(change, 2)}</span>}
        <StatusPill status={p.status} />
        {price && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
            {price.source}
            {price.asOf ? ` · ${new Date(price.asOf).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
          </span>
        )}
      </div>

      <PriceLadder r={r} price={price?.price ?? null} />

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Suggested buy" value={r.buyLow === null || r.buyHigh === null ? DASH : r.buyLow === r.buyHigh ? `₹${fmt(r.buyLow)}` : `₹${fmt(r.buyLow)}–${fmt(r.buyHigh)}`} />
        <Stat label="Stop loss" value={r.stopLoss === null ? DASH : `₹${fmt(r.stopLoss)}`} tone={r.stopLoss === null ? 'text-slate-400' : 'text-loss'} sub={r.stopLoss === null ? 'not given' : undefined} />
        <Stat
          label="Target"
          value={r.targetLow === null || r.targetHigh === null ? DASH : `₹${fmt(r.targetLow)}–${fmt(r.targetHigh)}`}
          sub={r.targetLow === null ? 'not given' : undefined}
        />
        <Stat label="Risk" value={risk === null ? DASH : `${risk.toFixed(1)}%`} tone="text-loss" />
        <Stat label="Reward" value={rewardLo === null || rewardHi === null ? DASH : `${rewardLo.toFixed(0)}–${rewardHi.toFixed(0)}%`} tone="text-gain" />
        <Stat label="Risk : reward" value={rr === null ? DASH : `1 : ${rr.toFixed(1)}`} />
        <Stat
          label="Holding period"
          value={r.holdingText || (r.holdingMonths !== null ? `${r.holdingMonths} mo` : DASH)}
          sub={periodEnd ? `ends ${dshort(periodEnd)}` : undefined}
        />
        <Stat label="Allocation" value={r.allocationPct > 0 ? `${r.allocationPct}% ≈ ${inr(amount)}` : DASH} />
        <Stat label="Suggested qty" value={shares === null ? DASH : `${fmt(shares)} sh`} sub={shares === null ? undefined : `at ${fmt(r.buyHigh ?? 0)}`} />
      </div>

      <h3 className="mb-1 mt-4 text-sm font-bold">PM's rationale</h3>
      <p className="whitespace-pre-wrap text-sm">{r.rationale || <span className="text-slate-400">—</span>}</p>

      <h3 className="mb-1 mt-4 text-sm font-bold">Your decision</h3>
      <div className="inline-flex overflow-hidden rounded-lg border border-slate-300">
        {DECISIONS.map((d) => (
          <button
            key={d}
            disabled={p.busy}
            onClick={() => p.onDecision(d)}
            className={`px-4 py-1.5 text-sm capitalize ${r.decision === d ? 'bg-brand text-white' : 'bg-white hover:bg-slate-50'}`}
          >
            {d}
          </button>
        ))}
      </div>

      <h3 className="mb-1 mt-4 text-sm font-bold">Manual price</h3>
      <div className="flex items-center gap-2">
        <input
          className="input max-w-[140px]"
          type="number"
          step="0.05"
          placeholder={price ? String(price.price) : 'Price'}
          value={manual}
          onChange={(e) => setManual(e.target.value)}
        />
        <button
          className="btn"
          disabled={p.busy || !(manualNum > 0)}
          onClick={() => {
            p.onSetPrice(manualNum)
            setManual('')
          }}
        >
          Set
        </button>
        {price?.source === 'manual' && (
          <button className="btn" disabled={p.busy} onClick={p.onClearPrice}>
            Use feed price
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-400">Use this if the Yahoo feed is delayed or unavailable.</p>

      <h3 className="mb-1 mt-4 text-sm font-bold">Trades for {r.symbol}</h3>
      {p.txs.length ? (
        <table className="w-full text-sm">
          <tbody>
            {p.txs.map((t) => (
              <tr key={t.id} className="border-b border-slate-100">
                <td className="py-1.5">{dshort(t.date)}</td>
                <td>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${t.type === 'BUY' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                    {t.type}
                  </span>
                </td>
                <td className="text-right">
                  {fmt(t.qty)} @ {fmt(t.price, 2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-slate-400">No trades recorded yet.</p>
      )}

      <div className="mt-6 flex flex-wrap justify-between gap-2">
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={() => p.onRecordTrade('BUY')}>
            Record buy
          </button>
          <button className="btn" onClick={() => p.onRecordTrade('SELL')}>
            Record sale
          </button>
          <button className="btn" onClick={() => navigate(`/research/${encodeURIComponent(r.symbol)}`)}>
            📑 Research
          </button>
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={p.onEdit}>
            ✎ Edit
          </button>
          <button className="btn border-red-200 text-loss" onClick={p.onDelete}>
            🗑 Delete
          </button>
        </div>
      </div>
    </div>
  )
}
