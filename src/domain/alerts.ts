// "Needs attention" rules for the Dashboard. Pure: no React, no Firebase.
import { addMonths, daysBetween, recommendationStatus, type Position } from './portfolio'
import type { Recommendation } from './recommendations'

export type AlertKind = 'stop_hit' | 'near_stop' | 'target_hit' | 'near_target' | 'period_ending' | 'buy_zone'

export interface AttentionItem {
  kind: AlertKind
  symbol: string
  recId: string
  rank: number // lower = more urgent
  message: string
}

export interface AlertSettings {
  nearStopPct: number
  nearTargetPct: number
}

const RANK: Record<AlertKind, number> = {
  stop_hit: 0,
  near_stop: 1,
  target_hit: 2,
  near_target: 3,
  period_ending: 4,
  buy_zone: 5,
}

const n = (v: number, d = 0) => v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })

/** One entry per stock (its newest recommendation), most urgent first. */
export function attentionItems(
  recs: Recommendation[],
  positions: Record<string, Position>,
  prices: Record<string, { price: number }>,
  settings: AlertSettings,
  today: string,
): AttentionItem[] {
  const out: AttentionItem[] = []
  const seen = new Set<string>()
  const newestFirst = [...recs].sort((a, b) => b.recDate.localeCompare(a.recDate))

  for (const r of newestFirst) {
    if (seen.has(r.symbol)) continue
    seen.add(r.symbol)
    const price = prices[r.symbol]?.price
    if (price === undefined || Number.isNaN(price)) continue
    const pos = positions[r.symbol]
    const held = (pos?.qty ?? 0) > 0
    const status = recommendationStatus(r, {
      price,
      held,
      hadPosition: Boolean(pos),
      today,
      nearStopPct: settings.nearStopPct,
    })
    const add = (kind: AlertKind, message: string) =>
      out.push({ kind, symbol: r.symbol, recId: r.id, rank: RANK[kind], message })

    if (held) {
      if (status === 'stop_hit') add('stop_hit', `₹${n(price, 2)} is at/below your stop loss ₹${n(r.stopLoss ?? 0)}`)
      else if (status === 'near_stop' && r.stopLoss !== null)
        add('near_stop', `₹${n(price, 2)} is ${(((price - r.stopLoss) / r.stopLoss) * 100).toFixed(1)}% above stop loss ₹${n(r.stopLoss)}`)
      else if (status === 'target_hit') add('target_hit', `₹${n(price, 2)} reached the target ₹${n(r.targetLow ?? 0)}`)
      else if (r.targetLow !== null && price >= r.targetLow * (1 - settings.nearTargetPct / 100))
        add('near_target', `₹${n(price, 2)} is within ${settings.nearTargetPct}% of target ₹${n(r.targetLow)}`)

      if (r.holdingMonths !== null) {
        const days = daysBetween(today, addMonths(r.recDate, r.holdingMonths))
        if (days < 0) add('period_ending', `Holding period ended ${-days} day(s) ago — review`)
        else if (days <= 14) add('period_ending', `Holding period ends in ${days} day(s)`)
      }
    } else if (status === 'buy_zone' && r.decision === 'pending') {
      add('buy_zone', `₹${n(price, 2)} is inside the PM's buy zone ${n(r.buyLow ?? 0)}–${n(r.buyHigh ?? 0)}`)
    }
  }
  return out.sort((a, b) => a.rank - b.rank || a.symbol.localeCompare(b.symbol))
}
