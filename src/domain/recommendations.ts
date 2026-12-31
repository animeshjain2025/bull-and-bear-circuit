// Recommendation types, validation, Firestore mapping and CSV parsing. Pure (no React / Firebase) so it is unit-tested.
// The PM does not always supply every level, so stop loss, targets, holding period and allocation are optional.
import type { RecDecision } from './portfolio'

export type Exchange = 'NSE' | 'BSE'

export interface RecInput {
  symbol: string
  exchange: Exchange
  companyName: string
  recDate: string // YYYY-MM-DD
  buyLow: number | null // a single suggested price is stored as buyLow === buyHigh
  buyHigh: number | null
  stopLoss: number | null
  targetLow: number | null
  targetHigh: number | null
  holdingText: string // as the PM wrote it, e.g. "10 to 14 Months", "Long Term"
  holdingMonths: number | null // numeric months used for expiry; null = open-ended
  allocationPct: number // 0 = not specified
  rationale: string
  decision?: RecDecision // only used when importing; defaults to 'pending'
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

const present = (v: number | null): v is number => v !== null

/** Returns human-readable problems; empty array means valid. null = "not provided"; NaN = "not a number". */
export function validateRec(r: RecInput): string[] {
  const e: string[] = []
  if (!SYMBOL_RE.test(r.symbol)) e.push('Symbol must be 1–20 letters/digits (e.g. RELIANCE).')
  if (!isValidDate(r.recDate)) e.push('Recommendation date is invalid.')

  const levels: [string, number | null][] = [
    ['Buy low', r.buyLow],
    ['Buy high', r.buyHigh],
    ['Stop loss', r.stopLoss],
    ['Sell low', r.targetLow],
    ['Sell high', r.targetHigh],
  ]
  const bad = levels.filter(([, v]) => v !== null && (!Number.isFinite(v) || v <= 0)).map(([n]) => n)
  if (bad.length) {
    e.push(`${bad.join(', ')} must be a positive number (or left blank).`)
  } else {
    if (present(r.buyLow) !== present(r.buyHigh)) e.push('Enter both buy low and buy high (or neither).')
    if (present(r.targetLow) !== present(r.targetHigh)) e.push('Enter both sell low and sell high (or neither).')
    if (present(r.buyLow) && present(r.buyHigh) && r.buyLow > r.buyHigh) e.push('Buy low must not exceed buy high.')
    if (present(r.targetLow) && present(r.targetHigh) && r.targetLow > r.targetHigh) e.push('Sell low must not exceed sell high.')
    if (present(r.stopLoss) && present(r.buyLow) && !(r.stopLoss < r.buyLow)) e.push('Stop loss must be below the buy range.')
    if (present(r.buyHigh) && present(r.targetLow) && !(r.buyHigh < r.targetLow)) e.push('Sell range must be above the buy range.')
  }
  if (r.holdingMonths !== null && (!Number.isInteger(r.holdingMonths) || r.holdingMonths < 1))
    e.push('Holding months must be a whole number (≥ 1) or blank.')
  if (!Number.isFinite(r.allocationPct) || r.allocationPct < 0 || r.allocationPct > 100)
    e.push('Allocation % must be between 0 and 100.')
  return e
}

// ---------- Firestore mapping ----------

const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v))

export function recFromDoc(id: string, d: Record<string, unknown>): Recommendation {
  const months = numOrNull(d.holdingMonths)
  return {
    id,
    symbol: String(d.symbol),
    exchange: d.exchange === 'BSE' ? 'BSE' : 'NSE',
    companyName: (d.companyName as string | undefined) ?? '',
    recDate: String(d.recDate),
    buyLow: numOrNull(d.buyLow),
    buyHigh: numOrNull(d.buyHigh),
    stopLoss: numOrNull(d.stopLoss),
    targetLow: numOrNull(d.targetLow),
    targetHigh: numOrNull(d.targetHigh),
    holdingText: (d.holdingText as string | undefined) ?? (months !== null ? `${months} months` : ''),
    holdingMonths: months,
    allocationPct: Number(d.allocationPct ?? 0),
    rationale: (d.rationale as string | undefined) ?? '',
    decision: (d.decision as RecDecision | undefined) ?? 'pending',
    notes: (d.notes as string | undefined) ?? '',
  }
}

/** Plain object for Firestore (no undefined values; null is allowed). Decision is handled by the caller. */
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
    holdingText: r.holdingText,
    holdingMonths: r.holdingMonths,
    allocationPct: r.allocationPct,
    rationale: r.rationale,
  }
}

// ---------- CSV import ----------
// A header row is required; columns can be in any order and unknown columns are ignored.
//   symbol, date            (required)
//   name, exchange (NSE|BSE), rationale
//   buy (single price => buyLow = buyHigh)   or   buyLow + buyHigh
//   stopLoss, targetLow, targetHigh
//   holdingPeriod (text), months (number), allocPct (percent, e.g. 2.5), decision (pending|taken|skipped)
// Blank cells mean "not provided".

/** Minimal RFC-4180 style parser: quoted fields, "" escapes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endRow = () => {
    row.push(cell)
    cell = ''
    if (row.some((c) => c.trim() !== '')) rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') endRow()
    else if (ch !== '\r') cell += ch
  }
  endRow()
  return rows
}

export interface CsvResult {
  rows: RecInput[]
  errors: { line: number; message: string }[]
}

const ALIASES: Record<string, string[]> = {
  symbol: ['symbol', 'ticker'],
  name: ['name', 'company', 'companyname'],
  date: ['date', 'recdate', 'recommendationdate'],
  exchange: ['exchange'],
  buy: ['buy', 'buyprice', 'suggestedbuyprice'],
  buyLow: ['buylow'],
  buyHigh: ['buyhigh'],
  stopLoss: ['stoploss', 'stop', 'sl'],
  targetLow: ['targetlow'],
  targetHigh: ['targethigh'],
  holdingPeriod: ['holdingperiod', 'holding'],
  months: ['months', 'holdingmonths'],
  allocPct: ['alloc', 'allocpct', 'allocation', 'allocationpct'],
  decision: ['decision'],
  rationale: ['rationale', 'notes'],
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '')

function numCell(s: string | undefined): number | null {
  const t = (s ?? '').replace(/[₹,\s]/g, '')
  if (t === '') return null
  return Number(t) // NaN if not numeric -> reported by validateRec
}

export function parseRecCsv(text: string): CsvResult {
  const rows: RecInput[] = []
  const errors: CsvResult['errors'] = []
  const table = parseCsv(text)
  if (table.length === 0) return { rows, errors }

  const header = table[0].map(norm)
  const col: Record<string, number> = {}
  for (const [key, names] of Object.entries(ALIASES)) {
    const i = header.findIndex((h) => names.includes(h))
    if (i >= 0) col[key] = i
  }
  if (col.symbol === undefined || col.date === undefined) {
    errors.push({ line: 1, message: 'The first row must be a header containing at least "symbol" and "date" columns.' })
    return { rows, errors }
  }
  const get = (r: string[], key: string): string => (col[key] === undefined ? '' : (r[col[key]] ?? '').trim())

  table.slice(1).forEach((r, idx) => {
    const line = idx + 2
    let symbol = get(r, 'symbol').toUpperCase()
    let exchange: Exchange = get(r, 'exchange').toUpperCase() === 'BSE' ? 'BSE' : 'NSE'
    if (symbol.endsWith('.NS')) symbol = symbol.slice(0, -3)
    else if (symbol.endsWith('.BO')) {
      symbol = symbol.slice(0, -3)
      exchange = 'BSE'
    }
    const single = numCell(get(r, 'buy'))
    const decisionRaw = get(r, 'decision').toLowerCase()
    const decision = (decisionRaw === '' ? 'pending' : decisionRaw) as RecDecision
    const alloc = numCell(get(r, 'allocPct'))
    const rec: RecInput = {
      symbol,
      exchange,
      companyName: get(r, 'name'),
      recDate: get(r, 'date'),
      buyLow: numCell(get(r, 'buyLow')) ?? single,
      buyHigh: numCell(get(r, 'buyHigh')) ?? single,
      stopLoss: numCell(get(r, 'stopLoss')),
      targetLow: numCell(get(r, 'targetLow')),
      targetHigh: numCell(get(r, 'targetHigh')),
      holdingText: get(r, 'holdingPeriod'),
      holdingMonths: numCell(get(r, 'months')),
      allocationPct: alloc ?? 0,
      rationale: get(r, 'rationale'),
      decision,
    }
    const problems = validateRec(rec)
    if (!['pending', 'taken', 'skipped'].includes(decision)) problems.push('Decision must be pending, taken or skipped.')
    if (problems.length) errors.push({ line, message: problems.join(' ') })
    else rows.push(rec)
  })
  return { rows, errors }
}
