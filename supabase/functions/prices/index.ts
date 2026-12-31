// Supabase Edge Function (Deno): fetches delayed prices from Yahoo Finance and caches them in price_cache.
// Called from the browser with the user's JWT (verify_jwt is on by default).
//   POST { "symbols": [{ "symbol": "RELIANCE", "exchange": "NSE" }] }
// Returns the cached/fresh rows. Yahoo is unofficial and ~15 min delayed; failures are returned per symbol
// so the UI can fall back to manual prices.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CACHE_MINUTES = 5
const MAX_SYMBOLS = 50
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface Req {
  symbol: string
  exchange: 'NSE' | 'BSE'
}

const yahooSymbol = (r: Req) => `${r.symbol}.${r.exchange === 'BSE' ? 'BO' : 'NS'}`

async function fetchYahoo(r: Req) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(r))}?interval=1d&range=5d`
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  if (!res.ok) throw new Error(`Yahoo ${res.status}`)
  const meta = (await res.json())?.chart?.result?.[0]?.meta
  const last = meta?.regularMarketPrice
  if (typeof last !== 'number') throw new Error('No price')
  return {
    symbol: r.symbol,
    exchange: r.exchange,
    last_price: last,
    prev_close: typeof meta.chartPreviousClose === 'number' ? meta.chartPreviousClose : null,
    as_of: new Date().toISOString(),
    source: 'yahoo',
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const body = await req.json()
    const wanted: Req[] = (body?.symbols ?? [])
      .slice(0, MAX_SYMBOLS)
      .filter((s: Req) => /^[A-Z0-9&-]{1,20}$/.test(s?.symbol) && ['NSE', 'BSE'].includes(s?.exchange))

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: cached } = await admin
      .from('price_cache')
      .select('*')
      .in('symbol', wanted.map((w) => w.symbol))
    const fresh = new Map<string, Record<string, unknown>>()
    const cutoff = Date.now() - CACHE_MINUTES * 60_000
    for (const row of cached ?? []) {
      if (Date.parse(row.as_of) > cutoff) fresh.set(`${row.symbol}.${row.exchange}`, row)
    }

    const stale = wanted.filter((w) => !fresh.has(`${w.symbol}.${w.exchange}`))
    const results = await Promise.allSettled(stale.map(fetchYahoo))
    const rows: Record<string, unknown>[] = [...fresh.values()]
    const errors: { symbol: string; error: string }[] = []
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') rows.push(r.value)
      else errors.push({ symbol: stale[i].symbol, error: String(r.reason?.message ?? r.reason) })
    })
    const toSave = rows.filter((r) => r.source === 'yahoo' && stale.some((s) => s.symbol === r.symbol))
    if (toSave.length) await admin.from('price_cache').upsert(toSave, { onConflict: 'symbol,exchange' })

    return new Response(JSON.stringify({ prices: rows, errors }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e as Error).message ?? e) }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    })
  }
})
