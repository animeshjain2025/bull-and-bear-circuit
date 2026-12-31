// Recommendation types, validation, Firestore mapping and CSV parsing. Pure (no React / Firebase) so it is unit-tested.
import type { RecDecision } from './portfolio'

export type Exchange = 'NSE' | 'BSE'

export interface RecInput {
  symbol: string
  exchange: Exchange
  companyName: string
  recDate: string // YYYY-MM-DD
  buyLow: number
  buyHigh: number
  stopLoss: number
  targetLow: number
  targetHigh: number
  holdingMonths: number
  allocationPct: number
  rationale: string
}

export interface Recommendation extends RecInput {
  id: string
  decision: RecDecision
  notes: string
}

export const SYMBOL_RE = /^[A-Z0-9&-]{1,20}$/

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** Returns human-readable problems; empty array means valid. NaN numbers are treated as missing. */
export function validateRec(r: RecInput): string[] {
  const e: string[] = []
  if (!SYMBOL_RE.test(r.symbol)) e.push('Symbol must be 1–20 letters/digits (e.g. RELIANCE).')
  if (!isValidDate(r.recDate)) e.push('Recommendation date is invalid.')
  const nums: [string, number][] = [
    ['Buy low', r.buyLow],
    ['Buy high', r.buyHigh],
    ['Stop loss', r.stopLoss],
    ['Sell low', r.targetLow],
    ['Sell high', r.targetHigh],
  ]
  const missing = nums.filter(([, v]) => !Number.isFinite(v) || v <= 0).map(([n]) => n)
  if (missing.length) e.push(`${missing.join(', ')} must be a positive number.`)
  else {
    if (!(r.stopLoss < r.buyLow)) e.push('Stop loss must be below the buy range.')
    if (r.buyLow > r.buyHigh) e.push('Buy low must not exceed buy high.')
    if (!(r.buyHigh < r.targetLow)) e.push('Sell range must be above the buy range.')
    if (r.targetLow > r.targetHigh) e.push('Sell low must not exceed sell high.')
  }
  if (!Number.isInteger(r.holdingMonths) || r.holdingMonths < 1) e.push('Holding period must be a whole number of months (≥ 1).')
  if (!Number.isFinite(r.allocationPct) || r.allocationPct < 0 || r.allocationPct > 100)
    e.push('Allocation % must be between 0 and 100.')
  return e
}

// ---------- Firestore mapping ----------

export function recFromDoc(id: string, d: Record<string, unknown>): Recommendation {
  return {
    id,
    symbol: String(d.symbol),
    exchange: d.exchange === 'BSE' ? 'BSE' : 'NSE',
    companyName: (d.companyName as string | undefined) ?? '',
    recDate: String(d.recDate),
    buyLow: Number(d.buyLow),
    buyHigh: Number(d.buyHigh),
    stopLoss: Number(d.stopLoss),
    targetLow: Number(d.targetLow),
    targetHigh: Number(d.targetHigh),
    holdingMonths: Number(d.holdingMonths),
    allocationPct: Number(d.allocationPct),
    rationale: (d.rationale as string | undefined) ?? '',
    decision: (d.decision as RecDecision | undefined) ?? 'pending',
    notes: (d.notes as string | undefined) ?? '',
  }
}

/** Plain object for Firestore (no undefined values). */
export function recToDoc(r: RecInput): Record<string, unknown> {
  return {
    symbol: r.symbol,
    exchange: r.exchange,
    companyName: r.companyName,
    recDate: r.recDate,
    buyLow: r.buyLow,
    buyHigh: r.buyHigh,
    stopLoss: r.stopLoss,
    targetLow: r.targetLow,
    targetHigh: r.targetHigh,
    holdingMonths: r.holdingMonths,
    allocationPct: r.allocationPct,
    rationale: r.rationale,
  }
}

// ---------- CSV import ----------
// Columns: symbol, date, buyLow, buyHigh, stopLoss, targetLow, targetHigh, months, alloc%, rationale
// A header row is optional. The rationale may contain commas (everything after column 9) and be wrapped in quotes.

export interface CsvResult {
  rows: RecInput[]
  errors: { line: number; message: string }[]
}

export function parseRecCsv(text: string): CsvResult {
  const rows: RecInput[] = []
  const errors: CsvResult['errors'] = []
  const lines = text.split(/\r?\n/)
  lines.forEach((raw, idx) => {
    const line = raw.trim()
    if (!line) return
    const cells = line.split(',').map((c) => c.trim())
    if (idx === 0 || rows.length + errors.length === 0) {
      if (cells[0].toLowerCase() === 'symbol') return // header
    }
    if (cells.length < 9) {
      errors.push({ line: idx + 1, message: 'Expected at least 9 columns.' })
      return
    }
    let symbol = cells[0].toUpperCase()
    let exchange: Exchange = 'NSE'
    if (symbol.endsWith('.NS')) symbol = symbol.slice(0, -3)
    else if (symbol.endsWith('.BO')) {
      symbol = symbol.slice(0, -3)
      exchange = 'BSE'
    }
    const rationale = line.split(',').slice(9).join(',').trim().replace(/^"(.*)"$/, '$1').trim()
    const rec: RecInput = {
      symbol,
      exchange,
      companyName: '',
      recDate: cells[1],
      buyLow: Number(cells[2]),
      buyHigh: Number(cells[3]),
      stopLoss: Number(cells[4]),
      targetLow: Number(cells[5]),
      targetHigh: Number(cells[6]),
      holdingMonths: Number(cells[7]),
      allocationPct: Number(cells[8]),
      rationale,
    }
    const problems = validateRec(rec)
    if (problems.length) errors.push({ line: idx + 1, message: problems.join(' ') })
    else rows.push(rec)
  })
  return { rows, errors }
}
