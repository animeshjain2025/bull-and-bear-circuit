import { useMemo, useState } from 'react'
import { parseRecCsv, type RecInput } from '../domain/recommendations'

const SAMPLE = `symbol,date,buyLow,buyHigh,stopLoss,targetLow,targetHigh,months,alloc,rationale
SBIN,2026-12-30,790,820,740,900,950,9,6,Credit growth and improving asset quality
LT,2026-12-30,3550,3650,3350,4100,4300,12,8,Order book at record high`

interface Props {
  importing: boolean
  serverError?: string
  onImport: (rows: RecInput[]) => void
  onCancel: () => void
}

export default function CsvImport({ importing, serverError, onImport, onCancel }: Props) {
  const [text, setText] = useState(SAMPLE)
  const parsed = useMemo(() => parseRecCsv(text), [text])

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        Columns: <code>symbol, date, buyLow, buyHigh, stopLoss, targetLow, targetHigh, months, alloc%, rationale</code>. A header
        row is optional; use <code>.NS</code> / <code>.BO</code> suffixes or leave NSE as the default.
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
      <textarea
        className="input h-40 font-mono text-xs"
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
      />
      <div className="text-sm">
        <span className="font-semibold text-emerald-700">{parsed.rows.length} valid</span>
        {parsed.errors.length > 0 && <span className="ml-3 font-semibold text-red-700">{parsed.errors.length} with problems</span>}
      </div>
      {parsed.errors.length > 0 && (
        <ul className="max-h-28 overflow-auto rounded-lg bg-red-50 p-2 text-xs text-red-700">
          {parsed.errors.map((e) => (
            <li key={e.line}>
              Line {e.line}: {e.message}
            </li>
          ))}
        </ul>
      )}
      {serverError && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">⚠ {serverError}</div>}
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={importing || parsed.rows.length === 0} onClick={() => onImport(parsed.rows)}>
          {importing ? 'Importing…' : `Import ${parsed.rows.length} recommendation${parsed.rows.length === 1 ? '' : 's'}`}
        </button>
      </div>
      <p className="text-xs text-slate-400">Rows with problems are skipped; only valid rows are imported.</p>
    </div>
  )
}
