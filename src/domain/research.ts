// Research page maths and shapes. Pure: no React, no Firebase.
import { parseCsv } from './recommendations'
// The GitHub Action (scripts/fetch-research.mjs) stores raw figures in rupees in Firestore research/{symbol};
// everything derived (growth %, ROCE, PEG, ₹ crore, trimmed overview) is computed here so it can be unit-tested.

export const CRORE = 1e7 // Yahoo reports rupees; Indian results are quoted in ₹ crore

export type ResearchKind = 'equity' | 'financial' | 'etf' | 'unknown'

export interface QuarterRow {
  period: string // quarter end, YYYY-MM-DD
  revenue: number | null
  ebitda: number | null
  pat: number | null
}

export interface AnnualRow {
  period: string
  revenue: number | null
  ebitda: number | null
  ebit: number | null
  pat: number | null
  totalAssets: number | null
  currentLiabilities: number | null
  fcf: number | null
}

export interface NewsItem {
  title: string
  source: string
  url: string
  publishedAt: string | null
}

export interface ResearchDoc {
  symbol: string
  asOf: string
  kind: ResearchKind
  sector: string | null
  industry: string | null
  description: string
  quarters: QuarterRow[]
  annual: AnnualRow[]
  ratios: { pe: number | null; peg: number | null; roe: number | null; bookValue: number | null; fcf: number | null }
  news: NewsItem[]
  errors: string[]
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Builds a ResearchDoc from a raw Firestore document, tolerating missing or odd fields. */
export function researchFromDoc(d: Record<string, unknown>): ResearchDoc {
  const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : [])
  const ratios = (d.ratios ?? {}) as Record<string, unknown>
  const kind = str(d.kind)
  return {
    symbol: str(d.symbol),
    asOf: str(d.asOf),
    kind: kind === 'equity' || kind === 'financial' || kind === 'etf' ? kind : 'unknown',
    sector: str(d.sector) || null,
    industry: str(d.industry) || null,
    description: str(d.description),
    quarters: arr(d.quarters)
      .map((q) => ({ period: str(q.period), revenue: num(q.revenue), ebitda: num(q.ebitda), pat: num(q.pat) }))
      .filter((q) => q.period)
      .sort((a, b) => a.period.localeCompare(b.period)),
    annual: arr(d.annual)
      .map((a) => ({
        period: str(a.period),
        revenue: num(a.revenue),
        ebitda: num(a.ebitda),
        ebit: num(a.ebit),
        pat: num(a.pat),
        totalAssets: num(a.totalAssets),
        currentLiabilities: num(a.currentLiabilities),
        fcf: num(a.fcf),
      }))
      .filter((a) => a.period)
      .sort((a, b) => a.period.localeCompare(b.period)),
    ratios: { pe: num(ratios.pe), peg: num(ratios.peg), roe: num(ratios.roe), bookValue: num(ratios.bookValue), fcf: num(ratios.fcf) },
    news: arr(d.news)
      .map((n) => ({ title: str(n.title), source: str(n.source), url: str(n.url), publishedAt: str(n.publishedAt) || null }))
      .filter((n) => n.title && n.url),
    errors: Array.isArray(d.errors) ? (d.errors as unknown[]).map(String) : [],
  }
}

export const toCrore = (v: number | null): number | null => (v === null ? null : v / CRORE)

/** (new - old) / |old| × 100, or null when either side is missing or the base is zero. */
export function pctChange(newV: number | null, oldV: number | null): number | null {
  if (newV === null || oldV === null || oldV === 0) return null
  return ((newV - oldV) / Math.abs(oldV)) * 100
}

// A quarter is identified by its year and month only (quarter-end days differ: 30 vs 31).
const ym = (period: string): number => {
  const y = Number(period.slice(0, 4))
  const m = Number(period.slice(5, 7))
  return y * 12 + (m - 1)
}

export interface Growth {
  latest: QuarterRow | null
  previous: QuarterRow | null // three months earlier, if Yahoo has it
  yearAgo: QuarterRow | null // twelve months earlier, if Yahoo has it
  revenueQoQ: number | null
  revenueYoY: number | null
  patQoQ: number | null
  patYoY: number | null
}

/** Quarter-on-quarter and year-on-year change for revenue and profit, matched by calendar quarter (not array position). */
export function quarterGrowth(quarters: QuarterRow[]): Growth {
  const usable = quarters.filter((q) => q.revenue !== null || q.pat !== null)
  const latest = usable.length ? usable.reduce((a, b) => (b.period > a.period ? b : a)) : null
  if (!latest) return { latest: null, previous: null, yearAgo: null, revenueQoQ: null, revenueYoY: null, patQoQ: null, patYoY: null }
  const at = (months: number) => quarters.find((q) => ym(q.period) === ym(latest.period) - months) ?? null
  const previous = at(3)
  const yearAgo = at(12)
  return {
    latest,
    previous,
    yearAgo,
    revenueQoQ: pctChange(latest.revenue, previous?.revenue ?? null),
    revenueYoY: pctChange(latest.revenue, yearAgo?.revenue ?? null),
    patQoQ: pctChange(latest.pat, previous?.pat ?? null),
    patYoY: pctChange(latest.pat, yearAgo?.pat ?? null),
  }
}

/** ROCE % = EBIT ÷ (total assets − current liabilities) × 100, from the latest annual row that has all three. */
export function computeRoce(annual: AnnualRow[]): number | null {
  for (const a of [...annual].sort((x, y) => y.period.localeCompare(x.period))) {
    if (a.ebit !== null && a.totalAssets !== null && a.currentLiabilities !== null) {
      const capital = a.totalAssets - a.currentLiabilities
      return capital > 0 ? (a.ebit / capital) * 100 : null
    }
  }
  return null
}

/** PEG = PE ÷ profit growth %, using the last two annual profits. Only when both are positive and growth > 0. */
export function computePeg(pe: number | null, annual: AnnualRow[]): number | null {
  if (pe === null || pe <= 0) return null
  const rows = [...annual].filter((a) => a.pat !== null).sort((a, b) => a.period.localeCompare(b.period))
  if (rows.length < 2) return null
  const last = rows[rows.length - 1].pat as number
  const prev = rows[rows.length - 2].pat as number
  if (prev <= 0 || last <= 0) return null
  const growth = ((last - prev) / prev) * 100
  return growth > 0 ? pe / growth : null
}

/** Shortens a long description to about `max` words, preferably ending at a full stop. */
export function trimWords(text: string, max = 50): string {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length <= max) return words.join(' ')
  const cut = words.slice(0, max).join(' ')
  const stop = cut.lastIndexOf('. ')
  return stop > cut.length * 0.6 ? cut.slice(0, stop + 1) : cut.replace(/[,;:–-]+$/, '') + '…'
}

export interface OverviewRow {
  symbol: string
  overview: string
}

/** CSV with a header row containing "symbol" and "overview" (any order). Bad rows are reported, not imported. */
export function parseOverviewsCsv(text: string): { rows: OverviewRow[]; errors: { line: number; message: string }[] } {
  const rows: OverviewRow[] = []
  const errors: { line: number; message: string }[] = []
  const table = parseCsv(text)
  if (table.length === 0) return { rows, errors }
  const header = table[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''))
  const cs = header.findIndex((h) => h === 'symbol' || h === 'ticker')
  const co = header.findIndex((h) => h === 'overview' || h === 'description')
  if (cs < 0 || co < 0) {
    errors.push({ line: 1, message: 'The first row must be a header with "symbol" and "overview" columns.' })
    return { rows, errors }
  }
  const seen = new Set<string>()
  table.slice(1).forEach((r, i) => {
    const line = i + 2
    let symbol = (r[cs] ?? '').trim().toUpperCase()
    if (symbol.endsWith('.NS') || symbol.endsWith('.BO')) symbol = symbol.slice(0, -3)
    const overview = (r[co] ?? '').trim()
    if (!/^[A-Z0-9&-]{1,20}$/.test(symbol)) return void errors.push({ line, message: `"${symbol}" is not a valid symbol.` })
    if (!overview) return void errors.push({ line, message: `${symbol}: overview is empty.` })
    if (seen.has(symbol)) return void errors.push({ line, message: `${symbol}: listed more than once.` })
    seen.add(symbol)
    rows.push({ symbol, overview })
  })
  return { rows, errors }
}
