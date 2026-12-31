import { describe, expect, it } from 'vitest'
import { matchTargets, parseTargetsCsv } from './targets'
import type { Recommendation } from './recommendations'

const rec = (id: string, symbol: string, o: Partial<Recommendation> = {}): Recommendation => ({
  id,
  symbol,
  exchange: 'NSE',
  companyName: '',
  recDate: '2026-10-06',
  buyLow: 100,
  buyHigh: 100,
  stopLoss: null,
  targetLow: null,
  targetHigh: null,
  holdingText: '',
  holdingMonths: null,
  allocationPct: 0,
  rationale: '',
  decision: 'pending',
  notes: '',
  ...o,
})

describe('parseTargetsCsv', () => {
  it('reads symbol/date/target columns in any order', () => {
    const r = parseTargetsCsv('targetHigh,symbol,targetLow,date\n150,INFY,130,2026-10-06\n')
    expect(r.errors).toEqual([])
    expect(r.rows[0]).toMatchObject({ symbol: 'INFY', date: '2026-10-06', targetLow: 130, targetHigh: 150 })
  })
  it('treats a single price as a range of that price', () => {
    expect(parseTargetsCsv('symbol,targetLow,targetHigh\nTCS,2900,\n').rows[0]).toMatchObject({ targetLow: 2900, targetHigh: 2900 })
  })
  it('reports bad rows and a missing header', () => {
    expect(parseTargetsCsv('symbol,targetLow,targetHigh\nA,200,100\nB,,\n').errors.length).toBe(2)
    expect(parseTargetsCsv('foo,bar\n1,2\n').errors.length).toBe(1)
  })
})

describe('matchTargets', () => {
  const rows = (csv: string) => parseTargetsCsv(csv).rows
  it('matches by symbol and date', () => {
    const m = matchTargets(rows('symbol,date,targetLow,targetHigh\nA,2026-10-06,120,140\n'), [rec('1', 'A'), rec('2', 'B')])
    expect(m.updates).toEqual([{ recId: '1', symbol: 'A', targetLow: 120, targetHigh: 140 }])
    expect(m.problems).toEqual([])
  })
  it('flags unknown symbols, ambiguous symbols and targets below the buy price', () => {
    const recs = [rec('1', 'A'), rec('2', 'A', { recDate: '2026-11-01' })]
    expect(matchTargets(rows('symbol,targetLow,targetHigh\nZ,120,140\n'), recs).problems.length).toBe(1)
    expect(matchTargets(rows('symbol,targetLow,targetHigh\nA,120,140\n'), recs).problems.length).toBe(1)
    expect(matchTargets(rows('symbol,date,targetLow,targetHigh\nA,2026-10-06,50,60\n'), recs).problems.length).toBe(1)
  })
})
