// Runs on GitHub Actions (see .github/workflows/research.yml), never in the browser.
// For every tracked symbol (or just SYMBOL when set) it collects company profile, quarterly/annual figures and ratios
// from Yahoo Finance plus recent headlines from Google News RSS, and writes them to Firestore research/{symbol}.
// Figures are stored raw (rupees); growth %, ROCE, PEG etc. are calculated in the app (src/domain/research.ts).
// Field names were verified with scripts/probe-research.mjs output from GitHub's runners.
import admin from 'firebase-admin'

const raw = process.env.FIREBASE_SERVICE_ACCOUNT
if (!raw || !raw.trim()) {
  console.log('FIREBASE_SERVICE_ACCOUNT secret is not set — skipping research update.')
  process.exit(0)
}
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) })
const db = admin.firestore()

const ONLY = (process.env.SYMBOL || '').trim().toUpperCase()
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------- which symbols ----------
const wanted = new Map() // symbol -> { exchange, name }
for (const group of ['transactions', 'recommendations']) {
  const snap = await db.collectionGroup(group).get()
  snap.forEach((d) => {
    const { symbol, exchange, companyName } = d.data()
    if (typeof symbol !== 'string' || !/^[A-Z0-9&-]{1,20}$/.test(symbol)) return
    const cur = wanted.get(symbol)
    if (group === 'recommendations' || !cur) {
      wanted.set(symbol, { exchange: exchange === 'BSE' ? 'BSE' : 'NSE', name: companyName || cur?.name || '' })
    }
  })
}
if (ONLY) {
  const one = wanted.get(ONLY) ?? { exchange: 'NSE', name: '' }
  wanted.clear()
  wanted.set(ONLY, one)
}
console.log(`Researching ${wanted.size} symbol(s):`, [...wanted.keys()].join(', ') || '(none)')

// ---------- Yahoo (cookie + crumb) ----------
let cookie = ''
let crumb = ''
async function handshake() {
  const r1 = await fetch('https://fc.yahoo.com', { headers: { 'User-Agent': UA }, redirect: 'manual' })
  cookie = (r1.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
  const r2 = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', { headers: { 'User-Agent': UA, Cookie: cookie } })
  const t = (await r2.text()).trim()
  if (!r2.ok || !t || t.includes('<')) throw new Error(`could not get a Yahoo crumb (HTTP ${r2.status})`)
  crumb = t
}

async function yget(url) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}crumb=${encodeURIComponent(crumb)}`, {
      headers: { 'User-Agent': UA, Cookie: cookie },
    })
    if (res.status === 401) {
      await handshake()
      continue
    }
    if (res.status === 429) {
      await sleep(2500 * (i + 1))
      continue
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.json()
  }
  throw new Error('Yahoo kept refusing the request (rate limit or crumb)')
}

const rawNum = (o, k) => (typeof o?.[k]?.raw === 'number' ? o[k].raw : null)

async function quoteSummary(ticker, modules) {
  const j = await yget(`https://query1.finance.yahoo.com/v10/finance/quoteSummary/${ticker}?modules=${modules}`)
  return j?.quoteSummary?.result?.[0] ?? null
}

const TS_TYPES = [
  'quarterlyNetIncome', 'quarterlyNetIncomeCommonStockholders', 'quarterlyEBITDA', 'quarterlyNormalizedEBITDA',
  'quarterlyTotalRevenue', 'quarterlyOperatingRevenue',
  'annualTotalRevenue', 'annualOperatingRevenue', 'annualEBITDA', 'annualEBIT', 'annualNetIncome',
  'annualTotalAssets', 'annualCurrentLiabilities', 'annualFreeCashFlow',
]

/** type -> { 'YYYY-MM-DD': value } */
async function timeseries(ticker) {
  const p2 = Math.floor(Date.now() / 1000) + 86400
  const j = await yget(
    `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${ticker}?type=${TS_TYPES.join(',')}&period1=1577836800&period2=${p2}&merge=false`,
  )
  const out = {}
  for (const item of j?.timeseries?.result ?? []) {
    const type = item?.meta?.type?.[0]
    const rows = item?.[type] ?? []
    out[type] = Object.fromEntries(
      rows.filter((r) => r?.asOfDate && typeof r?.reportedValue?.raw === 'number').map((r) => [r.asOfDate, r.reportedValue.raw]),
    )
  }
  return out
}

const size = (o) => Object.keys(o ?? {}).length
const firstWithData = (ts, names, min = 1) => {
  for (const n of names) if (size(ts[n]) >= min) return ts[n]
  return {}
}
const fromStatements = (list, field) =>
  Object.fromEntries(
    (list ?? []).filter((s) => s?.endDate?.fmt && typeof s?.[field]?.raw === 'number').map((s) => [s.endDate.fmt, s[field].raw]),
  )
const merge = (...maps) => Object.assign({}, ...maps.filter(Boolean).reverse()) // earlier maps win

// ---------- Google News ----------
const decode = (s) =>
  s
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim()

async function googleNews(name) {
  const q = encodeURIComponent(`"${name}" when:30d`)
  const res = await fetch(`https://news.google.com/rss/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const xml = await res.text()
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1])
  const seen = new Set()
  const out = []
  for (const it of items) {
    const tag = (t) => {
      const m = it.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))
      return m ? decode(m[1]) : ''
    }
    const source = tag('source')
    let title = tag('title')
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3))
    const url = tag('link')
    const t = Date.parse(tag('pubDate'))
    if (!title || !url || seen.has(title)) continue
    seen.add(title)
    out.push({ title, source, url, publishedAt: Number.isNaN(t) ? null : new Date(t).toISOString() })
  }
  return out.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).slice(0, 8)
}

const searchName = (symbol, name) =>
  (name || symbol).replace(/\(.*?\)/g, ' ').replace(/\b(limited|ltd\.?)\b/gi, ' ').replace(/\s+/g, ' ').trim() || symbol

// ---------- per symbol ----------
async function research(symbol, { exchange, name }) {
  const ticker = `${symbol}.${exchange === 'BSE' ? 'BO' : 'NS'}`
  const errors = []
  const prev = (await db.collection('research').doc(symbol).get()).data() ?? {}

  let summary = null
  try {
    summary = await quoteSummary(ticker, 'assetProfile,summaryDetail,defaultKeyStatistics,financialData,price')
  } catch (e) {
    errors.push(`profile/ratios: ${e.message}`)
  }

  const quoteType = summary?.price?.quoteType ?? ''
  const sector = summary?.assetProfile?.sector ?? null
  const kind = !summary
    ? 'unknown'
    : quoteType === 'ETF' || quoteType === 'MUTUALFUND'
      ? 'etf'
      : sector === 'Financial Services'
        ? 'financial'
        : 'equity'

  let ts = {}
  let isq = []
  let isa = []
  if (kind === 'equity' || kind === 'financial') {
    try {
      ts = await timeseries(ticker)
    } catch (e) {
      errors.push(`statements: ${e.message}`)
    }
    try {
      const s = await quoteSummary(ticker, 'incomeStatementHistory,incomeStatementHistoryQuarterly')
      isq = s?.incomeStatementHistoryQuarterly?.incomeStatementHistory ?? []
      isa = s?.incomeStatementHistory?.incomeStatementHistory ?? []
    } catch (e) {
      errors.push(`income statements: ${e.message}`)
    }
  }
  const fin = kind === 'financial' // EBITDA, EBIT, free cash flow and capital employed are not meaningful for banks/NBFCs

  // quarterly: revenue from the income statements (fallback: statement timeseries), profit from both, EBITDA from timeseries
  const qStmtRev = fromStatements(isq, 'totalRevenue')
  const qRev = size(qStmtRev) >= 2 ? qStmtRev : firstWithData(ts, ['quarterlyTotalRevenue', 'quarterlyOperatingRevenue'])
  const qPat = merge(ts.quarterlyNetIncome, ts.quarterlyNetIncomeCommonStockholders, fromStatements(isq, 'netIncome'))
  const qEbitda = fin ? {} : firstWithData(ts, ['quarterlyEBITDA', 'quarterlyNormalizedEBITDA'])
  const fresh = new Map()
  for (const p of new Set([...Object.keys(qRev), ...Object.keys(qPat), ...Object.keys(qEbitda)])) {
    fresh.set(p, { period: p, revenue: qRev[p] ?? null, ebitda: qEbitda[p] ?? null, pat: qPat[p] ?? null })
  }
  // Yahoo only keeps ~5 recent quarters, so keep what earlier runs saw and add to it (this slowly builds the year-on-year history).
  const all = new Map((prev.quarters ?? []).filter((x) => x?.period).map((x) => [x.period, x]))
  for (const [p, n] of fresh) {
    const o = all.get(p) ?? {}
    all.set(p, { period: p, revenue: n.revenue ?? o.revenue ?? null, ebitda: n.ebitda ?? o.ebitda ?? null, pat: n.pat ?? o.pat ?? null })
  }
  const quarters = [...all.values()].sort((a, b) => a.period.localeCompare(b.period)).slice(-12)

  // annual
  const aRev = merge(fromStatements(isa, 'totalRevenue'), firstWithData(ts, ['annualTotalRevenue', 'annualOperatingRevenue']))
  const aPat = merge(ts.annualNetIncome, fromStatements(isa, 'netIncome'))
  const aPeriods = [...new Set([...Object.keys(aRev), ...Object.keys(aPat), ...Object.keys(ts.annualEBIT ?? {}), ...Object.keys(ts.annualTotalAssets ?? {})])].sort()
  const annual = aPeriods.slice(-5).map((p) => ({
    period: p,
    revenue: aRev[p] ?? null,
    ebitda: fin ? null : (ts.annualEBITDA?.[p] ?? null),
    ebit: fin ? null : (ts.annualEBIT?.[p] ?? null),
    pat: aPat[p] ?? null,
    totalAssets: fin ? null : (ts.annualTotalAssets?.[p] ?? null),
    currentLiabilities: fin ? null : (ts.annualCurrentLiabilities?.[p] ?? null),
    fcf: fin ? null : (ts.annualFreeCashFlow?.[p] ?? null),
  }))

  const roe = rawNum(summary?.financialData, 'returnOnEquity')
  const latestFcf = [...annual].reverse().find((a) => a.fcf !== null)?.fcf ?? null
  const ratios = {
    pe: rawNum(summary?.summaryDetail, 'trailingPE'),
    peg: rawNum(summary?.defaultKeyStatistics, 'pegRatio'),
    roe: roe === null ? null : roe * 100,
    bookValue: rawNum(summary?.defaultKeyStatistics, 'bookValue'),
    fcf: fin || kind === 'etf' ? null : (rawNum(summary?.financialData, 'freeCashflow') ?? latestFcf),
  }

  let news = []
  try {
    news = await googleNews(searchName(symbol, name))
  } catch (e) {
    errors.push(`news: ${e.message}`)
  }

  if (!summary && news.length === 0) throw new Error(errors.join('; ') || 'nothing found')

  const doc = {
    symbol,
    exchange,
    asOf: new Date().toISOString(),
    currency: summary?.price?.currency ?? 'INR',
    kind,
    sector,
    industry: summary?.assetProfile?.industry ?? null,
    description: summary?.assetProfile?.longBusinessSummary ?? '',
    quarters,
    annual,
    ratios,
    news: news.length ? news : (prev.news ?? []), // keep older headlines if Google returned none
    errors,
  }
  await db.collection('research').doc(symbol).set(doc)
  return `${kind}; ${quarters.length} quarters, ${annual.length} years, ${news.length} news${errors.length ? `; warnings: ${errors.join(' | ')}` : ''}`
}

// ---------- run ----------
try {
  await handshake()
} catch (e) {
  console.warn(`Yahoo handshake failed: ${e.message} — continuing (news only).`)
}
let ok = 0
let failed = 0
for (const [symbol, info] of wanted) {
  try {
    console.log(`✔ ${symbol}: ${await research(symbol, info)}`)
    ok++
  } catch (e) {
    failed++
    console.warn(`✘ ${symbol}: ${e.message}`)
  }
  await sleep(1500) // be polite to Yahoo and Google
}
console.log(`Done: ${ok} updated, ${failed} failed.`)
if (wanted.size > 0 && ok === 0) process.exit(1)
