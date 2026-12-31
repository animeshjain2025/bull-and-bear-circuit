import { useMemo, useState } from 'react'
import { useDeleteTransaction, useRecommendations, useSaveTransaction, useTransactions } from '../lib/api'
import { deleteWouldOversell, hasOversell, type Transaction } from '../domain/portfolio'
import { dstr, fmt, inr } from '../lib/format'
import Modal from '../components/Modal'
import TradeForm from '../components/TradeForm'

type View = { kind: 'add' } | { kind: 'edit'; id: string } | null

const err = (e: unknown) => (e instanceof Error ? e.message : e ? String((e as { message?: string }).message ?? e) : undefined)

function csvCell(v: string | number): string {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export default function Transactions() {
  const txQ = useTransactions()
  const recsQ = useRecommendations()
  const save = useSaveTransaction()
  const del = useDeleteTransaction()

  const [view, setView] = useState<View>(null)
  const [stock, setStock] = useState('')
  const [type, setType] = useState<'' | 'BUY' | 'SELL'>('')
  const [notice, setNotice] = useState<string | null>(null)

  const txs = txQ.data ?? []
  const recs = recsQ.data ?? []
  const flash = (m: string) => {
    setNotice(m)
    window.setTimeout(() => setNotice(null), 4000)
  }

  const symbols = useMemo(() => Array.from(new Set(txs.map((t) => t.symbol))).sort(), [txs])
  const shown = useMemo(
    () =>
      txs
        .filter((t) => (!stock || t.symbol === stock) && (!type || t.type === type))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [txs, stock, type],
  )
  const recDate = (id?: string | null) => recs.find((r) => r.id === id)?.recDate

  function onDelete(t: Transaction) {
    if (deleteWouldOversell(txs, t.id)) {
      window.alert(
        `Cannot delete this ${t.type}: a later sale of ${t.symbol} depends on it, so the holding would go negative. Delete or edit the later sale first.`,
      )
      return
    }
    if (window.confirm(`Delete ${t.type} ${t.symbol} ${fmt(t.qty)} @ ${fmt(t.price, 2)}? Holdings and P&L will be recalculated.`)) {
      del.mutate(t.id, { onSuccess: () => flash('Trade deleted') })
    }
  }

  function exportCsv() {
    const head = ['date', 'type', 'symbol', 'qty', 'price', 'fees', 'amount', 'notes']
    const rows = [...txs]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((t) => [t.date, t.type, t.symbol, t.qty, t.price, t.fees, t.qty * t.price, t.notes ?? ''])
    const text = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'transactions.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const editing = view?.kind === 'edit' ? txs.find((t) => t.id === view.id) : undefined

  return (
    <div>
      <h1 className="text-2xl font-bold">Transactions</h1>
      <p className="mb-4 text-slate-500">Every buy and sell you have made. Holdings and P&amp;L are calculated from this ledger.</p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" onClick={() => setView({ kind: 'add' })}>
          + Record trade
        </button>
        <button className="btn" disabled={txs.length === 0} onClick={exportCsv}>
          ⬇ Export CSV
        </button>
        <div className="flex-1" />
        <select className="input w-auto" value={stock} onChange={(e) => setStock(e.target.value)}>
          <option value="">All stocks</option>
          {symbols.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select className="input w-auto" value={type} onChange={(e) => setType(e.target.value as '' | 'BUY' | 'SELL')}>
          <option value="">Buy &amp; sell</option>
          <option value="BUY">Buys</option>
          <option value="SELL">Sells</option>
        </select>
      </div>

      {notice && <div className="mb-3 rounded-lg bg-slate-800 px-3 py-2 text-sm text-white">{notice}</div>}
      {hasOversell(txs) && (
        <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          ⚠ Your ledger has a sale larger than the shares held on that date. Check the dates and quantities — Holdings ignores the invalid sale.
        </div>
      )}
      {del.isError && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">⚠ {err(del.error)}</div>}

      {txQ.isLoading ? (
        <div className="card text-slate-500">Loading trades…</div>
      ) : txQ.isError ? (
        <div className="card text-red-700">Could not load trades: {err(txQ.error)}</div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Stock</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Price</th>
                <th className="hidden px-3 py-2 text-right md:table-cell">Fees</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="hidden px-3 py-2 md:table-cell">PM rec</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <tr key={t.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="whitespace-nowrap px-3 py-2.5">{dstr(t.date)}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        t.type === 'BUY' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {t.type}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-bold">{t.symbol}</td>
                  <td className="px-3 py-2.5 text-right">{fmt(t.qty)}</td>
                  <td className="px-3 py-2.5 text-right">{fmt(t.price, 2)}</td>
                  <td className="hidden px-3 py-2.5 text-right md:table-cell">{t.fees ? fmt(t.fees, 2) : '—'}</td>
                  <td className="px-3 py-2.5 text-right">{inr(t.qty * t.price)}</td>
                  <td className="hidden px-3 py-2.5 text-xs text-slate-500 md:table-cell">
                    {t.recId && recDate(t.recId) ? `✔ ${dstr(recDate(t.recId) as string)}` : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <button className="px-1.5 text-slate-500 hover:text-slate-900" title="Edit" onClick={() => setView({ kind: 'edit', id: t.id })}>
                      ✎
                    </button>
                    <button className="px-1.5 text-slate-500 hover:text-loss" title="Delete" onClick={() => onDelete(t)}>
                      🗑
                    </button>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    {txs.length === 0 ? 'No trades yet — click "Record trade" when you buy or sell a stock.' : 'No trades match.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {view && (view.kind === 'add' || editing) && (
        <Modal title={view.kind === 'add' ? 'Record trade' : 'Edit trade'} onClose={() => setView(null)}>
          <TradeForm
            initial={editing}
            recs={recs}
            txs={txs}
            saving={save.isPending}
            serverError={err(save.error)}
            onCancel={() => setView(null)}
            onSave={(trade, markTaken) =>
              save.mutate(
                { id: editing?.id, trade, markTaken },
                { onSuccess: () => { setView(null); flash(editing ? 'Trade updated' : `${trade.type} ${trade.symbol} recorded`) } },
              )
            }
          />
        </Modal>
      )}
    </div>
  )
}
