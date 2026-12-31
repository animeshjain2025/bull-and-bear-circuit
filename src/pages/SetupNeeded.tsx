export default function SetupNeeded() {
  return (
    <div className="mx-auto mt-16 max-w-xl p-4">
      <div className="card">
        <h1 className="text-xl font-bold">Firebase is not configured</h1>
        <p className="mt-2 text-sm text-slate-600">
          Add the repository secrets <code>VITE_FIREBASE_API_KEY</code>, <code>VITE_FIREBASE_AUTH_DOMAIN</code>,{' '}
          <code>VITE_FIREBASE_PROJECT_ID</code> and <code>VITE_FIREBASE_APP_ID</code> in GitHub (Settings → Secrets and
          variables → Actions), then re-run the deploy workflow. See README.md for the full setup.
        </p>
      </div>
    </div>
  )
}
