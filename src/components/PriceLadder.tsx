import type { Recommendation } from '../domain/recommendations'
import { fmt } from '../lib/format'

type Levels = Pick<Recommendation, 'buyLow' | 'buyHigh' | 'stopLoss' | 'targetLow' | 'targetHigh'>

/** Horizontal bar: stop-loss marker, green buy zone, blue target zone, black dot for the current price. */
export default function PriceLadder({ r, price, mini }: { r: Levels; price: number | null; mini?: boolean }) {
  const p = price ?? r.buyHigh
  const lo = Math.min(r.stopLoss, p) * 0.985
  const hi = Math.max(r.targetHigh, p) * 1.015
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100
  const mid = (a: number, b: number) => (x(a) + x(b)) / 2

  return (
    <div className={`relative ${mini ? 'my-1 h-5 w-28' : 'my-7 h-9'}`}>
      <div className="absolute left-0 right-0 top-[15px] h-1 rounded bg-slate-200" style={mini ? { top: 8 } : undefined} />
      <div
        className="absolute h-3 rounded bg-emerald-500/80"
        style={{ left: `${x(r.buyLow)}%`, width: `${x(r.buyHigh) - x(r.buyLow)}%`, top: mini ? 4 : 11 }}
      />
      <div
        className="absolute h-3 rounded bg-blue-500/80"
        style={{ left: `${x(r.targetLow)}%`, width: `${x(r.targetHigh) - x(r.targetLow)}%`, top: mini ? 4 : 11 }}
      />
      <div className="absolute w-0.5 bg-red-600" style={{ left: `${x(r.stopLoss)}%`, top: mini ? 1 : 6, height: mini ? 14 : 22 }} />
      {price != null && (
        <div
          className="absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-white bg-slate-900 ring-1 ring-slate-900"
          style={{ left: `${x(p)}%`, top: mini ? 3 : 10, ...(mini ? { height: 12, width: 12 } : {}) }}
        />
      )}
      {!mini && (
        <>
          <span className="absolute -top-1.5 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold" style={{ left: `${x(p)}%` }}>
            {price != null ? `CMP ${fmt(p)}` : 'No price yet'}
          </span>
          <span className="absolute top-[28px] -translate-x-1/2 whitespace-nowrap text-[10px] text-slate-500" style={{ left: `${x(r.stopLoss)}%` }}>
            SL {fmt(r.stopLoss)}
          </span>
          <span className="absolute top-[28px] -translate-x-1/2 whitespace-nowrap text-[10px] text-slate-500" style={{ left: `${mid(r.buyLow, r.buyHigh)}%` }}>
            Buy {fmt(r.buyLow)}–{fmt(r.buyHigh)}
          </span>
          <span className="absolute top-[28px] -translate-x-1/2 whitespace-nowrap text-[10px] text-slate-500" style={{ left: `${mid(r.targetLow, r.targetHigh)}%` }}>
            Target {fmt(r.targetLow)}–{fmt(r.targetHigh)}
          </span>
        </>
      )}
    </div>
  )
}
