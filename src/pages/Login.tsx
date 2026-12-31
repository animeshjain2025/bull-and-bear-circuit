import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'

export default function Login() {
  const { signInWithEmail, signInWithGoogle } = useAuth()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const err = await signInWithEmail(email.trim())
    setBusy(false)
    if (err) setError(err)
    else setSent(true)
  }

  return (
    <div className="mx-auto mt-16 max-w-sm p-4">
      <div className="card space-y-4">
        <div>
          <h1 className="text-xl font-bold">🐂🐻 Bull &amp; Bear Circuit</h1>
          <p className="text-sm text-slate-500">Track your PM's recommendations and your portfolio.</p>
        </div>
        {sent ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            Check your inbox — we sent a sign-in link to <b>{email}</b>.
          </p>
        ) : (
          <form onSubmit={onSubmit} className="space-y-3">
            <label className="block text-xs font-semibold text-slate-500">
              Email
              <input
                className="input mt-1 font-normal"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button className="btn btn-primary w-full" disabled={busy}>
              {busy ? 'Sending…' : 'Email me a sign-in link'}
            </button>
          </form>
        )}
        <button
          className="btn w-full"
          onClick={() => void signInWithGoogle().then((e) => e && setError(e))}
        >
          Continue with Google
        </button>
        {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      </div>
    </div>
  )
}
