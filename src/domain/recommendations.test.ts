import { describe, expect, it } from 'vitest'
import { parseRecCsv, validateRec, type RecInput } from './recommendations'

const good: RecInput = {
  symbol: 'TCS',
  exchange: 'NSE',
  companyName: 'Tata Consultancy Services',
  recDate: '2026-12-12',
  buyLow: 3900,
  buyHigh: 3950,
  stopLoss: 3700,
  targetLow: 4300,
  targetHigh: 4500,
  holdingMonths: 12,
  allocationPct: 10,
  rationale: 'x',
}

describe('validateRec', () => {
  it('accepts a valid recommendation', () => expect(validateRec(good)).toEqual([]))
  it('requires stop loss below the buy range', () =>
    expect(validateRec({ ...good, stopLoss: 3950 }).join(' ')).toMatch(/Stop loss must be below/))
  it('requires the sell range above the buy range', () =>
    expect(validateRec({ ...good, targetLow: 3940 }).join(' ')).toMatch(/Sell range must be above/))
  it('rejects low > high in either range', () => {
    expect(validateRec({ ...good, buyLow: 3960 }).join(' ')).toMatch(/Buy low must not exceed/)
    expect(validateRec({ ...good, targetLow: 4600 }).join(' ')).toMatch(/Sell low must not exceed/)
  })
  it('treats NaN as missing', () =>
    expect(validateRec({ ...good, stopLoss: NaN }).join(' ')).toMatch(/Stop loss must be a positive number/))
  it('checks symbol, date, months and allocation', () => {
    expect(validateRec({ ...good, symbol: 'tcs!' })).not.toEqual([])
    expect(validateRec({ ...good, recDate: '2026-02-30' })).not.toEqual([])
    expect(validateRec({ ...good, holdingMonths: 0 })).not.toEqual([])
    expect(validateRec({ ...good, allocationPct: 120 })).not.toEqual([])
  })
})

describe('parseRecCsv', () => {
  it('parses rows, skips a header and blank lines', () => {
    const csv = [
      'symbol,date,buyLow,buyHigh,stopLoss,targetLow,targetHigh,months,alloc,rationale',
      '',
      'sbin,2026-12-30,790,820,740,900,950,9,6,Credit growth, improving asset quality',
      'LT.BO,2026-12-30,3550,3650,3350,4100,4300,12,8,"Order book at record high"',
    ].join('\r\n')
    const r = parseRecCsv(csv)
    expect(r.errors).toEqual([])
    expect(r.rows).toHaveLength(2)
    expect(r.rows[0].symbol).toBe('SBIN')
    expect(r.rows[0].rationale).toBe('Credit growth, improving asset quality')
    expect(r.rows[1].symbol).toBe('LT')
    expect(r.rows[1].exchange).toBe('BSE')
    expect(r.rows[1].rationale).toBe('Order book at record high')
  })

  it('reports bad rows with line numbers and keeps good rows', () => {
    const r = parseRecCsv(
      ['TCS,2026-12-12,3900,3950,3700,4300,4500,12,10,ok', 'INFY,2026-12-12,1,2', 'WIPRO,2026-12-12,500,480,400,600,650,6,5,bad'].join('\n'),
    )
    expect(r.rows).toHaveLength(1)
    expect(r.errors.map((e) => e.line)).toEqual([2, 3])
  })
})
