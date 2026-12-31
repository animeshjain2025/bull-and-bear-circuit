// Pure portfolio maths — no React, no Firebase. Mirrors positions()/status() in prototype/index.html.
// Cost method: average cost. Buy fees are added to cost; sell fees are deducted from proceeds.

export type TxType = 'BUY' | 'SELL'

export interface Transaction {
  id: string
  symbol: string
  type: TxType
  qty: number
  price: number
  fees: number
  date: string // YYYY-MM-DD
  recId?: string | null
  notes?: string
}

export interface Position {
  symbol: string
  qty: number
  cost: number // total cost basis of shares still held
  avg: number // average cost per share
  realized: number // cumulative realized P&L
  firstBuyDate: string | null // start of the current holding cycle
  oversold: boolean // a SELL exceeded the shares held on that date (invalid ledger)
}

export interface ClosedTrade {
  txId: string
  symbol: string
  buyDate: string
  sellDate: string
  qty: number
  avgBuy: number
  avgSell: number
  pnl: number
  pct: number // pnl / cost
  days: number
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000)
}

export function addMonths(date: string, months: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCMonth(d.getUTCMonth() + months)
  return d.toISOString().slice(0, 10)
}

/** Replays the ledger in date order (stable for same-day entries). */
export function computePositions(txs: Transaction[]): {
  positions: Record<string, Position>
  closed: ClosedTrade[]
} {
  const positions: Record<string, Position> = {}
  const closed: ClosedTrade[] = []
  const ordered = txs
    .map((t, i) => ({ t, i }))
    .sort((a, b) => a.t.date.localeCompare(b.t.date) || a.i - b.i)
    .map((x) => x.t)

  for (const t of ordered) {
    const p =
      positions[t.symbol] ??
      (positions[t.symbol] = {
        symbol: t.symbol,
        qty: 0,
        cost: 0,
        avg: 0,
        realized: 0,
        firstBuyDate: null,
        oversold: false,
      })

    if (t.type === 'BUY') {
      if (p.qty === 0) p.firstBuyDate = t.date
      p.cost += t.qty * t.price + t.fees
      p.qty += t.qty
    } else {
      if (t.qty > p.qty + 1e-9) {
        p.oversold = true
        continue
      }
      const avg = p.cost / p.qty
      const pnl = t.qty * t.price - t.fees - avg * t.qty
      closed.push({
        txId: t.id,
        symbol: t.symbol,
        buyDate: p.firstBuyDate ?? t.date,
        sellDate: t.date,
        qty: t.qty,
        avgBuy: avg,
        avgSell: t.price,
        pnl,
        pct: pnl / (avg * t.qty),
        days: daysBetween(p.firstBuyDate ?? t.date, t.date),
      })
      p.cost -= avg * t.qty
      p.qty -= t.qty
      p.realized += pnl
      if (p.qty < 1e-9) {
        p.qty = 0
        p.cost = 0
      }
    }
  }
  for (const p of Object.values(positions)) p.avg = p.qty > 0 ? p.cost / p.qty : 0
  return { positions, closed }
}

export function hasOversell(txs: Transaction[]): boolean {
  return Object.values(computePositions(txs).positions).some((p) => p.oversold)
}

// ---------- trade validation & preview ----------

export interface TradeInput {
  symbol: string
  type: TxType
  qty: number
  price: number
  fees: number
  date: string
}

/** Field-level checks for a trade the investor is entering (does not look at the rest of the ledger). */
export function validateTrade(t: TradeInput, today: string): string[] {
  const errs: string[] = []
  if (!t.symbol.trim()) errs.push('Stock symbol is required.')
  if (!(t.qty > 0) || !Number.isInteger(t.qty)) errs.push('Quantity must be a whole number greater than 0.')
  if (!(t.price > 0)) errs.push('Price must be greater than 0.')
  if (!(t.fees >= 0) || Number.isNaN(t.fees)) errs.push('Fees cannot be negative.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) errs.push('Trade date is required.')
  else if (t.date > today) errs.push('Trade date cannot be in the future.')
  return errs
}

export interface TradePreview {
  before: Position | undefined
  after: Position | undefined
  /** Realized P&L of this trade when it is a SELL (₹ and % of cost); null for a BUY. */
  realized: { pnl: number; pct: number } | null
  /** Saving would leave the ledger invalid (a SELL larger than the shares held on its date). */
  oversell: boolean
}

const DRAFT_ID = '__draft__'

/** What the ledger looks like for the symbol with `draft` added (or replacing `replaceId`). */
export function previewTrade(existing: Transaction[], draft: Transaction, replaceId?: string): TradePreview {
  const others = existing.filter((t) => t.id !== replaceId)
  const before = computePositions(others).positions[draft.symbol]
  const next = computePositions([...others, { ...draft, id: DRAFT_ID }])
  const alreadyBad = hasOversell(others)
  const hit = next.closed.find((c) => c.txId === DRAFT_ID)
  return {
    before,
    after: next.positions[draft.symbol],
    realized: hit ? { pnl: hit.pnl, pct: hit.pct * 100 } : null,
    oversell: !alreadyBad && next.positions[draft.symbol]?.oversold === true,
  }
}

/** Deleting a BUY can orphan a later SELL. Returns true if removing `id` would make the ledger invalid. */
export function deleteWouldOversell(txs: Transaction[], id: string): boolean {
  if (hasOversell(txs)) return false
  return hasOversell(txs.filter((t) => t.id !== id))
}

// ---------- recommendation status ----------

export type RecDecision = 'pending' | 'taken' | 'skipped'

export interface RecLevels {
  // Any level may be missing (the PM does not always give a range, stop loss or targets).
  buyLow: number | null
  buyHigh: number | null
  stopLoss: number | null
  targetLow: number | null
  targetHigh: number | null
  recDate: string
  holdingMonths: number | null // null = no fixed period (e.g. "Long term"): never expires
  decision: RecDecision
}

export type RecStatusKey =
  | 'stop_hit'
  | 'target_hit'
  | 'near_stop'
  | 'bought'
  | 'closed'
  | 'dismissed'
  | 'expired'
  | 'below_stop'
  | 'buy_zone'
  | 'watching'

export interface StatusContext {
  price: number
  held: boolean
  hadPosition: boolean // has any ledger history for the symbol
  today: string
  nearStopPct: number
}

export function recommendationStatus(r: RecLevels, c: StatusContext): RecStatusKey {
  const sl = r.stopLoss
  const nearStop = sl !== null && c.price <= sl * (1 + c.nearStopPct / 100)
  if (c.held) {
    if (sl !== null && c.price <= sl) return 'stop_hit'
    if (r.targetLow !== null && c.price >= r.targetLow) return 'target_hit'
    if (nearStop) return 'near_stop'
    return 'bought'
  }
  if (c.hadPosition && r.decision === 'taken') return 'closed'
  if (r.decision === 'skipped') return 'dismissed'
  if (r.holdingMonths !== null && addMonths(r.recDate, r.holdingMonths) < c.today) return 'expired'
  if (sl !== null && c.price <= sl) return 'below_stop'
  if (r.buyLow !== null && r.buyHigh !== null && c.price >= r.buyLow && c.price <= r.buyHigh) return 'buy_zone'
  if (nearStop) return 'near_stop'
  return 'watching'
}
