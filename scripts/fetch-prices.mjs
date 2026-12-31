// Runs on GitHub Actions (see .github/workflows/prices.yml), never in the browser.
// Reads every symbol the user tracks (recommendations + transactions), fetches delayed prices from Yahoo Finance,
// and writes them to Firestore prices/{symbol}. Uses the Admin SDK, which bypasses security rules.
import admin from 'firebase-admin'

const raw = process.env.FIREBASE_SERVICE_ACCOUNT
if (!raw || !raw.trim()) {
  console.log('FIREBASE_SERVICE_ACCOUNT secret is not set — skipping price update.')
  process.exit(0)
}

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) })
const db = admin.firestore()

// symbol -> exchange. Transactions first (no exchange stored => NSE), then recommendations override.
const wanted = new Map()
for (const group of ['transactions', 'recommendations']) {
  const snap = await db.collectionGroup(group).get()
  snap.forEach((d) => {
    const { symbol, exchange } = d.data()
    if (typeof symbol === 'string' && /^[A-Z0-9&-]{1,20}$/.test(symbol)) {
      if (group === 'recommendations' || !wanted.has(symbol)) wanted.set(symbol, exchange === 'BSE' ? 'BSE' : 'NSE')
    }
  })
}
console.log(`Tracking ${wanted.size} symbol(s):`, [...wanted.keys()].join(', ') || '(none)')

async function fetchYahoo(symbol, exchange) {
  const ticker = `${symbol}.${exchange === 'BSE' ? 'BO' : 'NS'}`
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=1d`
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const meta = (await res.json())?.chart?.result?.[0]?.meta
  if (typeof meta?.regularMarketPrice !== 'number') throw new Error('no price in response')
  return {
    symbol,
    exchange,
    lastPrice: meta.regularMarketPrice,
    prevClose: typeof meta.chartPreviousClose === 'number' ? meta.chartPreviousClose : null,
    asOf: new Date().toISOString(),
    source: 'yahoo',
  }
}

let ok = 0
let failed = 0
for (const [symbol, exchange] of wanted) {
  try {
    const row = await fetchYahoo(symbol, exchange)
    await db.collection('prices').doc(symbol).set(row)
    ok++
    console.log(`✔ ${symbol}: ${row.lastPrice}`)
  } catch (e) {
    failed++
    console.warn(`✘ ${symbol}: ${e.message}`)
  }
  await new Promise((r) => setTimeout(r, 300)) // be polite to Yahoo
}
console.log(`Done: ${ok} updated, ${failed} failed.`)
// Fail the run only if everything failed, so a single bad symbol does not turn the job red.
if (wanted.size > 0 && ok === 0) process.exit(1)
