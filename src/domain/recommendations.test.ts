import { describe, expect, it } from 'vitest'
import { parseCsv, parseRecCsv, validateRec, type RecInput } from './recommendations'
import { recommendationStatus, type RecLevels } from './portfolio'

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
  holdingText: '12 months',
  holdingMonths: 12,
  allocationPct: 10,
  rationale: 'x',
}

describe('validateRec', () => {
  it('accepts a fully specified recommendation', () => expect(validateRec(good)).toEqual([]))

  it('accepts a bare minimum (symbol + date only)', () =>
    expect(
      validateRec({ ...good, buyLow: null, buyHigh: null, stopLoss: null, targetLow: null, targetHigh: null, holdingMonths: null, holdingText: '', allocationPct: 0 }),
    ).toEqual([]))

  it('accepts a single suggested price (low === high) with no stop or targets', () =>
    expect(validateRec({ ...good, buyLow: 538, buyHigh: 538, stopLoss: null, targetLow: null, targetHigh: null })).toEqual([]))

  it('requires stop loss below the buy range when both are given', () =>
    expect(validateRec({ ...good, stopLoss: 3950 }).join(' ')).toMatch(/Stop loss must be below/))

  it('requires the sell range above the buy range when both are given', () =>
    expect(validateRec({ ...good, targetLow: 3940 }).join(' ')).toMatch(/Sell range must be above/))

  it('rejects low > high and half-filled ranges', () => {
    expect(validateRec({ ...good, buyLow: 3960 }).join(' ')).toMatch(/Buy low must not exceed/)
    expect(validateRec({ ...good, buyHigh: null }).join(' ')).toMatch(/both buy low and buy high/)
    expect(validateRec({ ...good, targetHigh: null }).join(' ')).toMatch(/both sell low and sell high/)
  })

  it('rejects non-numeric and non-positive levels', () => {
    expect(validateRec({ ...good, stopLoss: NaN }).join(' ')).toMatch(/Stop loss must be a positive number/)
    expect(validateRec({ ...good, buyLow: 0, buyHigh: 0 }).join(' ')).toMatch(/positive number/)
  })

  it('checks symbol, date, months and allocation', () => {
    expect(validateRec({ ...good, symbol: 'tcs!' })).not.toEqual([])
    expect(validateRec({ ...good, recDate: '2026-02-30' })).not.toEqual([])
    expect(validateRec({ ...good, holdingMonths: 0 })).not.toEqual([])
    expect(validateRec({ ...good, allocationPct: 120 })).not.toEqual([])
  })
})

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, embedded commas/newlines and CRLF', () => {
    const t = parseCsv('a,b,c\r\n1,"x, y","say ""hi"""\r\n"multi\nline",2,3\r\n\r\n')
    expect(t).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['multi\nline', '2', '3'],
    ])
  })
})

describe('parseRecCsv', () => {
  const header = 'symbol,name,date,exchange,buy,stopLoss,holdingPeriod,months,allocPct,decision,rationale'

  it('maps a single buy price to a zone of exactly that price and keeps optional blanks as null', () => {
    const r = parseRecCsv([header, 'TI,Tilaknagar Industries,2026-11-27,NSE,538,300,10 to 14 Months,14,3,pending,'].join('\n'))
    expect(r.errors).toEqual([])
    expect(r.rows[0]).toMatchObject({
      symbol: 'TI',
      buyLow: 538,
      buyHigh: 538,
      stopLoss: 300,
      targetLow: null,
      targetHigh: null,
      holdingText: '10 to 14 Months',
      holdingMonths: 14,
      allocationPct: 3,
      decision: 'pending',
    })
  })

  it('accepts rows with no buy price, stop loss, holding or allocation (IPO / ETF rows)', () => {
    const r = parseRecCsv([header, 'CARLSBERG,Carlsberg India (IPO),2026-12-17,NSE,,,,,,pending,', 'GOLDBEES,Gold BeES,2026-10-06,NSE,117,,,,,skipped,'].join('\n'))
    expect(r.errors).toEqual([])
    expect(r.rows[0]).toMatchObject({ buyLow: null, buyHigh: null, stopLoss: null, holdingMonths: null, allocationPct: 0 })
    expect(r.rows[1]).toMatchObject({ buyLow: 117, stopLoss: null, decision: 'skipped' })
  })

  it('uses buyLow/buyHigh when given, supports .BO suffix, any column order, and quoted rationale', () => {
    const r = parseRecCsv('date,rationale,buyHigh,buyLow,stopLoss,targetLow,targetHigh,symbol\n2026-12-30,"Order book, record high",3650,3550,3350,4100,4300,LT.BO')
    expect(r.errors).toEqual([])
    expect(r.rows[0]).toMatchObject({ symbol: 'LT', exchange: 'BSE', buyLow: 3550, buyHigh: 3650, targetHigh: 4300, rationale: 'Order book, record high' })
  })

  it('reports bad rows with line numbers and keeps good rows', () => {
    const r = parseRecCsv([header, 'TCS,,2026-12-12,NSE,3900,3700,,,,pending,', 'INFY,,2026-13-45,NSE,100,90,,,,pending,', 'WIPRO,,2026-12-12,NSE,500,600,,,,pending,', 'ITC,,2026-12-12,NSE,abc,,,,,pending,'].join('\n'))
    expect(r.rows).toHaveLength(1)
    expect(r.errors.map((e) => e.line)).toEqual([3, 4, 5])
  })

  it('requires a header with symbol and date', () => {
    const r = parseRecCsv('TCS,2026-12-12,3900')
    expect(r.rows).toEqual([])
    expect(r.errors[0].message).toMatch(/header/)
  })

  it('rejects an unknown decision value', () => {
    const r = parseRecCsv([header, 'TCS,,2026-12-12,NSE,3900,3700,,,,maybe,'].join('\n'))
    expect(r.rows).toEqual([])
    expect(r.errors[0].message).toMatch(/Decision/)
  })
})

describe('recommendationStatus with optional levels', () => {
  const base: RecLevels = {
    buyLow: 538,
    buyHigh: 538,
    stopLoss: null,
    targetLow: null,
    targetHigh: null,
    recDate: '2026-11-27',
    holdingMonths: null,
    decision: 'pending',
  }
  const ctx = { price: 600, held: false, hadPosition: false, today: '2026-12-31', nearStopPct: 3 }

  it('is just "watching" with only a buy price above the market', () => expect(recommendationStatus(base, ctx)).toBe('watching'))
  it('is in the buy zone only at the exact price', () => expect(recommendationStatus(base, { ...ctx, price: 538 })).toBe('buy_zone'))
  it('never expires without a holding period', () =>
    expect(recommendationStatus({ ...base, recDate: '2020-01-01' }, ctx)).toBe('watching'))
  it('does not flag stop/target for a held position without them', () =>
    expect(recommendationStatus(base, { ...ctx, held: true, hadPosition: true })).toBe('bought'))
  it('handles a recommendation with no price levels at all', () =>
    expect(recommendationStatus({ ...base, buyLow: null, buyHigh: null }, { ...ctx, price: NaN })).toBe('watching'))
})
