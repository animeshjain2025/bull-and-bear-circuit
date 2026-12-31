// Bulk-update the sell range (target low/high) of EXISTING recommendations from a small CSV.
// Pure: no React, no Firebase.
import { parseCsv, validateRec, type Recommendation } from './recommendations'

export interface TargetRow {
  line: number
  symbol: string
  date: string | null // optional; when present it must match the recommendation's date
  targetLow: number
  targetHigh: number
}

export interface TargetParse {
  rows: TargetRow[]
  errors: { line: number; message: string }[]
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '')
const num = (s: string | undefined): number | null => {
  const t = (s ?? '').replace(/[₹,\s]/g, '')
  return t === '' ? null : Number(t)
}

/** Header row required: symbol, targetLow, targetHigh (date optional). */
export function parseTargetsCsv(text: string): TargetParse {
  const rows: TargetRow[] = []
  const errors: TargetParse['errors'] = []
  const table = parseCsv(text)
  if (table.length === 0) return { rows, errors }

  const header = table[0].map(norm)
  const idx = (names: string[]) => header.findIndex((h) => names.includes(h))
  const cs = idx(['symbol', 'ticker'])
  const cd = idx(['date', 'recdate', 'recommendationdate'])
  const cl = idx(['targetlow'])
  const ch = idx(['targethigh'])
  if (cs < 0 || cl < 0 || ch < 0) {
    errors.push({ line: 1, message: 'The first row must be a header with "symbol", "targetLow" and "targetHigh" columns ("date" is optional).' })
    return { rows, errors }
  }

  table.slice(1).forEach((r, i) => {
    const line = i + 2
    let symbol = (r[cs] ?? '').trim().toUpperCase()
    if (symbol.endsWith('.NS') || symbol.endsWith('.BO')) symbol = symbol.slice(0, -3)
    const date = cd >= 0 ? (r[cd] ?? '').trim() : ''
    let low = num(r[cl])
    let high = num(r[ch])
    if (!symbol) return void errors.push({ line, message: 'Symbol is missing.' })
    if (low === null && high === null) return void errors.push({ line, message: `${symbol}: no target given.` })
    low = low ?? high // a single price is a range of exactly that price
    high = high ?? low
    if (low === null || high === null || Number.isNaN(low) || Number.isNaN(high) || low <= 0 || high <= 0)
      return void errors.push({ line, message: `${symbol}: targets must be numbers greater than 0.` })
    if (low > high) return void errors.push({ line, message: `${symbol}: target low is above target high.` })
    rows.push({ line, symbol, date: date || null, targetLow: low, targetHigh: high })
  })
  return { rows, errors }
}

export interface TargetUpdate {
  recId: string
  symbol: string
  targetLow: number
  targetHigh: number
}

export interface TargetMatch {
  updates: TargetUpdate[]
  problems: { line: number; message: string }[]
}

/** Matches each row to exactly one recommendation (by symbol, and date when given). */
export function matchTargets(rows: TargetRow[], recs: Recommendation[]): TargetMatch {
  const updates: TargetUpdate[] = []
  const problems: TargetMatch['problems'] = []
  const used = new Set<string>()
  for (const row of rows) {
    const candidates = recs.filter((r) => r.symbol === row.symbol && (row.date === null || r.recDate === row.date))
    if (candidates.length === 0) {
      problems.push({ line: row.line, message: `${row.symbol}${row.date ? ' on ' + row.date : ''}: no matching recommendation.` })
      continue
    }
    if (candidates.length > 1) {
      problems.push({ line: row.line, message: `${row.symbol}: ${candidates.length} recommendations match — add a date column to pick one.` })
      continue
    }
    const rec = candidates[0]
    if (used.has(rec.id)) {
      problems.push({ line: row.line, message: `${row.symbol}: listed more than once.` })
      continue
    }
    const bad = validateRec({ ...rec, targetLow: row.targetLow, targetHigh: row.targetHigh })
    if (bad.length) {
      problems.push({ line: row.line, message: `${row.symbol}: ${bad[0]}` })
      continue
    }
    used.add(rec.id)
    updates.push({ recId: rec.id, symbol: rec.symbol, targetLow: row.targetLow, targetHigh: row.targetHigh })
  }
  return { updates, problems }
}
