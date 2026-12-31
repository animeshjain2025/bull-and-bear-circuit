import { useMemo, useState } from 'react'
import { usePrices, useRecommendations, useSaveTransaction, useSettings, useTransactions } from '../lib/api'
import { computePositions, recommendationStatus } from '../domain/portfolio'
import type { Recommendation } from '../domain/recommendations'
import { fmt, inr, pct, todayStr } from '../lib/format'
import Modal from '../components/Modal'
import StatusPill from '../components/StatusPill'
import TradeForm, { type TradeDefaults } from '../components/TradeForm'

const err = (e: unknown) => (e instanceof Error ? e.message : e ? String((e as { message?: string }).message ?? e) : undefined)
const tone = (n: number) => (n >= 0 ? 'text-gain' : 'text-loss')

export default function Holdings() {
  const txQ = useTransactions()
  const recsQ = useRecommendations()
  const pricesQ = usePrices()
  const settingsQ = useSettings()
  const save = useSaveTransaction()

  const [form, setForm] = useState<TradeDefaults | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const txs = txQ.data ?? []
  const recs = recsQ.data ?? []
  const prices = pricesQ.data ?? {}
  const settings = settingsQ.data ?? { capital: 1_000_000, nearStopPct: 3, nearTargetPct: 3 }
  const today = todayStr()

  const rows = useMemo(() => {
    const { positions } = computePositions(txs)
    const recFor = (symbol: string): Recommendation | undefined => {
      // Prefer the recommendation the latest buy was linked to, else the newest one for the symbol.
      const lastLinked = [...txs]
        .filter((t) => t.symbol === symbol && t.type === 'BUY' && t.recId)
        .sort((a, b) => b.date.localeCompare(a.date))[0]
      return recs.find((r) => r.id === lastLinked?.recId) ?? recs.find((r) => r.symbol === symbol)
    }
    return Object.values(positions)
      .filter((p) => p.qty > 0)
      .map((p) => {
        const price = prices[p.symbol]
        const rec = recFor(p.symbol)
        const value = price ? price.price * p.qty : null
        const unreal = value !== null ? value - p.cost : null
        const unrealPct = unreal !== null ? (unreal / p.cost) * 100 : null
        const day = price?.prevClose ? (price.price / price.prevClose - 1) * 100 : null
        const status = rec
          ? recommendationStatus(rec, {
              price: price?.price ?? NaN,
              held: true,
              hadPosition: true,
              today,
              nearStopPct: settings.nearStopPct,
            })
          : null
        return { p, price, rec, value, unreal, unrealPct, day, status }
      })
      .sort((a, b) => b.p.cost - a.p.cost)
  }, [txs, recs, prices, today, settings.nearStopPct])

  const totals = useMemo(() => {
    const invested = rows.reduce((s, r) => s + r.p.cost, 0)
    const priced = rows.filter((r) => r.value !== null)
    const value = priced.reduce((s, r) => s + (r.value ?? 0), 0)
    const costOfPriced = priced.reduce((s, r) => s + r.p.cost, 0)
    const unreal = value - costOfPriced
    const dayPnl = priced.reduce((s, r) => s + (r.price?.prevClose ? (r.price.price - r.price.prevClose) * r.p.qty : 0), 0)
    const realized = Object.values(computePositions(txs).positions).reduce((s, p) => s + p.realized, 0)
    return { invested, value, unreal, unrealPct: costOfPriced ? (unreal / costOfPriced) * 100 : 0, dayPnl, realized, missing: rows.length - priced.length }
  }, [rows, txs])

  const flash = (m: string) => {
    setNotice(m)
    window.setTimeout(() => setNotice(null), 4000)
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">Holdings</h1>
      <p className="mb-4 text-slate-500">What you own now, at average cost, against current prices and the PM's plan.</p>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: 'Invested', value: inr(totals.invested), cls: '' },
          { label: 'Current value', value: rows.length ? inr(totals.value) : '—', cls: '' },
          { label: 'Unrealized P&L', value: rows.length ? `${inr(totals.unreal)} (${pct(totals.unrealPct)})` : '—', cls: tone(totals.unreal) },
          { label: 'Realized P&L (all time)', value: inr(totals.realized), cls: tone(totals.realized) },
        ].map((k) => (
          <div key={k.label} className="card">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">{k.label}</div>
            <div className={`text-lg font-bold ${k.cls}`}>{k.value}</div>
          </div>
        ))}
      </div>

      <div className="mb-3 flex items-center gap-2">
        <button className="btn btn-primary" onClick={() => setForm({})}>
          + Record trade
        </button>
        {rows.length > 0 && rows.some((r) => r.price) && (
          <span className="text-xs text-slate-400">
            Today: <span className={tone(totals.dayPnl)}>{inr(totals.dayPnl)}</span>
          </span>
        )}
      </div>

      {notice && <div className="mb-3 rounded-lg bg-slate-800 px-3 py-2 text-sm text-white">{notice}</div>}
      {totals.missing > 0 && (
        <div className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {totals.missing} holding(s) have no price yet — totals exclude them. Use Update prices on the Recommendations tab, or set a manual price.
        </div>
      )}

      {txQ.isLoading ? (
        <div className="card text-slate-500">Loading holdings…</div>
      ) : txQ.isError ? (
        <div className="card text-red-700">Could not load trades: {err(txQ.error)}</div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Stock</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Avg cost</th>
                <th className="px-3 py-2 text-right">CMP</th>
                <th className="hidden px-3 py-2 text-right md:table-cell">Invested</th>
                <th className="hidden px-3 py-2 text-right md:table-cell">Value</th>
                <th className="px-3 py-2 text-right">Unrealized</th>
                <th className="hidden px-3 py-2 text-right lg:table-cell">Day</th>
                <th className="hidden px-3 py-2 lg:table-cell">vs PM plan</th>
                <th className="hidden px-3 py-2 text-right lg:table-cell">Alloc</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, price, rec, value, unreal, unrealPct, day, status }) => {
                const allocActual = settings.capital > 0 ? (p.cost / settings.capital) * 100 : 0
                return (
                  <tr key={p.symbol} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-3">
                      <div className="font-bold">{p.symbol}</div>
                      <div className="text-xs text-slate-400">{rec?.companyName}</div>
                    </td>
                    <td className="px-3 py-3 text-right">{fmt(p.qty)}</td>
                    <td className="px-3 py-3 text-right">{fmt(p.avg, 2)}</td>
                    <td className="px-3 py-3 text-right">{price ? fmt(price.price, 2) : '—'}</td>
                    <td className="hidden px-3 py-3 text-right md:table-cell">{inr(p.cost)}</td>
                    <td className="hidden px-3 py-3 text-right md:table-cell">{value !== null ? inr(value) : '—'}</td>
                    <td className={`whitespace-nowrap px-3 py-3 text-right ${unreal !== null ? tone(unreal) : 'text-slate-400'}`}>
                      {unreal !== null && unrealPct !== null ? (
                        <>
                          {inr(unreal)}
                          <div className="text-xs">{pct(unrealPct)}</div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className={`hidden px-3 py-3 text-right lg:table-cell ${day !== null ? tone(day) : 'text-slate-400'}`}>
                      {day !== null ? pct(day, 2) : '—'}
                    </td>
                    <td className="hidden px-3 py-3 lg:table-cell">
                      {status ? (
                        <div>
                          <StatusPill status={status} />
                          <div className="mt-0.5 text-xs text-slate-400">
                            {rec?.stopLoss != null ? `SL ${fmt(rec.stopLoss)}` : ''}
                            {rec?.stopLoss != null && rec?.targetLow != null ? ' · ' : ''}
                            {rec?.targetLow != null ? `T ${fmt(rec.targetLow)}` : ''}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">own idea</span>
                      )}
                    </td>
                    <td className="hidden px-3 py-3 text-right text-xs lg:table-cell">
                      {allocActual.toFixed(1)}%{rec && rec.allocationPct > 0 ? <span className="text-slate-400"> / {rec.allocationPct}%</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right">
                      <button
                        className="btn mr-1 px-2 py-1 text-xs"
                        onClick={() => setForm({ symbol: p.symbol, type: 'BUY', recId: rec?.id ?? null, price: price?.price })}
                      >
                        Buy
                      </button>
                      <button
                        className="btn px-2 py-1 text-xs"
                        onClick={() => setForm({ symbol: p.symbol, type: 'SELL', recId: rec?.id ?? null, price: price?.price })}
                      >
                        Sell
                      </button>
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-slate-400">
                    No open holdings. Record a buy to start tracking it here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <Modal title={form.type === 'SELL' ? 'Record sale' : 'Record trade'} onClose={() => setForm(null)}>
          <TradeForm
            defaults={form}
            recs={recs}
            txs={txs}
            saving={save.isPending}
            serverError={err(save.error)}
            onCancel={() => setForm(null)}
            onSave={(trade, markTaken) =>
              save.mutate({ trade, markTaken }, { onSuccess: () => { setForm(null); flash(`${trade.type} ${trade.symbol} recorded`) } })
            }
          />
        </Modal>
      )}
    </div>
  )
}
