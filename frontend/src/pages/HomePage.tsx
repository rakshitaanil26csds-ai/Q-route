import { ArrowRight, Atom, Loader2, MapPin, Route, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { btn } from '../lib/styles'
import { usePlanner } from '../state/planner'

const STEPS = [
  {
    n: 1,
    icon: MapPin,
    title: 'Configure Delivery Stops',
    body: 'Set the RNSIT depot, pick South/West Bengaluru drop points or click the map, and drag stops into the order a driver would naturally take.',
    accent: 'text-indigo-300 bg-indigo-500/10 border-indigo-500/30',
  },
  {
    n: 2,
    icon: Atom,
    title: 'Quantum-Inspired Metaheuristic Engine (SQA + OR-Tools)',
    body: 'Simulated Quantum Annealing (path-integral Monte Carlo) tunnels out of local minima on a traffic-weighted cost matrix; Google OR-Tools cross-validates the tour.',
    accent: 'text-violet-300 bg-violet-500/10 border-violet-500/30',
  },
  {
    n: 3,
    icon: Route,
    title: 'Real-Road Route & Fuel Savings',
    body: 'Both routes are snapped to real OSRM road geometry and scored for kilometres, drive time, diesel, ₹ and CO₂ — against the manual and greedy baselines.',
    accent: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  },
]

export default function HomePage() {
  const navigate = useNavigate()
  const { loadDemo, result, loading, activeStops, depot } = usePlanner()
  const [demoBusy, setDemoBusy] = useState(false)
  const s = result?.savings.vs_manual

  const runDemo = async () => {
    setDemoBusy(true)
    await loadDemo()
    setDemoBusy(false)
    navigate('/compare')
  }

  return (
    <main className="mx-auto max-w-[1200px] px-4 pb-12">
      <section className="relative overflow-hidden rounded-b-3xl border-x border-b border-slate-800 bg-[radial-gradient(ellipse_at_top_left,rgba(16,185,129,0.16),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(99,102,241,0.16),transparent_55%)] px-6 pb-12 pt-12 md:px-12">
        <div className="flex items-center gap-4">
          <img src="/q-route-icon.svg" alt="Q-Route logo" width={64} height={64} className="h-16 w-16 drop-shadow-[0_8px_24px_rgba(16,185,129,0.35)]" />
          <div>
            <div className="text-3xl font-extrabold tracking-tight text-slate-50">Q-Route</div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-teal-400">Quantum-inspired logistics</div>
          </div>
        </div>
        <h1 className="mt-8 max-w-4xl text-3xl font-semibold leading-tight text-slate-50 md:text-[40px] md:leading-[1.15]">
          Quantum-Inspired Intelligent Traffic Route Optimization in Transportation Systems Using Metaheuristic Optimization
        </h1>
        <p className="mt-5 max-w-3xl text-base leading-7 text-slate-400">
          A Bengaluru courier van leaves the RNSIT depot in Channasandra each morning to deliver across South/West Bengaluru —
          Uttarahalli, Banashankari, Jayanagar, Kengeri, RR Nagar and more. Drivers sequence stops by habit, cutting straight through
          peak-hour choke points like Nayandahalli and the Banashankari TTMC junction. Q-Route re-plans the tour with a quantum-inspired
          annealer over real road distances and congestion, so the same parcels are delivered in fewer kilometres, less time and less diesel.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button onClick={() => navigate('/locations')} className={btn.primary}>
            Launch Route Planner <ArrowRight size={16} />
          </button>
          <button onClick={runDemo} disabled={demoBusy} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/60 px-3.5 py-2 text-sm font-semibold text-slate-100 transition hover:bg-slate-800 disabled:opacity-60">
            {demoBusy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} className="text-amber-300" />}
            {demoBusy ? 'Solving 10-stop demo…' : 'Load Bengaluru Demo & View Comparison'}
          </button>
        </div>
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500">
          <span>Depot: <span className="text-slate-300">{depot.name}</span></span>
          <span>Active stops: <span className="tabular-nums text-slate-300">{activeStops.length}</span></span>
          {s && !loading && (
            <span>
              Latest run: <span className="tabular-nums text-emerald-300">−{s.distance_km.toFixed(1)} km ({s.distance_pct.toFixed(1)}%)</span> vs manual
            </span>
          )}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">How it works</h2>
        <div className="mt-3 grid gap-4 md:grid-cols-3">
          {STEPS.map(({ n, icon: Icon, title, body, accent }) => (
            <article key={n} className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
              <div className="flex items-center gap-3">
                <span className={`grid h-10 w-10 place-items-center rounded-xl border ${accent}`}>
                  <Icon size={18} />
                </span>
                <span className="text-xs font-semibold tabular-nums text-slate-500">STEP {n}</span>
              </div>
              <h3 className="mt-4 text-base font-semibold leading-snug text-slate-100">
                {n}. {title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-400">{body}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}
