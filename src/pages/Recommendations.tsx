import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  useClearManualPrice,
  useDeleteRecommendation,
  useImportRecommendations,
  usePrices,
  useRecommendations,
  useRefreshPrices,
  useSaveRecommendation,
  useSaveTransaction,
  useUpdateTargets,
  useSetDecision,
  useSetManualPrice,
  useSettings,
  useTransactions,
} from '../lib/api'
import { computePositions, recommendationStatus, type RecStatusKey } from '../domain/portfolio'
import type { Recommendation } from '../domain/recommendations'
import { dshort, fmt, pct, todayStr } from '../lib/format'
import Modal from '../components/Modal'
import PriceLadder from '../components/PriceLadder'
import StatusPill from '../components/StatusPill'
import RecForm from '../components/RecForm'
import RecDetail from '../components/RecDetail'
import CsvImport from '../components/CsvImport'
import GithubTokenForm from '../components/GithubTokenForm'
import TradeForm from '../components/TradeForm'
import TargetsImport from '../components/TargetsImport'
import { WORKFLOW_PAGE, getToken, triggerPriceUpdate } from '../lib/githubDispatch'

type View = { kind: 'add' } | { kind: 'edit'; id: string } | { kind: 'detail'; id: string } | { kind: 'csv' } | { kind: 'targets' } | { kind: 'token' } | { kind: 'trade'; id: string; type: 'BUY' | 'SELL' } | null
type Filter = 'all' | 'pending' | 'buyzone' | 'held' | 'attention' | 'inactive'

const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['pending', 'Pending decision'],
  ['buyzone', 'In buy zone'],
  ['held', 'Held'],
  ['attention', 'Needs attention'],
  ['inactive', 'Closed / skipped / expired'],
]
const range = (lo: number | null, hi: number | null): string =>
  lo === null || hi === null ? '—' : lo === hi ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`

const ATTENTION: RecStatusKey[] = ['stop_hit', 'target_hit', 'near_stop', 'below_stop']
const INACTIVE: RecStatusKey[] = ['closed', 'dismissed', 'expired']

export default function Recommendations() {
  const recsQ = useRecommendations()
  const pricesQ = usePrices()
  const txQ = useTransactions()
  const settingsQ = useSettings()
  const save = useSaveRecommendation()
  const saveTrade = useSaveTransaction()
  const updateTargets = useUpdateTargets()
  const del = useDeleteRecommendation()
  const importer = useImportRecommendations()
  const decide = useSetDecision()
  const refresh = useRefreshPrices()
  const setManual = useSetManualPrice()
  const clearManual = useClearManualPrice()

  const [view, setView] = useState<View>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [updating, setUpdating] = useState(false)
  const qc = useQueryClient()

  const recs = recsQ.data ?? []
  const prices = pricesQ.data ?? {}
  const settings = settingsQ.data ?? { capital: 1_000_000, nearStopPct: 3, nearTargetPct: 3 }
  const today = todayStr()

  const flash = (m: string) => {
    setNotice(m)
    window.setTimeout(() => setNotice(null), 4000)
  }

  // Starts the "Update prices" GitHub workflow, then re-reads Firestore a few times while it runs (~30-60 s).
  async function updatePrices() {
    if (!getToken()) {
      setView({ kind: 'token' })
      return
    }
    setUpdating(true)
    const res = await triggerPriceUpdate()
    if (!res.ok) {
      setUpdating(false)
      flash(res.message ?? 'Could not start the price update.')
      if (res.needsToken) setView({ kind: 'token' })
      return
    }
    flash('Price update started — new prices appear in about a minute.')
    ;[25, 45, 70].forEach((sec) => window.setTimeout(() => void qc.invalidateQueries({ queryKey: ['prices'] }), sec * 1000))
    window.setTimeout(() => setUpdating(false), 70_000)
  }

  const positions = useMemo(() => computePositions(txQ.data ?? []).positions, [txQ.data])

  const items = useMemo(
    () =>
      recs.map((r) => {
        const price = prices[r.symbol]
        const pos = positions[r.symbol]
        const held = (pos?.qty ?? 0) > 0
        const status = recommendationStatus(r, {
          price: price?.price ?? NaN,
          held,
          hadPosition: Boolean(pos),
          today,
          nearStopPct: settings.nearStopPct,
        })
        return { r, price, held, status }
      }),
    [recs, prices, positions, today, settings.nearStopPct],
  )

  const shown = items.filter(({ r, held, status }) => {
    const text = (r.symbol + ' ' + r.companyName).toLowerCase()
    if (q && !text.includes(q.toLowerCase())) return false
    switch (filter) {
      case 'pending':
        return r.decision === 'pending' && !held && status !== 'expired'
      case 'buyzone':
        return status === 'buy_zone'
      case 'held':
        return held
      case 'attention':
        return ATTENTION.includes(status)
      case 'inactive':
        return INACTIVE.includes(status)
      default:
        return true
    }
  })

  const latestAsOf = Object.values(prices)
    .map((p) => p.asOf)
    .filter((x): x is string => Boolean(x))
    .sort()
    .pop()

  const current = (id: string): Recommendation | undefined => recs.find((r) => r.id === id)
  const detailItem = view && 'id' in view ? items.find((i) => i.r.id === view.id) : undefined
  const err = (e: unknown) => (e instanceof Error ? e.message : e ? String((e as { message?: string }).message ?? e) : undefined)

  return (
    <div>
      <h1 className="text-2xl font-bold">Recommendations</h1>
      <p className="mb-4 text-slate-500">Tracking the PM's calls against live prices.</p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" onClick={() => setView({ kind: 'add' })}>
          + Add recommendation
        </button>
        <button className="btn" onClick={() => setView({ kind: 'csv' })}>
          ⬆ Import CSV
        </button>
        <button className="btn" disabled={recs.length === 0} onClick={() => setView({ kind: 'targets' })}>
          ⬆ Import targets
        </button>
        <button className="btn" disabled={updating || recs.length === 0} onClick={() => void updatePrices()}>
          {updating ? 'Updating…' : '⟳ Update prices'}
        </button>
        <button
          className="btn"
          disabled={refresh.isPending}
          title="Re-read the latest prices already saved (does not fetch new ones)"
          onClick={() => refresh.mutate([], { onSuccess: () => flash('Latest saved prices loaded') })}
        >
          {refresh.isPending ? 'Loading…' : 'Reload'}
        </button>
        <button className="text-xs text-slate-400 underline" onClick={() => setView({ kind: 'token' })}>
          {getToken() ? 'GitHub token' : 'Set up Update prices'}
        </button>
        <a className="text-xs text-slate-400 underline" href={WORKFLOW_PAGE} target="_blank" rel="noreferrer">
          Run on GitHub
        </a>
        <div className="flex-1" />
        <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
          {FILTERS.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <input className="input w-44" placeholder="Search stock…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {notice && <div className="mb-3 rounded-lg bg-slate-800 px-3 py-2 text-sm text-white">{notice}</div>}
      {refresh.isError && (
        <div className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Could not load prices ({err(refresh.error)}). You can set a manual price on any recommendation.
        </div>
      )}
      {latestAsOf && (
        <div className="mb-2 text-xs text-slate-400">
          Prices as of {new Date(latestAsOf).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} (delayed ~15 min; refreshed only when you click Update prices)
        </div>
      )}

      {recsQ.isLoading ? (
        <div className="card text-slate-500">Loading recommendations…</div>
      ) : recsQ.isError ? (
        <div className="card text-red-700">
          Could not load recommendations: {err(recsQ.error)}. Check that Firestore is created and the security rules are published (see README).
        </div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Stock</th>
                <th className="px-3 py-2 text-right">CMP</th>
                <th className="px-3 py-2">Buy zone</th>
                <th className="hidden px-3 py-2 md:table-cell">Stop</th>
                <th className="hidden px-3 py-2 md:table-cell">Target</th>
                <th className="hidden px-3 py-2 text-right md:table-cell">Alloc</th>
                <th className="hidden px-3 py-2 md:table-cell">Period</th>
                <th className="px-3 py-2">Status</th>
                <th className="hidden px-3 py-2 lg:table-cell">Position</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ r, price, status }) => {
                const change = price?.prevClose ? (price.price / price.prevClose - 1) * 100 : null
                return (
                  <tr
                    key={r.id}
                    className="cursor-pointer border-b border-slate-100 hover:bg-slate-50"
                    onClick={() => setView({ kind: 'detail', id: r.id })}
                  >
                    <td className="whitespace-nowrap px-3 py-3">{dshort(r.recDate)}</td>
                    <td className="px-3 py-3">
                      <div className="font-bold">{r.symbol}</div>
                      <div className="text-xs text-slate-400">{r.companyName}</div>
                      <div className="mt-0.5 text-xs text-slate-500 md:hidden">
                        {r.stopLoss !== null && <span>SL {fmt(r.stopLoss)}</span>}
                        {r.stopLoss !== null && r.targetLow !== null && ' · '}
                        {r.targetLow !== null && r.targetHigh !== null && <span>Target {range(r.targetLow, r.targetHigh)}</span>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right">
                      {price ? fmt(price.price, 2) : '—'}
                      {change != null && (
                        <div className={`text-xs ${change >= 0 ? 'text-gain' : 'text-loss'}`}>{pct(change, 2)}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{range(r.buyLow, r.buyHigh)}</td>
                    <td className="hidden px-3 py-3 md:table-cell">{r.stopLoss === null ? '—' : fmt(r.stopLoss)}</td>
                    <td className="hidden whitespace-nowrap px-3 py-3 md:table-cell">{range(r.targetLow, r.targetHigh)}</td>
                    <td className="hidden px-3 py-3 text-right md:table-cell">{r.allocationPct > 0 ? `${r.allocationPct}%` : '—'}</td>
                    <td className="hidden whitespace-nowrap px-3 py-3 md:table-cell">
                      {r.holdingText || (r.holdingMonths !== null ? `${r.holdingMonths} mo` : '—')}
                    </td>
                    <td className="px-3 py-3">
                      <StatusPill status={status} />
                    </td>
                    <td className="hidden px-3 py-3 lg:table-cell">
                      <PriceLadder r={r} price={price?.price ?? null} mini />
                    </td>
                  </tr>
                )
              })}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    {recs.length === 0 ? 'No recommendations yet — add one or import a CSV.' : 'No recommendations match.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {view?.kind === 'add' && (
        <Modal title="Add recommendation" onClose={() => setView(null)}>
          <RecForm
            saving={save.isPending}
            serverError={err(save.error)}
            onCancel={() => setView(null)}
            onSave={(input) =>
              save.mutate({ input }, { onSuccess: () => { setView(null); flash(`${input.symbol} recommendation added`) } })
            }
          />
        </Modal>
      )}

      {view?.kind === 'edit' && current(view.id) && (
        <Modal title="Edit recommendation" onClose={() => setView(null)}>
          <RecForm
            initial={current(view.id)}
            saving={save.isPending}
            serverError={err(save.error)}
            onCancel={() => setView({ kind: 'detail', id: view.id })}
            onSave={(input) =>
              save.mutate(
                { id: view.id, input },
                { onSuccess: () => { setView({ kind: 'detail', id: view.id }); flash(`${input.symbol} recommendation updated`) } },
              )
            }
          />
        </Modal>
      )}

      {view?.kind === 'trade' && current(view.id) && (
        <Modal title={view.type === 'SELL' ? 'Record sale' : 'Record buy'} onClose={() => setView({ kind: 'detail', id: view.id })}>
          <TradeForm
            defaults={{
              symbol: current(view.id)?.symbol,
              type: view.type,
              recId: view.id,
              price: prices[current(view.id)?.symbol ?? '']?.price,
            }}
            recs={recs}
            txs={txQ.data ?? []}
            saving={saveTrade.isPending}
            serverError={err(saveTrade.error)}
            onCancel={() => setView({ kind: 'detail', id: view.id })}
            onSave={(trade, markTaken) =>
              saveTrade.mutate(
                { trade, markTaken },
                { onSuccess: () => { setView({ kind: 'detail', id: view.id }); flash(`${trade.type} ${trade.symbol} recorded`) } },
              )
            }
          />
        </Modal>
      )}

      {view?.kind === 'token' && (
        <Modal title="Set up Update prices" onClose={() => setView(null)}>
          <GithubTokenForm onDone={() => setView(null)} />
        </Modal>
      )}

      {view?.kind === 'targets' && (
        <Modal title="Import target prices" onClose={() => setView(null)}>
          <TargetsImport
            recs={recs}
            importing={updateTargets.isPending}
            serverError={err(updateTargets.error)}
            onCancel={() => setView(null)}
            onApply={(updates) =>
              updateTargets.mutate(updates, { onSuccess: () => { setView(null); flash(`Updated targets on ${updates.length} recommendation(s)`) } })
            }
          />
        </Modal>
      )}

      {view?.kind === 'csv' && (
        <Modal title="Import recommendations (CSV)" onClose={() => setView(null)}>
          <CsvImport
            importing={importer.isPending}
            serverError={err(importer.error)}
            onCancel={() => setView(null)}
            onImport={(rows) =>
              importer.mutate(rows, { onSuccess: () => { setView(null); flash(`Imported ${rows.length} recommendation(s)`) } })
            }
          />
        </Modal>
      )}

      {view?.kind === 'detail' && detailItem && (
        <Modal title={detailItem.r.symbol} drawer onClose={() => setView(null)}>
          <RecDetail
            rec={detailItem.r}
            price={detailItem.price}
            status={detailItem.status}
            capital={settings.capital}
            txs={(txQ.data ?? []).filter((t) => t.symbol === detailItem.r.symbol)}
            busy={decide.isPending || setManual.isPending || clearManual.isPending}
            onEdit={() => setView({ kind: 'edit', id: detailItem.r.id })}
            onRecordTrade={(type) => setView({ kind: 'trade', id: detailItem.r.id, type })}
            onDelete={() => {
              const n = (txQ.data ?? []).filter((t) => t.symbol === detailItem.r.symbol).length
              const msg = `Delete the ${detailItem.r.symbol} recommendation?${n ? ` Your ${n} recorded trade(s) are kept.` : ''}`
              if (window.confirm(msg))
                del.mutate(detailItem.r.id, { onSuccess: () => { setView(null); flash(`${detailItem.r.symbol} recommendation deleted`) } })
            }}
            onDecision={(d) => decide.mutate({ id: detailItem.r.id, decision: d })}
            onSetPrice={(price) => setManual.mutate({ symbol: detailItem.r.symbol, price }, { onSuccess: () => flash('Manual price saved') })}
            onClearPrice={() => clearManual.mutate(detailItem.r.symbol, { onSuccess: () => flash('Using feed price again') })}
          />
        </Modal>
      )}
    </div>
  )
}
