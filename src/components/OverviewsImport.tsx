import { useMemo, useState } from 'react'
import { parseOverviewsCsv, type OverviewRow } from '../domain/research'

const SAMPLE = `symbol,overview
TCS,"India's largest IT services company, serving global enterprises with software, cloud and AI services."`

interface Props {
  knownSymbols: string[] // symbols in your recommendations, to flag typos
  importing: boolean
  serverError?: string
  onApply: (rows: OverviewRow[]) => void
  onCancel: () => void
}

export default function OverviewsImport({ knownSymbols, importing, serverError, onApply, onCancel }: Props) {
  const [text, setText] = useState(SAMPLE)
  const parsed = useMemo(() => parseOverviewsCsv(text), [text])
  const unknown = parsed.rows.filter((r) => !knownSymbols.includes(r.symbol)).map((r) => r.symbol)

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        Saves a short company overview per stock (shown on its Research page). Header row required: <code>symbol, overview</code>. Importing again replaces the
        saved text for the same symbol.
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
        <span className="font-semibold text-emerald-700">{parsed.rows.length} will be saved</span>
        {parsed.errors.length > 0 && <span className="ml-3 font-semibold text-red-700">{parsed.errors.length} skipped</span>}
      </div>
      {unknown.length > 0 && (
        <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          Not in your recommendations (will still be saved): {unknown.join(', ')}
        </div>
      )}
      {parsed.errors.length > 0 && (
        <ul className="max-h-28 overflow-auto rounded-lg bg-red-50 p-2 text-xs text-red-700">
          {parsed.errors.map((p, i) => (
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
        <button className="btn btn-primary" disabled={importing || parsed.rows.length === 0} onClick={() => onApply(parsed.rows)}>
          {importing ? 'Saving…' : `Save ${parsed.rows.length} overview${parsed.rows.length === 1 ? '' : 's'}`}
        </button>
      </div>
    </div>
  )
}
