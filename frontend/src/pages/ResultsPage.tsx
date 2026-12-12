import { Activity, Clock, Fuel, Leaf, Percent, Route, Timer, TrafficCone } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import ConvergenceChart from '../components/ConvergenceChart'
import { DelayBars, LegBreakdownChart, ZoneDonuts } from '../components/charts/ZoneCharts'
import { EmptyResult, PageHeader, Panel } from '../components/ui'
import { DIESEL_INR_PER_L } from '../lib/constants'
import { usePlanner } from '../state/planner'

function Kpi({ icon, label, value, unit, sub, accent }: { icon: ReactNode; label: string; value: string; unit: string; sub: ReactNode; accent: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">
        <span className={`grid h-7 w-7 place-items-center rounded-lg bg-slate-800 ${accent}`}>{icon}</span>
        {label}
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="text-3xl font-semibold tabular-nums text-slate-50">{value}</span>
        <span className="text-sm text-slate-400">{unit}</span>
      </div>
      <div className="mt-1 text-[11px] text-slate-500">{sub}</div>
    </div>
  )
}

export default function ResultsPage() {
  const { result, loading, error, stopById, peak } = usePlanner()
  const [legRoute, setLegRoute] = useState<'quantum' | 'manual'>('quantum')
  if (!result) return <main className="mx-auto max-w-[1600px] p-4"><EmptyResult loading={loading} error={error} /></main>

  const { manual: m, greedy: g, quantum: q } = result.routes
  const s = result.savings.vs_manual
  const conv = result.convergence
  const first = conv[0]?.best
  const last = conv[conv.length - 1]?.best

  return (
    <main className="mx-auto max-w-[1600px] space-y-4 p-4">
      <PageHeader
        eyebrow="Results"
        title="Savings & analytics"
        subtitle={`Quantum-inspired route vs the manual driver sequence · ${q.legs.length - 1} stops · peak traffic ${peak ? 'ON' : 'OFF'}${loading ? ' · updating…' : ''}`}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Kpi icon={<Route size={14} />} accent="text-emerald-400" label="Kilometres saved" value={s.distance_km.toFixed(1)} unit="km" sub={`${m.distance_km.toFixed(1)} → ${q.distance_km.toFixed(1)} km per trip`} />
        <Kpi icon={<Percent size={14} />} accent="text-teal-300" label="Distance reduction" value={s.distance_pct.toFixed(1)} unit="%" sub={`vs greedy NN: −${result.savings.vs_greedy.distance_pct.toFixed(1)}%`} />
        <Kpi icon={<Clock size={14} />} accent="text-sky-400" label="Time saved" value={s.time_min.toFixed(0)} unit="mins" sub={`${m.time_min.toFixed(0)} → ${q.time_min.toFixed(0)} min (−${s.time_pct.toFixed(1)}%)`} />
        <Kpi
          icon={<Fuel size={14} />}
          accent="text-amber-400"
          label="Fuel saved"
          value={s.fuel_l.toFixed(2)}
          unit="L"
          sub={
            <>
              ≈ <span className="font-medium text-slate-300">₹{(s.fuel_l * DIESEL_INR_PER_L).toFixed(0)}</span> per trip · ₹{((s.fuel_l * DIESEL_INR_PER_L * 300) / 1000).toFixed(1)}k/yr
            </>
          }
        />
        <Kpi icon={<Leaf size={14} />} accent="text-lime-400" label="CO₂ reduced" value={s.co2_kg.toFixed(2)} unit="kg" sub={`≈ ${((s.co2_kg * 300) / 1000).toFixed(2)} t/yr per van (300 trips)`} />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-4">
        <Panel
          title="Optimization convergence — Simulated Quantum Annealing"
          icon={<Activity size={16} className="text-emerald-400" />}
          right={first !== undefined && last !== undefined && <span className="text-[11px] tabular-nums text-slate-400">{first.toFixed(1)} → {last.toFixed(1)} min cost</span>}
        >
          <ConvergenceChart data={conv} greedyCost={g.cost} />
          <p className="mt-2 text-[11px] leading-4 text-slate-500">
            Early on, the strong transverse field Γ lets Trotter replicas tunnel through high-cost barriers (spread between best and mean); as Γ decays the replicas couple
            (J⊥ rises) and collapse onto one low-cost tour, ending {g.cost > q.cost ? `${(g.cost - q.cost).toFixed(1)} cost-min below` : 'level with'} the greedy local minimum.
          </p>
        </Panel>
        <Panel
          title="Leg-by-leg distance breakdown"
          icon={<Route size={16} className="text-indigo-400" />}
          right={
            <div className="flex overflow-hidden rounded-lg border border-slate-700 text-[11px]">
              {(['quantum', 'manual'] as const).map((k) => (
                <button key={k} onClick={() => setLegRoute(k)} className={`px-2.5 py-1 ${legRoute === k ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
                  {k === 'quantum' ? 'Optimized' : 'Manual'}
                </button>
              ))}
            </div>
          }
        >
          <LegBreakdownChart route={legRoute === 'quantum' ? q : m} stops={stopById} />
        </Panel>
        </div>
        <div className="space-y-4">
        <Panel title="Distance by Bengaluru traffic zone" icon={<TrafficCone size={16} className="text-orange-400" />}>
          <ZoneDonuts manual={m} quantum={q} />
          {!peak && <p className="mt-2 text-[11px] text-amber-300/80">Peak traffic is OFF — zones are shown geographically but no peak multiplier was applied.</p>}
        </Panel>
        <Panel title="Congestion delay by zone" icon={<Timer size={16} className="text-orange-400" />}>
          <DelayBars manual={m} quantum={q} />
        </Panel>
        </div>
      </div>
    </main>
  )
}
