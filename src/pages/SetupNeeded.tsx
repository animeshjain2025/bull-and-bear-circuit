export default function SetupNeeded() {
  return (
    <div className="mx-auto mt-16 max-w-xl p-4">
      <div className="card">
        <h1 className="text-xl font-bold">Supabase is not configured</h1>
        <p className="mt-2 text-sm text-slate-600">
          Add the repository secrets <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in
          GitHub (Settings → Secrets and variables → Actions), then re-run the deploy workflow. See README.md for the
          full setup.
        </p>
      </div>
    </div>
  )
}
