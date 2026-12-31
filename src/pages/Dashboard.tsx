import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { usePrices, useRecommendations, useSettings, useTransactions } from '../lib/api'
import { computePositions } from '../domain/portfolio'
import { attentionItems, type AlertKind } from '../domain/alerts'
import { fmt, inr, pct, todayStr } from '../lib/format'

const tone = (n: number) => (n >= 0 ? 'text-gain' : 'text-loss')
const ICON: Record<AlertKind, string> = {
  stop_hit: '🔴',
  near_stop: '🟠',
  target_hit: '🎯',
  near_target: '🎯',
  period_ending: '⏳',
  buy_zone: '🟢',
}
const LABEL: Record<AlertKind, string> = {
  stop_hit: 'Stop loss hit',
  near_stop: 'Near stop loss',
  target_hit: 'Target reached',
  near_target: 'Near target',
  period_ending: 'Holding period',
  buy_zone: 'In buy zone',
}

export default function Dashboard() {
  const txQ = useTransactions()
  const recsQ = useRecommendations()
  const pricesQ = usePrices()
  const settingsQ = useSettings()

  const txs = txQ.data ?? []
  const recs = recsQ.data ?? []
  const prices = pricesQ.data ?? {}
  const settings = settingsQ.data ?? { capital: 1_000_000, nearStopPct: 3, nearTargetPct: 3 }
  const today = todayStr()

  const d = useMemo(() => {
    const { positions, closed } = computePositions(txs)
    const open = Object.values(positions).filter((p) => p.qty > 0)
    const rows = open.map((p) => {
      const price = prices[p.symbol]
      const value = price ? price.price * p.qty : null
      const unreal = value !== null ? value - p.cost : null
      const day = price?.prevClose ? (price.price - price.prevClose) * p.qty : 0
      const rec = recs.find((r) => r.symbol === p.symbol)
      return { p, value, unreal, unrealPct: unreal !== null ? (unreal / p.cost) * 100 : null, day, rec }
    })
    const priced = rows.filter((r) => r.value !== null)
    const invested = rows.reduce((s, r) => s + r.p.cost, 0)
    const costPriced = priced.reduce((s, r) => s + r.p.cost, 0)
    const value = priced.reduce((s, r) => s + (r.value ?? 0), 0)
    const unreal = value - costPriced
    const realized = closed.reduce((s, c) => s + c.pnl, 0)
    const dayPnl = priced.reduce((s, r) => s + r.day, 0)
    const ranked = priced.filter((r) => r.unrealPct !== null).sort((a, b) => (b.unrealPct ?? 0) - (a.unrealPct ?? 0))
    return {
      rows,
      invested,
      value,
      unreal,
      unrealPct: costPriced ? (unreal / costPriced) * 100 : 0,
      realized,
      dayPnl,
      gainers: ranked.filter((r) => (r.unrealPct ?? 0) > 0).slice(0, 3),
      losers: ranked.filter((r) => (r.unrealPct ?? 0) < 0).slice(-3).reverse(),
      attention: attentionItems(recs, positions, prices, settings, today),
      pending: recs.filter((r) => r.decision === 'pending' && (positions[r.symbol]?.qty ?? 0) === 0).length,
    }
  }, [txs, recs, prices, settings, today])

  const cashPct = settings.capital > 0 ? Math.max(0, 100 - (d.invested / settings.capital) * 100) : 0
  const loading = txQ.isLoading || recsQ.isLoading

  const kpis = [
    { label: 'Invested', value: inr(d.invested), cls: '' },
    { label: 'Current value', value: d.rows.length ? inr(d.value) : '—', cls: '' },
    { label: 'Unrealized P&L', value: d.rows.length ? `${inr(d.unreal)} (${pct(d.unrealPct)})` : '—', cls: tone(d.unreal) },
    { label: 'Realized P&L', value: inr(d.realized), cls: tone(d.realized) },
    { label: "Today's change", value: d.rows.length ? inr(d.dayPnl) : '—', cls: tone(d.dayPnl) },
  ]

  return (
    <div>
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <p className="mb-4 text-slate-500">Where things stand today.</p>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {kpis.map((k) => (
          <div key={k.label} className="card">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">{k.label}</div>
            <div className={`text-base font-bold ${k.cls}`}>{loading ? '…' : k.value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-2 font-bold">Needs attention</h2>
          {d.attention.length === 0 ? (
            <p className="text-sm text-slate-400">
              Nothing right now.{Object.keys(prices).length === 0 && ' No prices loaded yet — use Update prices on the Recommendations tab.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {d.attention.map((a) => (
                <li key={a.recId + a.kind} className="flex items-start gap-3 py-2 text-sm">
                  <span className="text-lg leading-none">{ICON[a.kind]}</span>
                  <div className="flex-1">
                    <b>{a.symbol}</b> <span className="text-xs text-slate-400">{LABEL[a.kind]}</span>
                    <div className="text-slate-600">{a.message}</div>
                  </div>
                  <Link className="btn px-2 py-1 text-xs" to="/recommendations">
                    View
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {d.pending > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              {d.pending} recommendation(s) still waiting for your decision →{' '}
              <Link className="underline" to="/recommendations">
                review
              </Link>
            </p>
          )}
        </section>

        <section className="card">
          <h2 className="mb-2 font-bold">Allocation (of ₹{fmt(settings.capital)} capital)</h2>
          {d.rows.length === 0 ? (
            <p className="text-sm text-slate-400">No open holdings yet.</p>
          ) : (
            <div className="space-y-2">
              {[...d.rows]
                .sort((a, b) => b.p.cost - a.p.cost)
                .map(({ p, rec }) => {
                  const actual = settings.capital > 0 ? (p.cost / settings.capital) * 100 : 0
                  const plan = rec?.allocationPct ?? 0
                  return (
                    <div key={p.symbol} className="text-sm">
                      <div className="flex justify-between">
                        <b>{p.symbol}</b>
                        <span className="text-xs text-slate-500">
                          {actual.toFixed(1)}%{plan > 0 && ` of ${plan}% planned`}
                        </span>
                      </div>
                      <div className="relative h-2 rounded-full bg-slate-100">
                        <div className="h-2 rounded-full bg-brand" style={{ width: `${Math.min(100, actual)}%` }} />
                        {plan > 0 && (
                          <div className="absolute top-[-2px] h-3 w-0.5 bg-slate-500" style={{ left: `${Math.min(100, plan)}%` }} title={`PM plan ${plan}%`} />
                        )}
                      </div>
                    </div>
                  )
                })}
              <div className="text-xs text-slate-500">Cash / uninvested: {cashPct.toFixed(1)}%</div>
            </div>
          )}
          <p className="mt-2 text-xs text-slate-400">Capital is a placeholder (₹10,00,000) until the Settings page arrives.</p>
        </section>

        <section className="card">
          <h2 className="mb-2 font-bold">Top gainers</h2>
          {d.gainers.length === 0 ? (
            <p className="text-sm text-slate-400">—</p>
          ) : (
            d.gainers.map(({ p, unreal, unrealPct }) => (
              <div key={p.symbol} className="flex justify-between py-1 text-sm">
                <b>{p.symbol}</b>
                <span className="text-gain">
                  {inr(unreal ?? 0)} ({pct(unrealPct ?? 0)})
                </span>
              </div>
            ))
          )}
        </section>

        <section className="card">
          <h2 className="mb-2 font-bold">Top losers</h2>
          {d.losers.length === 0 ? (
            <p className="text-sm text-slate-400">—</p>
          ) : (
            d.losers.map(({ p, unreal, unrealPct }) => (
              <div key={p.symbol} className="flex justify-between py-1 text-sm">
                <b>{p.symbol}</b>
                <span className="text-loss">
                  {inr(unreal ?? 0)} ({pct(unrealPct ?? 0)})
                </span>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  )
}
