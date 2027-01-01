import { useEffect, useState, type FormEvent } from 'react'
import { useImportOverviews, useRecommendations, useSaveSettings, useSettings, useTransactions } from '../lib/api'
import { useAuth } from '../lib/auth'
import { fmt } from '../lib/format'
import GithubTokenForm from '../components/GithubTokenForm'
import Modal from '../components/Modal'
import OverviewsImport from '../components/OverviewsImport'
import { RESEARCH_WORKFLOW_PAGE, getToken, triggerWorkflow } from '../lib/githubDispatch'

export default function Settings() {
  const { user, signOut } = useAuth()
  const settingsQ = useSettings()
  const save = useSaveSettings()
  const recsQ = useRecommendations()
  const txQ = useTransactions()

  const [capital, setCapital] = useState('')
  const [nearStop, setNearStop] = useState('')
  const [nearTarget, setNearTarget] = useState('')
  const [saved, setSaved] = useState(false)
  const [tokenOpen, setTokenOpen] = useState(false)
  const [overviewsOpen, setOverviewsOpen] = useState(false)
  const [researchMsg, setResearchMsg] = useState<string | null>(null)
  const importOverviews = useImportOverviews()

  useEffect(() => {
    if (settingsQ.data) {
      setCapital(String(settingsQ.data.capital))
      setNearStop(String(settingsQ.data.nearStopPct))
      setNearTarget(String(settingsQ.data.nearTargetPct))
    }
  }, [settingsQ.data])

  const cap = Number(capital)
  const ns = Number(nearStop)
  const nt = Number(nearTarget)
  const errors: string[] = []
  if (!(cap > 0)) errors.push('Investable capital must be greater than 0.')
  if (!(ns >= 0 && ns <= 50)) errors.push('Near-stop % must be between 0 and 50.')
  if (!(nt >= 0 && nt <= 50)) errors.push('Near-target % must be between 0 and 50.')

  function submit(e: FormEvent) {
    e.preventDefault()
    if (errors.length) return
    save.mutate(
      { capital: cap, nearStopPct: ns, nearTargetPct: nt },
      {
        onSuccess: () => {
          setSaved(true)
          window.setTimeout(() => setSaved(false), 3000)
        },
      },
    )
  }

  function backup() {
    const data = {
      exportedAt: new Date().toISOString(),
      settings: settingsQ.data,
      recommendations: recsQ.data ?? [],
      transactions: txQ.data ?? [],
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `bull-and-bear-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const err = save.error instanceof Error ? save.error.message : undefined

  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-bold">Settings</h1>
      <p className="mb-4 text-slate-500">Used for allocation and alerts.</p>

      <form onSubmit={submit} className="card mb-4 grid gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
          Investable capital (₹)
          <input className="input font-normal text-slate-900" type="number" min="1" step="1000" value={capital} onChange={(e) => setCapital(e.target.value)} />
          <span className="font-normal text-slate-400">
            The total you plan to invest. The PM's allocation % is applied to this ({cap > 0 ? `₹${fmt(cap)}` : '—'}), and the Dashboard shows holdings as a share of it.
          </span>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
          "Near stop loss" distance (%)
          <input className="input font-normal text-slate-900" type="number" min="0" max="50" step="0.5" value={nearStop} onChange={(e) => setNearStop(e.target.value)} />
          <span className="font-normal text-slate-400">Flag a stock when its price is within this % above the stop loss.</span>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
          "Near target" distance (%)
          <input className="input font-normal text-slate-900" type="number" min="0" max="50" step="0.5" value={nearTarget} onChange={(e) => setNearTarget(e.target.value)} />
          <span className="font-normal text-slate-400">Flag a held stock when its price is within this % below the target.</span>
        </label>
        {errors.map((x) => (
          <div key={x} className="rounded-lg bg-red-50 p-2 text-sm text-red-700">
            ⚠ {x}
          </div>
        ))}
        {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">⚠ {err}</div>}
        <div className="flex items-center gap-3">
          <button className="btn btn-primary" disabled={save.isPending || errors.length > 0}>
            {save.isPending ? 'Saving…' : 'Save settings'}
          </button>
          {saved && <span className="text-sm text-gain">Saved ✓</span>}
        </div>
      </form>

      <section className="card mb-4">
        <h2 className="mb-1 font-bold">Backup</h2>
        <p className="mb-3 text-sm text-slate-500">
          Download all your recommendations, trades and settings as one JSON file. It contains your private data — keep it out of the GitHub repository.
        </p>
        <button className="btn" disabled={recsQ.isLoading || txQ.isLoading} onClick={backup}>
          ⬇ Download backup (JSON)
        </button>
      </section>

      <section className="card mb-4">
        <h2 className="mb-1 font-bold">Price updates</h2>
        <p className="mb-3 text-sm text-slate-500">
          Prices refresh only when you click Update prices. GitHub token: {getToken() ? 'saved in this browser' : 'not set'}.
        </p>
        <button className="btn" onClick={() => setTokenOpen(true)}>
          {getToken() ? 'Change / remove token' : 'Set up Update prices'}
        </button>
      </section>

      <section className="card mb-4">
        <h2 className="mb-1 font-bold">Research</h2>
        <p className="mb-3 text-sm text-slate-500">
          Each stock's Research page shows an overview, financials, ratios and news. Import your own overviews from a CSV, and refresh the
          financials and news for every stock (takes a few minutes; needs the GitHub token above).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn" onClick={() => setOverviewsOpen(true)}>
            ⬆ Import overviews
          </button>
          <button
            className="btn"
            onClick={async () => {
              if (!getToken()) return setTokenOpen(true)
              const res = await triggerWorkflow('research.yml')
              setResearchMsg(res.ok ? 'Started — data for all stocks refreshes over the next few minutes.' : (res.message ?? 'Could not start the update.'))
            }}
          >
            ⟳ Refresh research for all stocks
          </button>
          <a className="text-xs text-slate-400 underline" href={RESEARCH_WORKFLOW_PAGE} target="_blank" rel="noreferrer">
            Run on GitHub
          </a>
        </div>
        {researchMsg && <p className="mt-2 text-sm text-slate-600">{researchMsg}</p>}
      </section>

      <section className="card">
        <h2 className="mb-1 font-bold">Account</h2>
        <p className="mb-3 text-sm text-slate-500">Signed in as {user?.email}.</p>
        <button className="btn" onClick={() => void signOut()}>
          Sign out
        </button>
      </section>

      {overviewsOpen && (
        <Modal title="Import company overviews" onClose={() => setOverviewsOpen(false)}>
          <OverviewsImport
            knownSymbols={(recsQ.data ?? []).map((r) => r.symbol)}
            importing={importOverviews.isPending}
            serverError={importOverviews.error instanceof Error ? importOverviews.error.message : undefined}
            onCancel={() => setOverviewsOpen(false)}
            onApply={(rows) => importOverviews.mutate(rows, { onSuccess: () => { setOverviewsOpen(false); setResearchMsg(`Saved ${rows.length} overview(s).`) } })}
          />
        </Modal>
      )}

      {tokenOpen && (
        <Modal title="Set up Update prices" onClose={() => setTokenOpen(false)}>
          <GithubTokenForm onDone={() => setTokenOpen(false)} />
        </Modal>
      )}
    </div>
  )
}
