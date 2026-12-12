import type { Map as LeafletMap } from 'leaflet'
import { Link2, Link2Off } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MapContainer } from 'react-leaflet'
import { BaseTiles, DepotMarker, FitToPoints, HotspotLayer, MapLegend, RouteLine, StopMarkers } from '../components/map/MapLayers'
import { EmptyResult, PageHeader } from '../components/ui'
import { BENGALURU_CENTER, COLORS } from '../lib/constants'
import type { OptimizeResponse, RouteResult, UiStop } from '../lib/types'
import { btn } from '../lib/styles'
import { usePlanner } from '../state/planner'

interface SideProps {
  kind: 'manual' | 'quantum'
  route: RouteResult
  line: [number, number][]
  result: OptimizeResponse
  stopById: Record<string, UiStop>
  onMap: (m: LeafletMap | null) => void
}

function RoutePanel({ kind, route, line, result, stopById, onMap }: SideProps) {
  const { depot, peak, stops } = usePlanner()
  const isQ = kind === 'quantum'
  const seq = new Map(route.order.slice(1, -1).map((id, i) => [id, i + 1]))
  return (
    <section className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border ${isQ ? 'border-emerald-700/50' : 'border-red-800/50'} bg-slate-900/50`}>
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 p-3">
        <div>
          <div className={`text-[11px] font-semibold uppercase tracking-wider ${isQ ? 'text-emerald-400' : 'text-red-400'}`}>{isQ ? 'Scenario B' : 'Scenario A'}</div>
          <h2 className="text-sm font-semibold text-slate-100">{isQ ? 'Quantum-Inspired Optimized Route' : 'Original Manual Driver Route'}</h2>
        </div>
        <div className="flex gap-4 text-right">
          <div>
            <div className="text-lg font-semibold tabular-nums text-slate-50">{route.distance_km.toFixed(1)}</div>
            <div className="text-[10.5px] text-slate-500">km total</div>
          </div>
          <div>
            <div className="text-lg font-semibold tabular-nums text-slate-50">{route.time_min.toFixed(0)}</div>
            <div className="text-[10.5px] text-slate-500">min drive</div>
          </div>
          {isQ && (
            <div>
              <div className="text-lg font-semibold tabular-nums text-emerald-300">−{result.savings.vs_manual.distance_pct.toFixed(1)}%</div>
              <div className="text-[10.5px] text-slate-500">distance</div>
            </div>
          )}
        </div>
      </header>
      <div className="relative min-h-[320px] flex-1">
        <MapContainer ref={onMap} center={BENGALURU_CENTER} zoom={13} className="h-full w-full">
          <BaseTiles />
          <FitToPoints points={line} fitKey={result} />
          <HotspotLayer show={peak} />
          <RouteLine positions={line} kind={kind} />
          <DepotMarker depot={depot} />
          <StopMarkers stops={stops.filter((s) => seq.has(s.id))} labelOf={(s) => String(seq.get(s.id))} hint={(s) => `Visit #${seq.get(s.id)} on this route`} />
        </MapContainer>
        <div className="absolute bottom-6 left-3 z-[500]">
          <MapLegend peak={peak} showManual={!isQ} showQuantum={isQ} osrm={route.geometry_source === 'osrm'} />
        </div>
      </div>
      <ol className="flex flex-wrap items-center gap-1 border-t border-slate-800 p-3 text-[11px]">
        {route.order.map((id, i) => (
          <li key={`${id}-${i}`} className="flex items-center gap-1">
            {i > 0 && <span className="text-slate-600">→</span>}
            <span
              className={`rounded px-1.5 py-0.5 ${id === 'depot' ? 'bg-amber-500/15 text-amber-200' : isQ ? 'bg-emerald-500/10 text-emerald-100' : 'bg-red-500/10 text-red-100'}`}
              title={id === 'depot' ? depot.name : stopById[id]?.name}
            >
              {id === 'depot' ? 'Depot' : stopById[id]?.name.replace(/ \(.*\)$/, '') ?? id}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function BarRow({ label, value, max, unit, color, best }: { label: string; value: number; max: number; unit: string; color: string; best: boolean }) {
  return (
    <div className="grid grid-cols-[150px_1fr_80px] items-center gap-3 text-xs" title={`${label}: ${value.toFixed(2)} ${unit}`}>
      <span className="flex items-center gap-2 text-slate-300">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
        {label}
      </span>
      <div className="h-3 rounded-r bg-slate-800/60">
        <div className="h-full rounded-r" style={{ width: `${(value / max) * 100}%`, background: color }} />
      </div>
      <span className={`text-right tabular-nums ${best ? 'font-semibold text-slate-50' : 'text-slate-300'}`}>
        {value.toFixed(1)} {unit}
      </span>
    </div>
  )
}

export default function ComparePage() {
  const { result, loading, error, stopById } = usePlanner()
  const [left, setLeft] = useState<LeafletMap | null>(null)
  const [right, setRight] = useState<LeafletMap | null>(null)
  const [sync, setSync] = useState(true)

  useEffect(() => {
    if (!sync || !left || !right) return
    let lock = false
    const follow = (src: LeafletMap, dst: LeafletMap) => () => {
      if (lock) return
      lock = true
      dst.setView(src.getCenter(), src.getZoom(), { animate: false })
      lock = false
    }
    const fromLeft = follow(left, right)
    const fromRight = follow(right, left)
    left.on('move', fromLeft)
    right.on('move', fromRight)
    return () => {
      left.off('move', fromLeft)
      right.off('move', fromRight)
    }
  }, [sync, left, right])

  if (!result) return <main className="mx-auto max-w-[1600px] p-4"><EmptyResult loading={loading} error={error} /></main>

  const { manual: m, greedy: g, quantum: q } = result.routes
  const solvers = [
    { label: 'Manual driver', r: m, color: COLORS.manual },
    { label: 'Greedy nearest-neighbour', r: g, color: COLORS.greedy },
    { label: 'Quantum-inspired SQA', r: q, color: COLORS.quantum },
  ]
  const maxKm = Math.max(...solvers.map((s) => s.r.distance_km))
  const maxMin = Math.max(...solvers.map((s) => s.r.time_min))
  const minKm = Math.min(...solvers.map((s) => s.r.distance_km))
  const minMin = Math.min(...solvers.map((s) => s.r.time_min))

  return (
    <main className="mx-auto flex max-w-[1600px] flex-col p-4 lg:h-[calc(100dvh-var(--nav-h))]">
      <PageHeader
        eyebrow="Route comparison"
        title="Original vs optimized — side by side"
        subtitle={loading ? 'Re-optimizing with your latest inputs…' : 'Same depot, same parcels, same Bengaluru traffic model. Only the visit order differs.'}
        actions={
          <button onClick={() => setSync((s) => !s)} aria-pressed={sync} className={`${btn.ghost} ${sync ? '!border-emerald-600 !text-emerald-200' : ''}`}>
            {sync ? <Link2 size={13} /> : <Link2Off size={13} />} Sync zoom/pan {sync ? 'ON' : 'OFF'}
          </button>
        }
      />
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
        <RoutePanel kind="manual" route={m} line={result.manual_geometry ?? m.coords} result={result} stopById={stopById} onMap={setLeft} />
        <RoutePanel kind="quantum" route={q} line={result.optimized_geometry ?? q.coords} result={result} stopById={stopById} onMap={setRight} />
      </div>
      <section className="mt-4 grid gap-6 rounded-2xl border border-slate-800 bg-slate-900/50 p-4 md:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-300">Total distance (km)</h3>
          {solvers.map((s) => (
            <BarRow key={s.label} label={s.label} value={s.r.distance_km} max={maxKm} unit="km" color={s.color} best={s.r.distance_km === minKm} />
          ))}
        </div>
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-300">Traffic-aware drive time (min)</h3>
          {solvers.map((s) => (
            <BarRow key={s.label} label={s.label} value={s.r.time_min} max={maxMin} unit="min" color={s.color} best={s.r.time_min === minMin} />
          ))}
        </div>
      </section>
    </main>
  )
}
