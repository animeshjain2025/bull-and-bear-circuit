import { useMemo, useState } from 'react'
import type { Recommendation } from '../domain/recommendations'
import { matchTargets, parseTargetsCsv, type TargetUpdate } from '../domain/targets'
import { fmt } from '../lib/format'

const SAMPLE = `symbol,date,targetLow,targetHigh
SBIN,2026-12-30,900,950`

interface Props {
  recs: Recommendation[]
  importing: boolean
  serverError?: string
  onApply: (updates: TargetUpdate[]) => void
  onCancel: () => void
}

export default function TargetsImport({ recs, importing, serverError, onApply, onCancel }: Props) {
  const [text, setText] = useState(SAMPLE)
  const result = useMemo(() => {
    const parsed = parseTargetsCsv(text)
    const matched = matchTargets(parsed.rows, recs)
    return { updates: matched.updates, problems: [...parsed.errors, ...matched.problems].sort((a, b) => a.line - b.line) }
  }, [text, recs])

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        Updates the sell range of recommendations you already have — nothing else changes and no duplicates are created. Header row required:{' '}
        <code>symbol, targetLow, targetHigh</code> and optionally <code>date</code> (YYYY-MM-DD) to pick between several recommendations for the same stock.
      </p>
      <input
        type="file"
        accept=".csv,text/csv,text/plain"
        className="text-sm"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          if (file) setText(await file.text())
        }}
      />
      <textarea className="input h-32 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      <div className="text-sm">
        <span className="font-semibold text-emerald-700">{result.updates.length} will be updated</span>
        {result.problems.length > 0 && <span className="ml-3 font-semibold text-red-700">{result.problems.length} skipped</span>}
      </div>
      {result.updates.length > 0 && (
        <ul className="max-h-28 overflow-auto rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
          {result.updates.map((u) => (
            <li key={u.recId}>
              {u.symbol}: target {fmt(u.targetLow)}–{fmt(u.targetHigh)}
            </li>
          ))}
        </ul>
      )}
      {result.problems.length > 0 && (
        <ul className="max-h-28 overflow-auto rounded-lg bg-red-50 p-2 text-xs text-red-700">
          {result.problems.map((p, i) => (
            <li key={i}>
              Line {p.line}: {p.message}
            </li>
          ))}
        </ul>
      )}
      {serverError && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">⚠ {serverError}</div>}
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={importing || result.updates.length === 0} onClick={() => onApply(result.updates)}>
          {importing ? 'Updating…' : `Update ${result.updates.length} target${result.updates.length === 1 ? '' : 's'}`}
        </button>
      </div>
    </div>
  )
}
