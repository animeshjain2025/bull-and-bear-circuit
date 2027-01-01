import { useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  usePrices,
  useRecommendations,
  useResearch,
  useResearchNote,
  useSaveOverview,
  useSettings,
  useTransactions,
} from '../lib/api'
import { computePositions, recommendationStatus } from '../domain/portfolio'
import { CRORE, computePeg, computeRoce, quarterGrowth, trimWords } from '../domain/research'
import { dstr, fmt, pct, todayStr } from '../lib/format'
import { RESEARCH_WORKFLOW_PAGE, getToken, triggerWorkflow } from '../lib/githubDispatch'
import GithubTokenForm from '../components/GithubTokenForm'
import Modal from '../components/Modal'
import PriceLadder from '../components/PriceLadder'
import StatusPill from '../components/StatusPill'

const DASH = '—'
const quarterLabel = (p: string) => new Date(p + 'T00:00:00').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
const cr = (v: number | null): string => {
  if (v === null) return DASH
  const x = Math.abs(v) / CRORE
  return `${v < 0 ? '-' : ''}₹${fmt(x, x < 100 ? 1 : 0)} cr`
}
const range = (lo: number | null, hi: number | null): string =>
  lo === null || hi === null ? DASH : lo === hi ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`

function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="card mb-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="font-bold">{title}</h2>
        {note && <span className="text-xs text-slate-400">{note}</span>}
      </div>
      {children}
    </section>
  )
}

function Chip({ label, value, sub }: { label: string; value: number | null; sub: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`text-lg font-bold ${value === null ? 'text-slate-300' : value >= 0 ? 'text-gain' : 'text-loss'}`}>
        {value === null ? DASH : pct(value, 1)}
      </div>
      <div className="text-xs text-slate-400">{sub}</div>
    </div>
  )
}

function Ratio({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`text-lg font-bold ${value === DASH ? 'text-slate-300' : ''}`}>{value}</div>
      {sub && <div className="text-xs text-slate-400">{sub}</div>}
    </div>
  )
}

export default function Research() {
  const { symbol = '' } = useParams()
  const sym = symbol.toUpperCase()
  const qc = useQueryClient()

  const researchQ = useResearch(sym)
  const noteQ = useResearchNote(sym)
  const saveOverview = useSaveOverview()
  const recsQ = useRecommendations()
  const pricesQ = usePrices()
  const txQ = useTransactions()
  const settingsQ = useSettings()

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [tokenOpen, setTokenOpen] = useState(false)

  const doc = researchQ.data ?? null
  const rec = (recsQ.data ?? []).find((r) => r.symbol === sym)
  const price = pricesQ.data?.[sym]
  const nearStopPct = settingsQ.data?.nearStopPct ?? 3

  const status = useMemo(() => {
    if (!rec) return null
    const pos = computePositions(txQ.data ?? []).positions[sym]
    return recommendationStatus(rec, {
      price: price?.price ?? NaN,
      held: (pos?.qty ?? 0) > 0,
      hadPosition: Boolean(pos),
      today: todayStr(),
      nearStopPct,
    })
  }, [rec, txQ.data, price, sym, nearStopPct])

  const growth = useMemo(() => quarterGrowth(doc?.quarters ?? []), [doc])
  const financial = doc?.kind === 'financial'
  const roce = doc ? (financial ? null : computeRoce(doc.annual)) : null
  const peg = doc ? (doc.ratios.peg ?? computePeg(doc.ratios.pe, doc.annual)) : null
  const pegCalculated = doc !== null && doc.ratios.peg === null && peg !== null

  const saved = noteQ.data?.overview ?? ''
  const fallback = doc?.description ? trimWords(doc.description, 50) : ''
  const overview = saved || fallback

  const flash = (m: string) => {
    setNotice(m)
    window.setTimeout(() => setNotice(null), 5000)
  }

  async function refresh() {
    if (!getToken()) {
      setTokenOpen(true)
      return
    }
    setBusy(true)
    const res = await triggerWorkflow('research.yml', { symbol: sym })
    if (!res.ok) {
      setBusy(false)
      flash(res.message ?? 'Could not start the research update.')
      if (res.needsToken) setTokenOpen(true)
      return
    }
    flash('Research update started — new data appears in about a minute.')
    ;[30, 60, 90].forEach((s) => window.setTimeout(() => void qc.invalidateQueries({ queryKey: ['research', sym] }), s * 1000))
    window.setTimeout(() => setBusy(false), 90_000)
  }

  const cols = (doc?.quarters ?? []).slice(-5)
  const g = growth
  const noData = !researchQ.isLoading && !doc

  return (
    <div>
      <Link className="text-sm text-slate-500 hover:text-slate-900" to="/recommendations">
        ← Recommendations
      </Link>

      <div className="mb-3 mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{sym}</h1>
        <span className="text-slate-500">{rec?.companyName}</span>
        {status && <StatusPill status={status} />}
        {price && <b className="text-lg">₹{fmt(price.price, 2)}</b>}
        <div className="flex-1" />
        <button className="btn" disabled={busy} onClick={() => void refresh()}>
          {busy ? 'Updating…' : '⟳ Refresh research'}
        </button>
      </div>

      {notice && <div className="mb-3 rounded-lg bg-slate-800 px-3 py-2 text-sm text-white">{notice}</div>}

      {rec && (
        <Section title="PM's call">
          <PriceLadder r={rec} price={price?.price ?? null} />
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
            <span>Buy {range(rec.buyLow, rec.buyHigh)}</span>
            <span>Stop {rec.stopLoss === null ? DASH : fmt(rec.stopLoss)}</span>
            <span>Target {range(rec.targetLow, rec.targetHigh)}</span>
            <span>Recommended {dstr(rec.recDate)}</span>
          </div>
        </Section>
      )}

      <Section title="Company overview" note={saved ? 'your text' : fallback ? 'trimmed from Yahoo description' : undefined}>
        {editing ? (
          <div className="space-y-2">
            <textarea className="input h-28" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="flex gap-2">
              <button
                className="btn btn-primary"
                disabled={saveOverview.isPending}
                onClick={() => saveOverview.mutate({ symbol: sym, overview: draft.trim() }, { onSuccess: () => setEditing(false) })}
              >
                {saveOverview.isPending ? 'Saving…' : 'Save'}
              </button>
              <button className="btn" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm leading-relaxed">
              {overview || <span className="text-slate-400">No overview yet. Write one with Edit, or import overviews from Settings.</span>}
            </p>
            <button
              className="mt-2 text-xs text-slate-400 underline"
              onClick={() => {
                setDraft(overview)
                setEditing(true)
              }}
            >
              Edit
            </button>
            {doc && (doc.sector || doc.industry) && (
              <div className="mt-1 text-xs text-slate-400">{[doc.sector, doc.industry].filter(Boolean).join(' · ')}</div>
            )}
          </>
        )}
      </Section>

      {researchQ.isLoading && <div className="card text-slate-500">Loading research…</div>}
      {researchQ.isError && (
        <div className="card text-red-700">
          Could not load research data. If you just added this feature, publish the updated Firestore rules (see README).
        </div>
      )}

      {noData && !researchQ.isError && (
        <div className="card mb-4 text-sm text-slate-600">
          No research data has been fetched for {sym} yet. Click <b>Refresh research</b> (or run{' '}
          <a className="underline" href={RESEARCH_WORKFLOW_PAGE} target="_blank" rel="noreferrer">
            Update research on GitHub
          </a>
          ) and wait about a minute.
        </div>
      )}

      {doc && doc.kind === 'etf' && (
        <div className="card mb-4 text-sm text-slate-600">{sym} is an ETF / fund, so company financials and ratios don't apply. Recent news is below.</div>
      )}
      {doc && doc.kind === 'unknown' && (
        <div className="card mb-4 text-sm text-slate-600">
          Yahoo Finance has no company data for {sym} — it may not be listed yet (for example an IPO), or the symbol differs. Recent news is below.
        </div>
      )}

      {doc && (doc.kind === 'equity' || doc.kind === 'financial') && (
        <>
          <Section title="Financials" note="₹ crore · Yahoo Finance · may differ slightly from company filings">
            {cols.length === 0 ? (
              <p className="text-sm text-slate-400">Yahoo returned no quarterly figures for this stock.</p>
            ) : (
              <>
                <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
                  <Chip label="Revenue Q-o-Q" value={g.revenueQoQ} sub={g.previous ? `vs ${quarterLabel(g.previous.period)}` : 'prior quarter not available'} />
                  <Chip label="Revenue Y-o-Y" value={g.revenueYoY} sub={g.yearAgo ? `vs ${quarterLabel(g.yearAgo.period)}` : 'year-ago quarter not available'} />
                  <Chip label="Profit Q-o-Q" value={g.patQoQ} sub={g.previous ? `vs ${quarterLabel(g.previous.period)}` : 'prior quarter not available'} />
                  <Chip label="Profit Y-o-Y" value={g.patYoY} sub={g.yearAgo ? `vs ${quarterLabel(g.yearAgo.period)}` : 'year-ago quarter not available'} />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-right text-[11px] uppercase tracking-wide text-slate-500">
                        <th className="py-1.5 pr-3 text-left" />
                        {cols.map((c) => (
                          <th key={c.period} className="whitespace-nowrap px-2 py-1.5">
                            {quarterLabel(c.period)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(
                        [
                          ['Revenue', (c: (typeof cols)[number]) => c.revenue],
                          ['EBITDA', (c: (typeof cols)[number]) => (financial ? null : c.ebitda)],
                          ['Profit (PAT)', (c: (typeof cols)[number]) => c.pat],
                        ] as const
                      ).map(([label, pick]) => (
                        <tr key={label} className="border-b border-slate-100 text-right">
                          <td className="py-2 pr-3 text-left font-medium">
                            {label}
                            {label === 'EBITDA' && financial && <span className="ml-1 text-xs font-normal text-slate-400">n/a for banks &amp; NBFCs</span>}
                          </td>
                          {cols.map((c) => (
                            <td key={c.period} className="whitespace-nowrap px-2 py-2">
                              {cr(pick(c))}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  Yahoo only keeps about five recent quarters. Each refresh saves what it sees, so year-on-year figures appear once the year-ago quarter has been captured.
                </p>
              </>
            )}
          </Section>

          <Section title="Key ratios" note="trailing, from Yahoo Finance">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
              <Ratio label="PE ratio" value={doc.ratios.pe === null ? DASH : doc.ratios.pe.toFixed(1)} />
              <Ratio label="PEG ratio" value={peg === null ? DASH : peg.toFixed(2)} sub={pegCalculated ? 'calculated from profit growth' : undefined} />
              <Ratio
                label="ROCE"
                value={financial ? 'n/a' : roce === null ? DASH : `${roce.toFixed(1)}%`}
                sub={financial ? 'not meaningful for banks & NBFCs' : roce !== null ? 'calculated: EBIT ÷ capital employed' : undefined}
              />
              <Ratio label="ROE" value={doc.ratios.roe === null ? DASH : `${doc.ratios.roe.toFixed(1)}%`} />
              <Ratio label="Book value / share" value={doc.ratios.bookValue === null ? DASH : `₹${fmt(doc.ratios.bookValue, 1)}`} />
              <Ratio
                label="Free cash flow"
                value={financial ? 'n/a' : cr(doc.ratios.fcf)}
                sub={financial ? 'not meaningful for banks & NBFCs' : undefined}
              />
            </div>
          </Section>
        </>
      )}

      {doc && (
        <Section title="Recent news" note="Google News · last 30 days">
          {doc.news.length === 0 ? (
            <p className="text-sm text-slate-400">No recent headlines found.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {doc.news.map((n) => (
                <li key={n.url} className="py-2 text-sm">
                  <a className="font-medium hover:underline" href={n.url} target="_blank" rel="noreferrer">
                    {n.title}
                  </a>
                  <div className="text-xs text-slate-400">
                    {n.source}
                    {n.publishedAt ? ` · ${new Date(n.publishedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {doc && (
        <p className="mb-8 text-xs text-slate-400">
          Data as of {new Date(doc.asOf).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. Sources: Yahoo Finance (unofficial, may be
          incomplete) and Google News. For reading alongside the PM's call — not investment advice.
          {doc.errors.length > 0 && <span className="text-amber-700"> Some parts could not be fetched: {doc.errors.join('; ')}.</span>}
        </p>
      )}

      {tokenOpen && (
        <Modal title="Set up Update prices" onClose={() => setTokenOpen(false)}>
          <GithubTokenForm onDone={() => setTokenOpen(false)} />
        </Modal>
      )}
    </div>
  )
}
