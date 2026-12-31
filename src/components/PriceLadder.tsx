import type { Recommendation } from '../domain/recommendations'
import { fmt } from '../lib/format'

type Levels = Pick<Recommendation, 'buyLow' | 'buyHigh' | 'stopLoss' | 'targetLow' | 'targetHigh'>

/**
 * Horizontal bar: stop-loss marker, green buy zone, blue target zone, black dot for the current price.
 * Every level is optional — only the ones the PM gave are drawn.
 */
export default function PriceLadder({ r, price, mini }: { r: Levels; price: number | null; mini?: boolean }) {
  const values = [r.stopLoss, r.buyLow, r.buyHigh, r.targetLow, r.targetHigh, price].filter(
    (v): v is number => v !== null && Number.isFinite(v),
  )
  if (values.length === 0) return mini ? <span className="text-xs text-slate-300">—</span> : null

  const lo = Math.min(...values) * 0.985
  const hi = Math.max(...values) * 1.015
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100
  const mid = (a: number, b: number) => (x(a) + x(b)) / 2
  const zone = (a: number, b: number) => ({ left: `${x(a)}%`, width: `${Math.max(x(b) - x(a), 1)}%` }) // min width so a single price is visible
  const barTop = mini ? 4 : 11

  return (
    <div className={`relative ${mini ? 'my-1 h-5 w-28' : 'my-7 h-9'}`}>
      <div className="absolute left-0 right-0 h-1 rounded bg-slate-200" style={{ top: mini ? 8 : 15 }} />
      {r.buyLow !== null && r.buyHigh !== null && (
        <div className="absolute h-3 rounded bg-emerald-500/80" style={{ ...zone(r.buyLow, r.buyHigh), top: barTop }} />
      )}
      {r.targetLow !== null && r.targetHigh !== null && (
        <div className="absolute h-3 rounded bg-blue-500/80" style={{ ...zone(r.targetLow, r.targetHigh), top: barTop }} />
      )}
      {r.stopLoss !== null && (
        <div className="absolute w-0.5 bg-red-600" style={{ left: `${x(r.stopLoss)}%`, top: mini ? 1 : 6, height: mini ? 14 : 22 }} />
      )}
      {price !== null && Number.isFinite(price) && (
        <div
          className="absolute -translate-x-1/2 rounded-full border-2 border-white bg-slate-900 ring-1 ring-slate-900"
          style={{ left: `${x(price)}%`, top: mini ? 3 : 10, width: mini ? 12 : 14, height: mini ? 12 : 14 }}
        />
      )}
      {!mini && (
        <>
          <span className="absolute -top-1.5 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold" style={{ left: `${price !== null && Number.isFinite(price) ? x(price) : 50}%` }}>
            {price !== null && Number.isFinite(price) ? `CMP ${fmt(price)}` : 'No price yet'}
          </span>
          {r.stopLoss !== null && (
            <span className="absolute top-[28px] -translate-x-1/2 whitespace-nowrap text-[10px] text-slate-500" style={{ left: `${x(r.stopLoss)}%` }}>
              SL {fmt(r.stopLoss)}
            </span>
          )}
          {r.buyLow !== null && r.buyHigh !== null && (
            <span className="absolute top-[28px] -translate-x-1/2 whitespace-nowrap text-[10px] text-slate-500" style={{ left: `${mid(r.buyLow, r.buyHigh)}%` }}>
              Buy {r.buyLow === r.buyHigh ? fmt(r.buyLow) : `${fmt(r.buyLow)}–${fmt(r.buyHigh)}`}
            </span>
          )}
          {r.targetLow !== null && r.targetHigh !== null && (
            <span className="absolute top-[28px] -translate-x-1/2 whitespace-nowrap text-[10px] text-slate-500" style={{ left: `${mid(r.targetLow, r.targetHigh)}%` }}>
              Target {fmt(r.targetLow)}–{fmt(r.targetHigh)}
            </span>
          )}
        </>
      )}
    </div>
  )
}
