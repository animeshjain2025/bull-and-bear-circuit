import { useMemo, useState } from 'react'
import { useRecommendations, useTransactions } from '../lib/api'
import { computePositions } from '../domain/portfolio'
import { dstr, fmt, inr, pct } from '../lib/format'

const tone = (n: number) => (n >= 0 ? 'text-gain' : 'text-loss')

export default function ClosedTrades() {
  const txQ = useTransactions()
  const recsQ = useRecommendations()
  const [stock, setStock] = useState('')
  const [year, setYear] = useState('')

  const closed = useMemo(
    () => computePositions(txQ.data ?? []).closed.sort((a, b) => b.sellDate.localeCompare(a.sellDate)),
    [txQ.data],
  )
  const symbols = Array.from(new Set(closed.map((c) => c.symbol))).sort()
  const years = Array.from(new Set(closed.map((c) => c.sellDate.slice(0, 4)))).sort().reverse()
  const shown = closed.filter((c) => (!stock || c.symbol === stock) && (!year || c.sellDate.startsWith(year)))

  const total = shown.reduce((s, c) => s + c.pnl, 0)
  const wins = shown.filter((c) => c.pnl > 0).length
  const targetOf = (symbol: string) => (recsQ.data ?? []).find((r) => r.symbol === symbol)

  // realized P&L per month, for the small bar chart
  const byMonth = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of shown) m.set(c.sellDate.slice(0, 7), (m.get(c.sellDate.slice(0, 7)) ?? 0) + c.pnl)
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [shown])
  const maxAbs = Math.max(1, ...byMonth.map(([, v]) => Math.abs(v)))

  return (
    <div>
      <h1 className="text-2xl font-bold">Closed trades</h1>
      <p className="mb-4 text-slate-500">Each sale, matched to your average cost at the time.</p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="card py-2">
          <span className="text-[11px] uppercase tracking-wide text-slate-500">Realized </span>
          <b className={tone(total)}>{inr(total)}</b>
        </div>
        <div className="card py-2">
          <span className="text-[11px] uppercase tracking-wide text-slate-500">Win rate </span>
          <b>{shown.length ? `${Math.round((wins / shown.length) * 100)}% (${wins}/${shown.length})` : '—'}</b>
        </div>
        <div className="flex-1" />
        <select className="input w-auto" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">All years</option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
        <select className="input w-auto" value={stock} onChange={(e) => setStock(e.target.value)}>
          <option value="">All stocks</option>
          {symbols.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>

      {byMonth.length > 0 && (
        <div className="card mb-3">
          <div className="mb-2 text-xs font-semibold text-slate-500">Realized P&amp;L by month</div>
          <div className="flex items-end gap-2 overflow-x-auto" style={{ height: 96 }}>
            {byMonth.map(([month, v]) => (
              <div key={month} className="flex w-12 shrink-0 flex-col items-center justify-end text-[10px] text-slate-500" title={`${month}: ${inr(v)}`}>
                <div className={`w-6 rounded-t ${v >= 0 ? 'bg-gain' : 'bg-loss'}`} style={{ height: Math.max(3, (Math.abs(v) / maxAbs) * 64) }} />
                {month.slice(2)}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="px-3 py-2">Stock</th>
              <th className="px-3 py-2">Bought</th>
              <th className="px-3 py-2">Sold</th>
              <th className="px-3 py-2 text-right">Qty</th>
              <th className="px-3 py-2 text-right">Avg buy</th>
              <th className="px-3 py-2 text-right">Sell</th>
              <th className="px-3 py-2 text-right">Realized</th>
              <th className="hidden px-3 py-2 text-right md:table-cell">Held</th>
              <th className="hidden px-3 py-2 md:table-cell">vs PM</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const r = targetOf(c.symbol)
              const vs =
                r?.targetLow != null && c.avgSell >= r.targetLow
                  ? '✅ target hit'
                  : r?.stopLoss != null && c.avgSell <= r.stopLoss
                    ? '❌ stop hit'
                    : '—'
              return (
                <tr key={c.txId} className="border-b border-slate-100">
                  <td className="px-3 py-2.5 font-bold">{c.symbol}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{dstr(c.buyDate)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{dstr(c.sellDate)}</td>
                  <td className="px-3 py-2.5 text-right">{fmt(c.qty)}</td>
                  <td className="px-3 py-2.5 text-right">{fmt(c.avgBuy, 2)}</td>
                  <td className="px-3 py-2.5 text-right">{fmt(c.avgSell, 2)}</td>
                  <td className={`whitespace-nowrap px-3 py-2.5 text-right ${tone(c.pnl)}`}>
                    {inr(c.pnl)}
                    <div className="text-xs">{pct(c.pct * 100)}</div>
                  </td>
                  <td className="hidden px-3 py-2.5 text-right md:table-cell">{c.days} d</td>
                  <td className="hidden px-3 py-2.5 text-xs md:table-cell">{vs}</td>
                </tr>
              )
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={9} className="p-8 text-center text-slate-400">
                  {closed.length === 0 ? 'No sales recorded yet.' : 'No closed trades match.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
