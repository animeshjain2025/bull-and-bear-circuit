import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/auth'

const NAV = [
  { to: '/', label: 'Dashboard', short: 'Home', icon: '📊', end: true },
  { to: '/recommendations', label: 'Recommendations', short: 'Recs', icon: '💡' },
  { to: '/holdings', label: 'Holdings', short: 'Holdings', icon: '💼' },
  { to: '/transactions', label: 'Transactions', short: 'Trades', icon: '🧾' },
  { to: '/closed', label: 'Closed', short: 'Closed', icon: '✅' },
  { to: '/settings', label: 'Settings', short: 'Settings', icon: '⚙️' },
]

export default function Layout() {
  const { user, signOut } = useAuth()
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-5 bg-brand px-4 text-white">
        <div className="flex-1 whitespace-nowrap font-bold sm:flex-none">🐂🐻 Bull &amp; Bear Circuit</div>
        <nav className="hidden flex-1 gap-1 overflow-x-auto sm:flex">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                `whitespace-nowrap border-b-[3px] px-3 py-4 text-sm font-medium ${
                  isActive ? 'border-white text-white' : 'border-transparent text-cyan-100 hover:text-white'
                }`
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-3 text-xs text-cyan-100 sm:flex">
          <span>{user?.email}</span>
          <button className="rounded-md bg-white/15 px-2.5 py-1.5 text-white hover:bg-white/25" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 pb-24 sm:p-6 sm:pb-6">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-slate-200 bg-white sm:hidden" aria-label="Main">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${isActive ? 'text-brand' : 'text-slate-500'}`
            }
          >
            <span className="text-lg leading-none">{n.icon}</span>
            {n.short}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
