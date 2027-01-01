import { Navigate, Route, Routes } from 'react-router-dom'
import { isFirebaseConfigured } from './lib/firebase'
import { useAuth } from './lib/auth'
import Layout from './components/Layout'
import Login from './pages/Login'
import SetupNeeded from './pages/SetupNeeded'
import Recommendations from './pages/Recommendations'
import Holdings from './pages/Holdings'
import Transactions from './pages/Transactions'
import Dashboard from './pages/Dashboard'
import ClosedTrades from './pages/ClosedTrades'
import Settings from './pages/Settings'
import Research from './pages/Research'

export default function App() {
  const { user, loading } = useAuth()

  if (!isFirebaseConfigured) return <SetupNeeded />
  if (loading) return <div className="p-10 text-center text-slate-500">Loading…</div>
  if (!user) return <Login />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="recommendations" element={<Recommendations />} />
        <Route path="research/:symbol" element={<Research />} />
        <Route path="holdings" element={<Holdings />} />
        <Route path="transactions" element={<Transactions />} />
        <Route path="closed" element={<ClosedTrades />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
