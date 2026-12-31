import { useMemo, useState } from 'react'
import { parseRecCsv, type RecInput } from '../domain/recommendations'

const SAMPLE = `symbol,name,date,exchange,buy,stopLoss,targetLow,targetHigh,holdingPeriod,months,allocPct,decision,rationale
SBIN,State Bank of India,2026-12-30,NSE,810,740,900,950,9 Months,9,6,pending,Credit growth and improving asset quality
LT,Larsen & Toubro,2026-12-30,NSE,3600,3350,4100,4300,12 Months,12,8,pending,"Order book at record high, margins stable"`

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
        The first row must be a header. Required columns: <code>symbol</code>, <code>date</code> (YYYY-MM-DD). Optional:{' '}
        <code>name, exchange, buy</code> (single price) or <code>buyLow, buyHigh</code>, <code>stopLoss, targetLow, targetHigh,
        holdingPeriod, months, allocPct, decision</code> (pending / taken / skipped), <code>rationale</code>. Blank cells mean "not
        provided". Column order doesn't matter.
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
      <textarea className="input h-40 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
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
      <p className="text-xs text-slate-400">
        Rows with problems are skipped; only valid rows are imported. Importing twice creates duplicates — delete any you don't want afterwards.
      </p>
    </div>
  )
}
