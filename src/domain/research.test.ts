import { describe, expect, it } from 'vitest'
import {
  computePeg,
  computeRoce,
  parseOverviewsCsv,
  pctChange,
  quarterGrowth,
  researchFromDoc,
  toCrore,
  trimWords,
  type AnnualRow,
  type QuarterRow,
} from './research'

const q = (period: string, revenue: number | null, pat: number | null): QuarterRow => ({ period, revenue, ebitda: null, pat })
const a = (period: string, o: Partial<AnnualRow> = {}): AnnualRow => ({
  period,
  revenue: null,
  ebitda: null,
  ebit: null,
  pat: null,
  totalAssets: null,
  currentLiabilities: null,
  fcf: null,
  ...o,
})

describe('pctChange', () => {
  it('computes growth against the absolute base', () => {
    expect(pctChange(110, 100)).toBeCloseTo(10)
    expect(pctChange(-50, -100)).toBeCloseTo(50) // loss shrank
  })
  it('returns null for missing values or a zero base', () => {
    expect(pctChange(null, 100)).toBeNull()
    expect(pctChange(100, null)).toBeNull()
    expect(pctChange(100, 0)).toBeNull()
  })
})

describe('quarterGrowth', () => {
  const rows = [
    q('2025-06-30', 90, 9),
    q('2025-12-31', 100, 10), // note: no Sep-2025 row, like Yahoo's gaps
    q('2026-03-31', 110, 11),
    q('2026-06-30', 120, 12),
    q('2026-09-30', 132, 13.2),
  ]
  it('matches the previous quarter by calendar quarter', () => {
    const g = quarterGrowth(rows)
    expect(g.latest?.period).toBe('2026-09-30')
    expect(g.revenueQoQ).toBeCloseTo(10) // 132 vs 120
    expect(g.patQoQ).toBeCloseTo(10)
  })
  it('leaves year-on-year empty when the year-ago quarter is missing', () => {
    const g = quarterGrowth(rows)
    expect(g.revenueYoY).toBeNull()
    expect(g.patYoY).toBeNull()
  })
  it('computes year-on-year when the year-ago quarter exists', () => {
    const g = quarterGrowth([...rows, q('2025-09-30', 110, 11)])
    expect(g.revenueYoY).toBeCloseTo(20) // 132 vs 110
    expect(g.patYoY).toBeCloseTo(20)
  })
  it('does not treat a non-adjacent row as the previous quarter', () => {
    const g = quarterGrowth([q('2026-03-31', 100, 10), q('2026-09-30', 120, 12)])
    expect(g.revenueQoQ).toBeNull()
  })
  it('handles an empty list', () => {
    expect(quarterGrowth([]).latest).toBeNull()
  })
})

describe('computeRoce / computePeg', () => {
  it('uses EBIT over capital employed from the latest complete year', () => {
    const roce = computeRoce([
      a('2025-03-31', { ebit: 661_270, totalAssets: 1_596_290, currentLiabilities: 530_010 }),
      a('2026-03-31', { ebit: 667_140, totalAssets: 1_823_720, currentLiabilities: 609_140 }),
    ])
    expect(roce).toBeCloseTo(54.93, 1)
  })
  it('skips years with missing inputs and returns null when none', () => {
    expect(computeRoce([a('2026-03-31', { ebit: 10 })])).toBeNull()
  })
  it('computes PEG from the last two annual profits', () => {
    expect(computePeg(20, [a('2025-03-31', { pat: 100 }), a('2026-03-31', { pat: 120 })])).toBeCloseTo(1) // 20 / 20%
  })
  it('gives no PEG for falling or negative profit', () => {
    expect(computePeg(20, [a('2025-03-31', { pat: 100 }), a('2026-03-31', { pat: 90 })])).toBeNull()
    expect(computePeg(null, [a('2025-03-31', { pat: 100 }), a('2026-03-31', { pat: 120 })])).toBeNull()
  })
})

describe('units and text', () => {
  it('converts rupees to crore', () => expect(toCrore(138_840_000_000)).toBeCloseTo(13_884))
  it('trims long text to about 50 words and keeps short text', () => {
    const long = Array.from({ length: 80 }, (_, i) => `w${i}`).join(' ')
    expect(trimWords(long, 50).split(' ').length).toBeLessThanOrEqual(51)
    expect(trimWords('Short text.', 50)).toBe('Short text.')
  })
  it('prefers to end at a sentence', () => {
    const text = 'First sentence is here and it is a fairly long one indeed. ' + 'more '.repeat(60)
    expect(trimWords(text, 14).endsWith('.')).toBe(true)
  })
})

describe('researchFromDoc', () => {
  it('tolerates missing fields and sorts quarters', () => {
    const d = researchFromDoc({
      symbol: 'TCS',
      kind: 'weird',
      quarters: [{ period: '2026-09-30', revenue: 2 }, { period: '2026-06-30', revenue: 1, pat: 'x' }],
    })
    expect(d.kind).toBe('unknown')
    expect(d.quarters.map((x) => x.period)).toEqual(['2026-06-30', '2026-09-30'])
    expect(d.quarters[0].pat).toBeNull()
    expect(d.news).toEqual([])
  })
})

describe('parseOverviewsCsv', () => {
  it('reads quoted overviews with commas', () => {
    const r = parseOverviewsCsv('symbol,overview\nTCS,"Makes software, cloud and AI services."\n')
    expect(r.errors).toEqual([])
    expect(r.rows).toEqual([{ symbol: 'TCS', overview: 'Makes software, cloud and AI services.' }])
  })
  it('reports bad symbols, empty text, duplicates and a missing header', () => {
    expect(parseOverviewsCsv('symbol,overview\nbad symbol,x\nA,\nB,ok\nB,again\n').errors.length).toBe(3)
    expect(parseOverviewsCsv('foo,bar\n1,2\n').errors.length).toBe(1)
  })
})
