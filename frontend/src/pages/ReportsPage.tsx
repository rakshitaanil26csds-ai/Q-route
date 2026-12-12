import { Download, Printer } from 'lucide-react'
import type { ReactNode } from 'react'
import { EmptyResult, PageHeader } from '../components/ui'
import { fmt, itineraryRows } from '../lib/analytics'
import { DIESEL_INR_PER_L } from '../lib/constants'
import { buildCsv, downloadText } from '../lib/report'
import { btn } from '../lib/styles'
import { usePlanner } from '../state/planner'

function trafficCls(c: number | undefined) {
  if (c === undefined) return 'text-slate-500'
  if (c >= 2.2) return 'text-red-300'
  if (c >= 1.6) return 'text-amber-300'
  return 'text-slate-300'
}

function AuditItem({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-800 p-3">
      <div className="text-[10.5px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-sm font-semibold tabular-nums text-slate-100">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>}
    </div>
  )
}

export default function ReportsPage() {
  const { result, loading, error, stopById, depot, peak, lastRunAt } = usePlanner()
  if (!result) return <main className="mx-auto max-w-[1600px] p-4"><EmptyResult loading={loading} error={error} /></main>

  const { manual: m, greedy: g, quantum: q } = result.routes
  const s = result.savings.vs_manual
  const rows = itineraryRows(result, stopById, depot.name)
  const conv = result.convergence
  const annealStart = conv[0]?.best
  const annealEnd = conv[conv.length - 1]?.best ?? q.cost
  const nStops = q.order.length - 2
  const generated = lastRunAt ?? new Date()
  const ort = result.ortools

  const exportCsv = () => {
    const stamp = generated.toISOString().slice(0, 16).replace(/[:T]/g, '-')
    downloadText(`q-route-report-${stamp}.csv`, buildCsv(result, stopById, depot, peak, generated))
  }

  const th = 'px-2 py-1.5 font-medium'
  const td = 'px-2 py-1.5 tabular-nums'

  return (
    <main className="mx-auto max-w-[1600px] p-4 print:max-w-none print:p-0">
      <div className="print:hidden">
        <PageHeader
          eyebrow="Reports"
          title="Route details & exportable summary"
          subtitle="Everything a judge or dispatcher needs to audit this run, on one page."
          actions={
            <>
              <button onClick={exportCsv} className={btn.ghost}>
                <Download size={13} /> Download CSV Report
              </button>
              <button onClick={() => window.print()} className={`${btn.primary} !py-1.5 !text-xs`}>
                <Printer size={13} /> Print / Save Judge Report (PDF)
              </button>
            </>
          }
        />
      </div>

      <article id="report" className="report space-y-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-5 print:rounded-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <img src="/q-route-icon.svg" alt="" width={36} height={36} className="h-9 w-9" />
            <div>
              <h2 className="text-base font-semibold text-slate-50">Q-Route · Optimization Run Report</h2>
              <p className="text-[11px] text-slate-400">Quantum-Inspired Intelligent Traffic Route Optimization in Transportation Systems Using Metaheuristic Optimization</p>
            </div>
          </div>
          <div className="text-right text-[11px] text-slate-400">
            <div>{generated.toLocaleString('en-IN')}</div>
            <div>
              Depot: {depot.name} · {nStops} stops · peak {peak ? 'ON' : 'OFF'}
            </div>
          </div>
        </header>

        <section className="grid grid-cols-3 gap-2 md:grid-cols-6 print:grid-cols-6">
          {[
            ['Manual distance', `${m.distance_km.toFixed(1)} km`],
            ['Optimized distance', `${q.distance_km.toFixed(1)} km`],
            ['Km saved', `${s.distance_km.toFixed(1)} km (${s.distance_pct.toFixed(1)}%)`],
            ['Time saved', `${s.time_min.toFixed(0)} min`],
            ['Fuel saved', `${s.fuel_l.toFixed(2)} L · ₹${(s.fuel_l * DIESEL_INR_PER_L).toFixed(0)}`],
            ['CO₂ reduced', `${s.co2_kg.toFixed(2)} kg`],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-slate-800 px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wide text-slate-500">{k}</div>
              <div className="text-sm font-semibold tabular-nums text-slate-100">{v}</div>
            </div>
          ))}
        </section>

        <section>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">Side-by-side itinerary</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px]">
              <thead className="text-left text-slate-500">
                <tr className="border-b border-slate-800">
                  <th rowSpan={2} className={th}>Stop #</th>
                  <th rowSpan={2} className={th}>Location name</th>
                  <th rowSpan={2} className={`${th} text-center`}>Manual seq</th>
                  <th rowSpan={2} className={`${th} text-center`}>Optimized seq</th>
                  <th colSpan={2} className={`${th} text-center`}>Leg distance (km)</th>
                  <th colSpan={2} className={`${th} text-center`}>Leg duration (min)</th>
                  <th colSpan={2} className={`${th} text-center`}>Traffic multiplier</th>
                </tr>
                <tr className="border-b border-slate-800 text-[10.5px]">
                  {['Manual', 'Optimized', 'Manual', 'Optimized', 'Manual', 'Optimized'].map((h, i) => (
                    <th key={i} className={`${th} text-right ${h === 'Manual' ? 'text-red-300/80' : 'text-emerald-300/80'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-800/70">
                    <td className={`${td} font-semibold text-slate-200`}>{r.label}</td>
                    <td className="max-w-[260px] truncate px-2 py-1.5 text-slate-200" title={r.name}>
                      {r.name}
                    </td>
                    <td className={`${td} text-center text-slate-300`}>{r.manualSeq ?? '—'}</td>
                    <td className={`${td} text-center font-semibold text-emerald-300`}>{r.optimizedSeq ?? '—'}</td>
                    <td className={`${td} text-right text-slate-300`}>{fmt(r.manual?.km, 2)}</td>
                    <td className={`${td} text-right text-slate-100`}>{fmt(r.optimized?.km, 2)}</td>
                    <td className={`${td} text-right text-slate-300`}>{fmt(r.manual?.min, 1)}</td>
                    <td className={`${td} text-right text-slate-100`}>{fmt(r.optimized?.min, 1)}</td>
                    <td className={`${td} text-right ${trafficCls(r.manual?.congestion)}`}>×{fmt(r.manual?.congestion, 2)}</td>
                    <td className={`${td} text-right ${trafficCls(r.optimized?.congestion)}`}>×{fmt(r.optimized?.congestion, 2)}</td>
                  </tr>
                ))}
                <tr className="font-semibold text-slate-100">
                  <td className={td} colSpan={4}>
                    Total (depot → {nStops} stops → depot)
                  </td>
                  <td className={`${td} text-right`}>{m.distance_km.toFixed(2)}</td>
                  <td className={`${td} text-right`}>{q.distance_km.toFixed(2)}</td>
                  <td className={`${td} text-right`}>{m.time_min.toFixed(1)}</td>
                  <td className={`${td} text-right`}>{q.time_min.toFixed(1)}</td>
                  <td colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-[10.5px] text-slate-500">Leg metrics are for the leg arriving at each stop. Traffic multiplier = traffic-aware time ÷ free-flow time.</p>
        </section>

        <section>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">Algorithmic audit summary</h3>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4 print:grid-cols-4">
            <AuditItem
              label="Solver runtime"
              value={`${q.runtime_ms.toFixed(0)} ms`}
              sub={`Greedy ${g.runtime_ms.toFixed(2)} ms · ${result.engine === 'backend' ? 'FastAPI backend' : 'browser fallback'}`}
            />
            <AuditItem
              label="OR-Tools validation"
              value={
                !ort.available ? (
                  <span className="text-amber-300">Unavailable (offline)</span>
                ) : ort.agrees ? (
                  <span className="text-emerald-300">✓ Agrees with GLS optimum</span>
                ) : (
                  <span>Gap {fmt(ort.gap_pct, 2)}%{q.winner === 'ortools' ? ' · OR-Tools route used' : ''}</span>
                )
              }
              sub={ort.available ? `Guided Local Search · ${ort.runtime_ms.toFixed(0)} ms` : 'SQA result not cross-checked'}
            />
            <AuditItem
              label="Monte-Carlo sweeps"
              value={`${result.params.mc_steps} sweeps × ${result.params.trotter_slices} replicas`}
              sub={`Γ₀ = ${result.params.gamma0.toFixed(1)} · T = ${result.params.temperature.toFixed(3)} · seed ${result.params.seed}`}
            />
            <AuditItem
              label="QUBO / Ising cost"
              value={annealStart !== undefined ? `${annealStart.toFixed(1)} → ${annealEnd.toFixed(1)}` : annealEnd.toFixed(1)}
              sub={
                <>
                  Anneal −{annealStart ? (((annealStart - annealEnd) / annealStart) * 100).toFixed(1) : '0'}% · vs manual {m.cost.toFixed(1)} → {q.cost.toFixed(1)} (−
                  {(((m.cost - q.cost) / m.cost) * 100).toFixed(1)}%) · {nStops}² = {nStops * nStops} one-hot spins
                </>
              }
            />
          </div>
          <p className="mt-1.5 text-[10.5px] text-slate-500">
            Costs are traffic-weighted minutes (the Ising energy of the permutation encoding).{' '}
            {result.road_data?.distance_source === 'osrm'
              ? `Distances from OSRM road network (×${result.road_data.osrm_calibration} van calibration).`
              : 'OSRM unreachable: Haversine × 1.35 road circuity used.'}
          </p>
        </section>

        <footer className="border-t border-slate-800 pt-2 text-[10px] text-slate-500">
          Optimized order: {q.order.map((id) => (id === 'depot' ? 'Depot' : (stopById[id]?.label ?? id))).join(' → ')} · Map data © OpenStreetMap contributors
        </footer>
      </article>
    </main>
  )
}
