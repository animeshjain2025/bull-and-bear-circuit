import { useState } from 'react'
import { REPO, TOKEN_PAGE, WORKFLOW_PAGE, getToken, setToken } from '../lib/githubDispatch'

export default function GithubTokenForm({ onDone }: { onDone: () => void }) {
  const [value, setValue] = useState('')
  const hasToken = Boolean(getToken())

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">
        The <b>Update prices</b> button starts the price job on GitHub. For that, this browser needs a small access token that can{' '}
        <b>only</b> run workflows in <code>{REPO}</code>. It is stored in this browser only and never leaves it except to talk to GitHub.
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-slate-600">
        <li>
          Open{' '}
          <a className="font-semibold text-brand underline" href={TOKEN_PAGE} target="_blank" rel="noreferrer">
            GitHub → New fine-grained token
          </a>
          .
        </li>
        <li>Name it "Bull and Bear prices". Set an expiry (e.g. 1 year).</li>
        <li>
          <b>Repository access → Only select repositories</b> → choose <code>bull-and-bear-circuit</code>.
        </li>
        <li>
          <b>Permissions → Repository permissions → Actions → Read and write</b>. Leave everything else off.
        </li>
        <li>Click <b>Generate token</b>, copy it, and paste it below.</li>
      </ol>
      <input
        className="input font-mono text-xs"
        type="password"
        placeholder={hasToken ? '•••••••• (a token is saved — paste a new one to replace it)' : 'github_pat_…'}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        autoComplete="off"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a className="text-xs text-slate-500 underline" href={WORKFLOW_PAGE} target="_blank" rel="noreferrer">
          Or run the job manually on GitHub
        </a>
        <div className="flex gap-2">
          {hasToken && (
            <button
              className="btn border-red-200 text-loss"
              onClick={() => {
                setToken(null)
                onDone()
              }}
            >
              Remove token
            </button>
          )}
          <button className="btn" onClick={onDone}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={value.trim().length < 20}
            onClick={() => {
              setToken(value)
              onDone()
            }}
          >
            Save token
          </button>
        </div>
      </div>
      <p className="text-xs text-slate-400">
        Never share this token. Anyone who had it could only start or cancel workflows in this one repository; it cannot read your data.
      </p>
    </div>
  )
}
