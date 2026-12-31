import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'

export default function Login() {
  const { signIn, signUp, signInWithGoogle } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const err = await (mode === 'signin' ? signIn(email.trim(), password) : signUp(email.trim(), password))
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <div className="mx-auto mt-16 max-w-sm p-4">
      <div className="card space-y-4">
        <div>
          <h1 className="text-xl font-bold">🐂🐻 Bull &amp; Bear Circuit</h1>
          <p className="text-sm text-slate-500">Track your PM's recommendations and your portfolio.</p>
        </div>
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
          <label className="block text-xs font-semibold text-slate-500">
            Password
            <input
              className="input mt-1 font-normal"
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="btn btn-primary w-full" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <button className="btn w-full" onClick={() => void signInWithGoogle().then((e) => e && setError(e))}>
          Continue with Google
        </button>
        {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        <p className="text-center text-sm text-slate-500">
          {mode === 'signin' ? 'First time here?' : 'Already have an account?'}{' '}
          <button className="font-semibold text-brand underline" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>
            {mode === 'signin' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  )
}
