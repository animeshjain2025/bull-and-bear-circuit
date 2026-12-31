import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/auth'

const NAV = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/recommendations', label: 'Recommendations' },
  { to: '/holdings', label: 'Holdings' },
  { to: '/transactions', label: 'Transactions' },
  { to: '/closed', label: 'Closed' },
  { to: '/settings', label: 'Settings' },
]

export default function Layout() {
  const { session, signOut } = useAuth()
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-5 bg-brand px-4 text-white">
        <div className="whitespace-nowrap font-bold">🐂🐻 Bull &amp; Bear Circuit</div>
        <nav className="flex flex-1 gap-1 overflow-x-auto">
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
          <span>{session?.user.email}</span>
          <button className="rounded-md bg-white/15 px-2.5 py-1.5 text-white hover:bg-white/25" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        <Outlet />
      </main>
    </div>
  )
}
