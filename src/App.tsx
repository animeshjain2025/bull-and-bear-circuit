import { Navigate, Route, Routes } from 'react-router-dom'
import { isSupabaseConfigured } from './lib/supabase'
import { useAuth } from './lib/auth'
import Layout from './components/Layout'
import Login from './pages/Login'
import SetupNeeded from './pages/SetupNeeded'
import Placeholder from './pages/Placeholder'
import Recommendations from './pages/Recommendations'

export default function App() {
  const { session, loading } = useAuth()

  if (!isSupabaseConfigured) return <SetupNeeded />
  if (loading) return <div className="p-10 text-center text-slate-500">Loading…</div>
  if (!session) return <Login />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Placeholder title="Dashboard" phase="Phase 6" />} />
        <Route path="recommendations" element={<Recommendations />} />
        <Route path="holdings" element={<Placeholder title="Holdings" phase="Phase 4" />} />
        <Route path="transactions" element={<Placeholder title="Transactions" phase="Phase 4" />} />
        <Route path="closed" element={<Placeholder title="Closed trades" phase="Phase 6" />} />
        <Route path="settings" element={<Placeholder title="Settings" phase="Phase 6" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
