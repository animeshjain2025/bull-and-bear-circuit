import { describe, expect, it } from 'vitest'
import {
  addMonths,
  computePositions,
  deleteWouldOversell,
  hasOversell,
  previewTrade,
  validateTrade,
  recommendationStatus,
  type RecLevels,
  type Transaction,
} from './portfolio'

const tx = (
  id: string,
  symbol: string,
  type: 'BUY' | 'SELL',
  qty: number,
  price: number,
  fees: number,
  date: string,
): Transaction => ({ id, symbol, type, qty, price, fees, date })

describe('computePositions', () => {
  it('uses average cost including buy fees', () => {
    const { positions } = computePositions([
      tx('1', 'INFY', 'BUY', 40, 1715, 30, '2026-11-10'),
      tx('2', 'INFY', 'BUY', 20, 1730, 20, '2026-12-01'),
    ])
    expect(positions.INFY.qty).toBe(60)
    expect(positions.INFY.cost).toBeCloseTo(103250, 6)
    expect(positions.INFY.avg).toBeCloseTo(1720.8333, 3)
  })

  it('realizes P&L on a partial sell against average cost', () => {
    const { positions, closed } = computePositions([
      tx('1', 'INFY', 'BUY', 40, 1715, 30, '2026-11-10'),
      tx('2', 'INFY', 'BUY', 20, 1730, 20, '2026-12-01'),
      tx('3', 'INFY', 'SELL', 20, 1905, 0, '2026-12-20'),
    ])
    expect(closed).toHaveLength(1)
    expect(closed[0].pnl).toBeCloseTo(3683.333, 2)
    expect(positions.INFY.qty).toBe(40)
    expect(positions.INFY.avg).toBeCloseTo(1720.8333, 3) // average cost is unchanged by a sell
    expect(positions.INFY.realized).toBeCloseTo(3683.333, 2)
  })

  it('deducts sell fees and resets the cycle after a full exit', () => {
    const { positions, closed } = computePositions([
      tx('1', 'WIPRO', 'BUY', 50, 480, 20, '2026-08-10'),
      tx('2', 'WIPRO', 'SELL', 50, 520, 40, '2026-12-02'),
      tx('3', 'WIPRO', 'BUY', 10, 500, 0, '2026-12-10'),
    ])
    expect(closed[0].pnl).toBeCloseTo(1940, 6) // 25,960 - 24,020
    expect(closed[0].days).toBe(114)
    expect(positions.WIPRO.qty).toBe(10)
    expect(positions.WIPRO.firstBuyDate).toBe('2026-12-10')
  })

  it('replays by date, not insertion order', () => {
    const { positions } = computePositions([
      tx('2', 'TCS', 'SELL', 5, 4000, 0, '2026-12-20'),
      tx('1', 'TCS', 'BUY', 10, 3900, 0, '2026-12-14'),
    ])
    expect(positions.TCS.qty).toBe(5)
    expect(positions.TCS.oversold).toBe(false)
  })

  it('flags a sell larger than the shares held', () => {
    const txs = [tx('1', 'TCS', 'BUY', 10, 3900, 0, '2026-12-14'), tx('2', 'TCS', 'SELL', 11, 4000, 0, '2026-12-20')]
    expect(hasOversell(txs)).toBe(true)
    expect(hasOversell(txs.slice(0, 1))).toBe(false)
  })

  it('flags oversell when deleting a buy would orphan a later sell', () => {
    const txs = [tx('1', 'TCS', 'BUY', 10, 3900, 0, '2026-12-14'), tx('2', 'TCS', 'SELL', 10, 4000, 0, '2026-12-20')]
    expect(hasOversell(txs.filter((t) => t.id !== '1'))).toBe(true)
  })
})

describe('recommendationStatus', () => {
  const rec: RecLevels = {
    buyLow: 1240,
    buyHigh: 1295,
    stopLoss: 1180,
    targetLow: 1420,
    targetHigh: 1480,
    recDate: '2026-12-28',
    holdingMonths: 12,
    decision: 'pending',
  }
  const ctx = { price: 1288, held: false, hadPosition: false, today: '2026-12-31', nearStopPct: 3 }

  it('detects the buy zone', () => expect(recommendationStatus(rec, ctx)).toBe('buy_zone'))
  it('watches when above the zone', () =>
    expect(recommendationStatus(rec, { ...ctx, price: 1350 })).toBe('watching'))
  it('flags near stop when not held', () =>
    expect(recommendationStatus(rec, { ...ctx, price: 1200 })).toBe('near_stop'))
  it('flags target for a held position', () =>
    expect(recommendationStatus(rec, { ...ctx, price: 1430, held: true, hadPosition: true })).toBe('target_hit'))
  it('flags stop hit for a held position', () =>
    expect(recommendationStatus(rec, { ...ctx, price: 1170, held: true, hadPosition: true })).toBe('stop_hit'))
  it('marks skipped as dismissed', () =>
    expect(recommendationStatus({ ...rec, decision: 'skipped' }, ctx)).toBe('dismissed'))
  it('marks lapsed holding period as expired', () =>
    expect(recommendationStatus({ ...rec, recDate: '2025-01-01', holdingMonths: 6 }, ctx)).toBe('expired'))
  it('marks fully exited taken recs as closed', () =>
    expect(recommendationStatus({ ...rec, decision: 'taken' }, { ...ctx, hadPosition: true })).toBe('closed'))
})

describe('addMonths', () => {
  it('adds calendar months', () => expect(addMonths('2026-10-06', 3)).toBe('2027-01-06'))
})

describe('validateTrade', () => {
  const ok = { symbol: 'INFY', type: 'BUY' as const, qty: 10, price: 100, fees: 0, date: '2026-12-01' }
  it('accepts a valid trade', () => expect(validateTrade(ok, '2026-12-31')).toEqual([]))
  it('rejects zero/fractional qty, bad price, future date', () => {
    expect(validateTrade({ ...ok, qty: 0 }, '2026-12-31').length).toBe(1)
    expect(validateTrade({ ...ok, qty: 1.5 }, '2026-12-31').length).toBe(1)
    expect(validateTrade({ ...ok, price: 0 }, '2026-12-31').length).toBe(1)
    expect(validateTrade({ ...ok, date: '2027-01-05' }, '2026-12-31').length).toBe(1)
  })
})

describe('previewTrade', () => {
  const ledger = [tx('1', 'INFY', 'BUY', 40, 1000, 0, '2026-11-01')]
  it('previews a buy: new quantity and average cost', () => {
    const p = previewTrade(ledger, tx('', 'INFY', 'BUY', 20, 1150, 0, '2026-12-01'))
    expect(p.after?.qty).toBe(60)
    expect(p.after?.avg).toBeCloseTo(1050)
    expect(p.realized).toBeNull()
  })
  it('previews a sell: realized P&L against average cost', () => {
    const p = previewTrade(ledger, tx('', 'INFY', 'SELL', 10, 1200, 0, '2026-12-01'))
    expect(p.realized?.pnl).toBeCloseTo(2000)
    expect(p.realized?.pct).toBeCloseTo(20)
    expect(p.after?.qty).toBe(30)
  })
  it('flags a sell larger than the holding', () => {
    expect(previewTrade(ledger, tx('', 'INFY', 'SELL', 50, 1200, 0, '2026-12-01')).oversell).toBe(true)
  })
  it('ignores the trade being edited', () => {
    const p = previewTrade(ledger, tx('1', 'INFY', 'BUY', 10, 1000, 0, '2026-11-01'), '1')
    expect(p.after?.qty).toBe(10)
  })
})

describe('deleteWouldOversell', () => {
  const ledger = [tx('1', 'INFY', 'BUY', 40, 1000, 0, '2026-11-01'), tx('2', 'INFY', 'SELL', 30, 1100, 0, '2026-12-01')]
  it('blocks deleting a buy that a later sell depends on', () => expect(deleteWouldOversell(ledger, '1')).toBe(true))
  it('allows deleting the sell', () => expect(deleteWouldOversell(ledger, '2')).toBe(false))
})
