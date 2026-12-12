import { BarChart3, Columns2, FileText, Home, Loader2, MapPin, Map as MapIcon, TrafficCone, Wifi, WifiOff } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { usePlanner } from '../state/planner'

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/locations', label: 'Locations', icon: MapPin },
  { to: '/map', label: 'Route Map', icon: MapIcon },
  { to: '/compare', label: 'Compare', icon: Columns2 },
  { to: '/results', label: 'Results', icon: BarChart3 },
  { to: '/reports', label: 'Reports', icon: FileText },
]

export default function AppShell() {
  const { backendOnline, loading, stale, result, peak, setPeak, activeStops } = usePlanner()

  const status = loading
    ? { cls: 'border-sky-700/60 bg-sky-500/10 text-sky-300', txt: 'Optimizing…' }
    : stale
      ? { cls: 'border-amber-700/60 bg-amber-500/10 text-amber-300', txt: 'Inputs changed' }
      : result
        ? { cls: 'border-emerald-700/60 bg-emerald-500/10 text-emerald-300', txt: `${activeStops.length} stops solved` }
        : { cls: 'border-slate-700 text-slate-400', txt: 'Not solved' }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      <header className="sticky top-0 z-[1000] h-[var(--nav-h)] border-b border-slate-800 bg-slate-950/90 backdrop-blur print:hidden">
        <div className="mx-auto flex h-full max-w-[1600px] items-center gap-3 px-4">
          <NavLink to="/" className="flex shrink-0 items-center gap-2.5">
            <img src="/q-route-icon.svg" alt="" width={34} height={34} className="h-[34px] w-[34px] drop-shadow-[0_4px_12px_rgba(16,185,129,0.25)]" />
            <div className="hidden leading-tight md:block">
              <div className="text-sm font-semibold text-slate-50">Q-Route</div>
              <div className="text-[10px] text-slate-500">Logistics Portal · Bengaluru</div>
            </div>
          </NavLink>

          <nav aria-label="Primary" className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto md:ml-4">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `relative flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                    isActive
                      ? 'bg-slate-800 text-white after:absolute after:inset-x-3 after:-bottom-[11px] after:h-0.5 after:rounded-full after:bg-emerald-400'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`
                }
              >
                <Icon size={14} />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            <button
              onClick={() => setPeak(!peak)}
              aria-pressed={peak}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                peak ? 'border-orange-600 bg-orange-500/15 text-orange-200' : 'border-slate-700 text-slate-400 hover:bg-slate-800'
              }`}
              title="Toggle Bengaluru peak-hour congestion (applies to every screen)"
            >
              <TrafficCone size={12} /> Peak {peak ? 'ON' : 'OFF'}
            </button>
            <span className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${status.cls}`}>
              {loading && <Loader2 size={11} className="animate-spin" />}
              {status.txt}
            </span>
            <span
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${
                backendOnline === null
                  ? 'border-slate-700 text-slate-400'
                  : backendOnline
                    ? 'border-emerald-700/60 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-700/60 bg-amber-500/10 text-amber-300'
              }`}
              title={backendOnline ? 'FastAPI + OR-Tools backend reachable' : 'Backend unreachable — solving in the browser'}
            >
              {backendOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
              {backendOnline === null ? 'Checking…' : backendOnline ? 'FastAPI' : 'Browser fallback'}
            </span>
          </div>
        </div>
      </header>
      <Outlet />
    </div>
  )
}
