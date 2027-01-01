// TEMPORARY probe (runs on GitHub Actions only). Logs what Yahoo Finance and Google News really return
// for a few symbols so the real research fetcher can be built on verified field names.
// Writes nothing anywhere and needs no secrets.
const symbols = (process.env.SYMBOLS || 'TCS,UNIONBANK').split(',').map((s) => s.trim()).filter(Boolean)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

const show = (label, v) => console.log(`\n=== ${label}\n${typeof v === 'string' ? v : JSON.stringify(v, null, 1)}`)
const cut = (s, n = 1500) => (s.length > n ? s.slice(0, n) + ` …[+${s.length - n} chars]` : s)

async function get(url, headers = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, redirect: 'manual' })
  return res
}

// ---- 1. cookie + crumb handshake
let cookie = ''
let crumb = ''
try {
  const r1 = await get('https://fc.yahoo.com')
  const setCookie = r1.headers.getSetCookie?.() ?? []
  cookie = setCookie.map((c) => c.split(';')[0]).join('; ')
  show('fc.yahoo.com', `HTTP ${r1.status}; cookies: ${setCookie.length} (${setCookie.map((c) => c.split('=')[0]).join(', ')})`)
  for (const host of ['query1', 'query2']) {
    const r2 = await get(`https://${host}.finance.yahoo.com/v1/test/getcrumb`, { Cookie: cookie })
    const t = await r2.text()
    show(`getcrumb via ${host}`, `HTTP ${r2.status}; body: ${cut(t, 80)}`)
    if (r2.ok && t && !t.includes('<')) {
      crumb = t.trim()
      break
    }
  }
} catch (e) {
  show('handshake error', String(e))
}
console.log(`\ncrumb obtained: ${crumb ? 'yes' : 'NO'}`)

const withAuth = (url) => url + (crumb ? `${url.includes('?') ? '&' : '?'}crumb=${encodeURIComponent(crumb)}` : '')
const H = { Cookie: cookie }

const TYPES = [
  'quarterlyTotalRevenue', 'quarterlyEBITDA', 'quarterlyNormalizedEBITDA', 'quarterlyNetIncome', 'quarterlyNetIncomeCommonStockholders',
  'annualTotalRevenue', 'annualEBITDA', 'annualNetIncome', 'annualEBIT', 'annualTotalAssets', 'annualCurrentLiabilities',
  'annualStockholdersEquity', 'annualFreeCashFlow',
]

for (const sym of symbols) {
  const ticker = `${sym}.NS`
  console.log(`\n\n################ ${ticker}`)

  // ---- 2. fundamentals-timeseries (quarterly + annual statements)
  try {
    const p2 = Math.floor(Date.now() / 1000) + 86400
    const url = withAuth(
      `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${ticker}?type=${TYPES.join(',')}&period1=1577836800&period2=${p2}&merge=false`,
    )
    const r = await get(url, H)
    const txt = await r.text()
    console.log(`timeseries HTTP ${r.status}`)
    try {
      const j = JSON.parse(txt)
      const res = j?.timeseries?.result ?? []
      console.log(`timeseries result types: ${res.length}`)
      for (const item of res) {
        const type = item?.meta?.type?.[0]
        const rows = item?.[type] ?? []
        console.log(`  ${type}: ${rows.length} rows -> ${rows.slice(-6).map((x) => `${x.asOfDate}:${x.reportedValue?.raw ?? '∅'}${x.periodType ? '/' + x.periodType : ''}${x.currencyCode ? '/' + x.currencyCode : ''}`).join(' | ')}`)
      }
      if (j?.timeseries?.error) show('timeseries error', j.timeseries.error)
    } catch {
      show('timeseries raw', cut(txt))
    }
  } catch (e) {
    show('timeseries error', String(e))
  }

  // ---- 3. quoteSummary (profile + ratios)
  try {
    const mods = 'assetProfile,summaryDetail,defaultKeyStatistics,financialData,price'
    const url = withAuth(`https://query1.finance.yahoo.com/v10/finance/quoteSummary/${ticker}?modules=${mods}`)
    const r = await get(url, H)
    const txt = await r.text()
    console.log(`\nquoteSummary HTTP ${r.status}`)
    try {
      const res = JSON.parse(txt)?.quoteSummary?.result?.[0]
      if (!res) show('quoteSummary raw', cut(txt, 600))
      else {
        const raw = (o, k) => (o?.[k]?.raw !== undefined ? o[k].raw : (o?.[k] ?? null))
        console.log('  price: quoteType=%s shortName=%s currency=%s', res.price?.quoteType, res.price?.shortName, res.price?.currency)
        console.log('  assetProfile: sector=%s industry=%s employees=%s', res.assetProfile?.sector, res.assetProfile?.industry, res.assetProfile?.fullTimeEmployees)
        console.log('  description words: %d', (res.assetProfile?.longBusinessSummary ?? '').split(/\s+/).filter(Boolean).length)
        console.log('  summaryDetail: trailingPE=%s forwardPE=%s', raw(res.summaryDetail, 'trailingPE'), raw(res.summaryDetail, 'forwardPE'))
        console.log('  defaultKeyStatistics: pegRatio=%s bookValue=%s priceToBook=%s trailingEps=%s', raw(res.defaultKeyStatistics, 'pegRatio'), raw(res.defaultKeyStatistics, 'bookValue'), raw(res.defaultKeyStatistics, 'priceToBook'), raw(res.defaultKeyStatistics, 'trailingEps'))
        console.log('  financialData: returnOnEquity=%s freeCashflow=%s totalRevenue=%s ebitda=%s', raw(res.financialData, 'returnOnEquity'), raw(res.financialData, 'freeCashflow'), raw(res.financialData, 'totalRevenue'), raw(res.financialData, 'ebitda'))
      }
    } catch {
      show('quoteSummary raw', cut(txt, 600))
    }
  } catch (e) {
    show('quoteSummary error', String(e))
  }

  // ---- 4. Yahoo search news (no crumb needed)
  try {
    const r = await get(`https://query1.finance.yahoo.com/v1/finance/search?q=${ticker}&newsCount=5&quotesCount=0`)
    const j = await r.json().catch(() => null)
    console.log(`\nyahoo search news HTTP ${r.status}; items: ${j?.news?.length ?? 'n/a'}`)
    for (const n of (j?.news ?? []).slice(0, 3)) console.log(`  - ${n.title} (${n.publisher})`)
  } catch (e) {
    show('yahoo news error', String(e))
  }
}

// ---- 4b. ROUND 2: revenue was missing from the statement timeseries, so look for it elsewhere.
const TYPES_B = [
  'quarterlyOperatingRevenue', 'quarterlyTotalRevenue', 'quarterlyGrossProfit', 'quarterlyOperatingIncome', 'quarterlyPretaxIncome',
  'quarterlyEBIT', 'quarterlyTotalExpenses', 'quarterlyCostOfRevenue', 'quarterlyInterestIncome', 'quarterlyNetInterestIncome',
  'quarterlyDilutedEPS', 'trailingTotalRevenue', 'trailingOperatingRevenue', 'trailingNetIncome', 'trailingEBITDA',
  'annualOperatingRevenue', 'annualOperatingIncome', 'annualGrossProfit', 'annualNetInterestIncome', 'annualInterestIncome', 'annualTotalExpenses',
]
for (const sym of symbols) {
  const ticker = `${sym}.NS`
  console.log(`\n\n################ ROUND 2 ${ticker}`)
  try {
    const p2 = Math.floor(Date.now() / 1000) + 86400
    const r = await get(
      withAuth(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${ticker}?type=${TYPES_B.join(',')}&period1=1577836800&period2=${p2}&merge=false`),
      H,
    )
    const j = await r.json().catch(() => null)
    console.log(`timeseries B HTTP ${r.status}`)
    for (const item of j?.timeseries?.result ?? []) {
      const type = item?.meta?.type?.[0]
      const rows = item?.[type] ?? []
      if (rows.length) console.log(`  ${type}: ${rows.length} rows -> ${rows.slice(-6).map((x) => `${x.asOfDate}:${x.reportedValue?.raw ?? '∅'}`).join(' | ')}`)
    }
    console.log('  (types with no rows are not listed)')
  } catch (e) {
    show('timeseries B error', String(e))
  }
  try {
    const mods = 'earnings,incomeStatementHistoryQuarterly,incomeStatementHistory,earningsHistory,cashflowStatementHistory'
    const r = await get(withAuth(`https://query1.finance.yahoo.com/v10/finance/quoteSummary/${ticker}?modules=${mods}`), H)
    const txt = await r.text()
    console.log(`\nquoteSummary B HTTP ${r.status}`)
    const res = JSON.parse(txt)?.quoteSummary?.result?.[0]
    if (!res) {
      show('quoteSummary B raw', cut(txt, 600))
      continue
    }
    const fc = res.earnings?.financialsChart
    console.log('  earnings.financialsChart.quarterly:', JSON.stringify((fc?.quarterly ?? []).map((q) => ({ d: q.date, rev: q.revenue?.raw, earn: q.earnings?.raw }))))
    console.log('  earnings.financialsChart.yearly:', JSON.stringify((fc?.yearly ?? []).map((q) => ({ d: q.date, rev: q.revenue?.raw, earn: q.earnings?.raw }))))
    const isq = res.incomeStatementHistoryQuarterly?.incomeStatementHistory ?? []
    console.log(`  incomeStatementHistoryQuarterly: ${isq.length} statements`, JSON.stringify(isq.slice(0, 5).map((s) => ({ d: s.endDate?.fmt, rev: s.totalRevenue?.raw, ni: s.netIncome?.raw, ebit: s.ebit?.raw }))))
    const isa = res.incomeStatementHistory?.incomeStatementHistory ?? []
    console.log(`  incomeStatementHistory (annual): ${isa.length} statements`, JSON.stringify(isa.slice(0, 4).map((s) => ({ d: s.endDate?.fmt, rev: s.totalRevenue?.raw, ni: s.netIncome?.raw }))))
    const eh = res.earningsHistory?.history ?? []
    console.log(`  earningsHistory: ${eh.length} rows`, JSON.stringify(eh.map((h) => ({ q: h.quarter?.fmt, eps: h.epsActual?.raw }))))
  } catch (e) {
    show('quoteSummary B error', String(e))
  }
}

// ---- 5. Google News RSS (company-name query, last 30 days)
try {
  const q = encodeURIComponent('"Tata Consultancy Services" when:30d')
  const r = await fetch(`https://news.google.com/rss/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`, { headers: { 'User-Agent': UA } })
  const xml = await r.text()
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1])
  console.log(`\n\n################ Google News RSS HTTP ${r.status}; items: ${items.length}`)
  for (const it of items.slice(0, 4)) {
    const tag = (t) => (it.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) ?? [])[1]?.replace(/<!\[CDATA\[|\]\]>/g, '').trim()
    console.log(`  - ${tag('title')} | ${tag('source')} | ${tag('pubDate')}\n    ${tag('link')}`)
  }
} catch (e) {
  show('google news error', String(e))
}
console.log('\nProbe finished.')
