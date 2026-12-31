import { describe, expect, it } from 'vitest'
import { attentionItems } from './alerts'
import type { Position } from './portfolio'
import type { Recommendation } from './recommendations'

const rec = (o: Partial<Recommendation> & { symbol: string }): Recommendation => ({
  id: 'r-' + o.symbol,
  exchange: 'NSE',
  companyName: '',
  recDate: '2026-10-01',
  buyLow: 100,
  buyHigh: 110,
  stopLoss: 90,
  targetLow: 150,
  targetHigh: 160,
  holdingText: '',
  holdingMonths: null,
  allocationPct: 0,
  rationale: '',
  decision: 'pending',
  notes: '',
  ...o,
})
const held = (symbol: string): Record<string, Position> => ({
  [symbol]: { symbol, qty: 10, cost: 1000, avg: 100, realized: 0, firstBuyDate: '2026-10-05', oversold: false },
})
const S = { nearStopPct: 3, nearTargetPct: 3 }
const today = '2026-12-31'

describe('attentionItems', () => {
  it('flags a pending rec inside the buy zone', () => {
    const items = attentionItems([rec({ symbol: 'A' })], {}, { A: { price: 105 } }, S, today)
    expect(items.map((i) => i.kind)).toEqual(['buy_zone'])
  })
  it('does not flag a skipped rec', () => {
    expect(attentionItems([rec({ symbol: 'A', decision: 'skipped' })], {}, { A: { price: 105 } }, S, today)).toEqual([])
  })
  it('flags stop hit, near stop, target hit and near target for held stocks', () => {
    const k = (price: number) => attentionItems([rec({ symbol: 'A' })], held('A'), { A: { price } }, S, today).map((i) => i.kind)
    expect(k(89)).toEqual(['stop_hit'])
    expect(k(92)).toEqual(['near_stop'])
    expect(k(151)).toEqual(['target_hit'])
    expect(k(147)).toEqual(['near_target'])
    expect(k(120)).toEqual([])
  })
  it('flags a holding period that is ending or over', () => {
    const r = rec({ symbol: 'A', holdingMonths: 3, recDate: '2026-10-05' }) // ends 2027-01-05 -> 5 days
    expect(attentionItems([r], held('A'), { A: { price: 120 } }, S, today).map((i) => i.kind)).toEqual(['period_ending'])
    const old = rec({ symbol: 'A', holdingMonths: 2, recDate: '2026-10-05' }) // ended 2026-12-05
    expect(attentionItems([old], held('A'), { A: { price: 120 } }, S, today)[0].message).toMatch(/ago/)
  })
  it('skips stocks with no price and orders by urgency', () => {
    const recs = [rec({ symbol: 'A' }), rec({ symbol: 'B' }), rec({ symbol: 'C' })]
    const items = attentionItems(recs, held('B'), { A: { price: 105 }, B: { price: 80 } }, S, today)
    expect(items.map((i) => i.symbol)).toEqual(['B', 'A'])
  })
})
