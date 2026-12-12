import { CheckCircle2, ChevronRight, Circle as CircleIcon, Loader2, Navigation, Pause, RotateCcw, Truck } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Marker } from 'react-leaflet'
import { BaseTiles, DepotMarker, FitToPoints, HotspotLayer, MapLegend, RouteLine, StopMarkers } from '../components/map/MapLayers'
import { cumulativeKm } from '../lib/analytics'
import { BENGALURU_CENTER, SIM_SECONDS } from '../lib/constants'
import { MANUAL_VAN, OPT_VAN } from '../lib/mapIcons'
import { vanAt } from '../lib/sim'
import type { RouteResult } from '../lib/types'
import { usePlanner } from '../state/planner'

type ViewMode = 'overlay' | 'manual' | 'optimized'

function useDispatchSim(maxMin: number, resetKey: unknown) {
  const [simMin, setSimMin] = useState<number | null>(null)
  const [running, setRunning] = useState(false)
  const simRef = useRef<number | null>(null)
  const [prevKey, setPrevKey] = useState(resetKey)
  if (prevKey !== resetKey) {
    // New route → stop any running simulation (state adjustment during render).
    setPrevKey(resetKey)
    setSimMin(null)
    setRunning(false)
  }
  useEffect(() => {
    simRef.current = simMin
  }, [simMin])
  useEffect(() => {
    if (!running || !maxMin) return
    let raf = 0
    let last = performance.now()
    let current = simRef.current ?? 0
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      current = Math.min(maxMin, current + (dt * maxMin) / SIM_SECONDS)
      setSimMin(current)
      if (current >= maxMin) setRunning(false)
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, maxMin])

  const toggle = () => {
    if (running) return setRunning(false)
    if (simMin === null || simMin >= maxMin) {
      simRef.current = 0
      setSimMin(0)
    }
    setRunning(true)
  }
  const reset = () => {
    setRunning(false)
    setSimMin(null)
  }
  return { simMin, running, toggle, reset }
}

export default function RouteMapPage() {
  const { depot, stops, order, stopById, peak, result, loading, error } = usePlanner()
  const [view, setView] = useState<ViewMode>('overlay')
  const [drawerRoute, setDrawerRoute] = useState<'quantum' | 'manual'>('quantum')
  const [drawerOpen, setDrawerOpen] = useState(true)

  const m = result?.routes.manual
  const q = result?.routes.quantum
  const maxMin = m && q ? Math.max(m.time_min, q.time_min) : 0
  const { simMin, running, toggle, reset } = useDispatchSim(maxMin, result)

  const manualVan = simMin !== null ? vanAt(m, simMin) : null
  const optVan = simMin !== null ? vanAt(q, simMin) : null
  const manualLine = result?.manual_geometry ?? m?.coords ?? []
  const optLine = result?.optimized_geometry ?? q?.coords ?? []

  const optSeq = useMemo(() => new Map(q?.order.slice(1, -1).map((id, i) => [id, i + 1]) ?? []), [q])
  const routeStops = useMemo(() => order.map((id) => stopById[id]).filter((s) => s?.active), [order, stopById])

  const route: RouteResult | undefined = drawerRoute === 'quantum' ? q : m
  const van = drawerRoute === 'quantum' ? optVan : manualVan
  const cum = route ? cumulativeKm(route) : []

  const status = (k: number) => {
    if (k === 0) return van ? { txt: 'Departed', cls: 'text-slate-400', icon: <CheckCircle2 size={12} /> } : { txt: 'Start', cls: 'text-slate-500', icon: <CircleIcon size={12} /> }
    if (!van) return { txt: 'Scheduled', cls: 'text-slate-500', icon: <CircleIcon size={12} /> }
    if (van.stopsDone >= k) return { txt: route && k === route.order.length - 1 ? 'Returned' : 'Delivered', cls: 'text-emerald-300', icon: <CheckCircle2 size={12} /> }
    if (van.stopsDone === k - 1) return { txt: 'En route', cls: 'text-sky-300', icon: <Navigation size={12} /> }
    return { txt: 'Pending', cls: 'text-slate-500', icon: <CircleIcon size={12} /> }
  }

  return (
    <main className="relative h-[calc(100dvh-var(--nav-h))]">
      <MapContainer center={BENGALURU_CENTER} zoom={13} className="h-full w-full">
        <BaseTiles />
        <FitToPoints points={optLine.length ? [...optLine, ...manualLine] : []} fitKey={result} padRight={drawerOpen ? 400 : 40} />
        <HotspotLayer show={peak} />
        {view !== 'optimized' && <RouteLine positions={manualLine} kind="manual" />}
        {view !== 'manual' && <RouteLine positions={optLine} kind="quantum" />}
        <DepotMarker depot={depot} />
        <StopMarkers
          stops={stops.filter((s) => s.active)}
          hint={(s) => (optSeq.has(s.id) ? `Manual visit #${routeStops.indexOf(s) + 1} · Optimized visit #${optSeq.get(s.id)}` : '')}
        />
        {manualVan?.pos && view !== 'optimized' && <Marker position={manualVan.pos} icon={MANUAL_VAN} zIndexOffset={2000} />}
        {optVan?.pos && view !== 'manual' && <Marker position={optVan.pos} icon={OPT_VAN} zIndexOffset={2001} />}
      </MapContainer>

      {/* top-left controls */}
      <div className="absolute left-14 top-3 z-[500] flex flex-col gap-2">
        <div className="flex overflow-hidden rounded-lg border border-slate-700 bg-slate-900/90 text-xs shadow-xl">
          {([['overlay', 'Overlay'], ['manual', 'Manual'], ['optimized', 'Optimized']] as const).map(([k, lbl]) => (
            <button key={k} onClick={() => setView(k)} className={`px-3 py-1.5 transition ${view === k ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
              {lbl}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            onClick={toggle}
            disabled={!result || loading}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg shadow-emerald-900/40 transition hover:bg-emerald-500 disabled:opacity-40"
          >
            {running ? <Pause size={14} /> : <Truck size={14} />}
            {running ? 'Pause dispatch' : simMin !== null && simMin < maxMin ? 'Resume dispatch' : 'Simulate Van Dispatch'}
          </button>
          {simMin !== null && (
            <button onClick={reset} aria-label="Reset dispatch" className="rounded-lg border border-slate-700 bg-slate-900/90 px-2 text-slate-300 hover:bg-slate-800">
              <RotateCcw size={13} />
            </button>
          )}
        </div>

        {/* live dispatch HUD */}
        {simMin !== null && manualVan && optVan && m && q && (
          <div className="w-64 rounded-xl border border-slate-700 bg-slate-900/95 p-3 text-xs shadow-2xl">
            <div className="mb-2 flex items-center justify-between font-semibold text-slate-100">
              <span className="flex items-center gap-1.5">
                <Truck size={14} /> Live dispatch
              </span>
              <span className="tabular-nums text-slate-400">T+{simMin.toFixed(0)} min</span>
            </div>
            {[
              { name: 'Manual van', v: manualVan, r: m, dot: 'bg-red-500' },
              { name: 'Quantum van', v: optVan, r: q, dot: 'bg-emerald-500' },
            ].map(({ name, v, r, dot }) => (
              <div key={name} className="mb-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-full ${dot}`} />
                    {name}
                  </span>
                  <span className="tabular-nums text-slate-300">
                    {v.km.toFixed(1)} km · {v.done ? <CheckCircle2 size={12} className="inline text-emerald-400" /> : `${v.stopsDone}/${r.legs.length - 1}`}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-800">
                  <div className={`h-full ${dot}`} style={{ width: `${Math.min(100, (v.minutes / r.time_min) * 100)}%` }} />
                </div>
              </div>
            ))}
            {optVan.done && (
              <div className="rounded-md bg-emerald-500/10 px-2 py-1.5 text-emerald-200">
                {manualVan.done
                  ? `Quantum van returned ${(m.time_min - q.time_min).toFixed(0)} min earlier and drove ${(m.distance_km - q.distance_km).toFixed(1)} km less.`
                  : `Quantum van is back at depot. Manual van still has ${(m.time_min - simMin).toFixed(0)} min to go.`}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="absolute bottom-6 left-3 z-[500]">
        <MapLegend manualKm={m?.distance_km} quantumKm={q?.distance_km} peak={peak} osrm={result ? result.road_data?.geometry_source === 'osrm' : undefined} />
      </div>

      {(loading || (!result && error)) && (
        <div className="absolute bottom-6 left-1/2 z-[500] flex -translate-x-1/2 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs">
          {loading ? (
            <>
              <Loader2 size={13} className="animate-spin text-emerald-400" /> Annealing & fetching OSRM road geometry…
            </>
          ) : (
            <span className="text-amber-300">{error}</span>
          )}
        </div>
      )}

      {/* stop sequence drawer */}
      <aside
        className={`absolute bottom-8 right-3 top-3 z-[500] flex w-[360px] max-w-[calc(100%-1.5rem)] flex-col rounded-xl border border-slate-700 bg-slate-900/95 shadow-2xl transition-transform ${
          drawerOpen ? '' : 'translate-x-[calc(100%-2.25rem)]'
        }`}
      >
        <button
          onClick={() => setDrawerOpen((o) => !o)}
          aria-label={drawerOpen ? 'Collapse stop sequence' : 'Expand stop sequence'}
          className="absolute left-0 top-1/2 grid h-14 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-md border border-slate-700 bg-slate-800 text-slate-300"
        >
          <ChevronRight size={14} className={drawerOpen ? '' : 'rotate-180'} />
        </button>
        <header className="border-b border-slate-800 p-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Stop sequence</h2>
            {route && (
              <span className="text-[11px] tabular-nums text-slate-400">
                {route.distance_km.toFixed(1)} km · {route.time_min.toFixed(0)} min
              </span>
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs">
            {(['quantum', 'manual'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setDrawerRoute(k)}
                className={`py-1.5 transition ${drawerRoute === k ? (k === 'quantum' ? 'bg-emerald-500/20 text-emerald-200' : 'bg-red-500/20 text-red-200') : 'text-slate-400 hover:text-slate-200'}`}
              >
                {k === 'quantum' ? 'Quantum-optimized' : 'Manual driver'}
              </button>
            ))}
          </div>
        </header>
        <ol className="min-h-0 flex-1 overflow-y-auto p-2">
          {route ? (
            route.order.map((id, k) => {
              const isDepot = id === 'depot'
              const s = stopById[id]
              const coord = route.coords[k]
              const st = status(k)
              return (
                <li key={`${id}-${k}`} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-800/60">
                  <span className={`pin !h-6 !w-6 shrink-0 !text-[10px] ${isDepot ? 'pin-depot !rounded-md' : s?.custom ? 'pin-custom' : 'pin-on'}`}>{isDepot ? 'D' : (s?.label ?? '?')}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-slate-200" title={isDepot ? depot.name : s?.name}>
                      {isDepot ? (k === 0 ? depot.name : 'Return to depot') : s?.name}
                    </div>
                    <div className="text-[10.5px] tabular-nums text-slate-500">
                      {coord ? `${coord[0].toFixed(4)}, ${coord[1].toFixed(4)}` : ''}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="tabular-nums text-slate-300">{cum[k].toFixed(1)} km</div>
                    <div className={`flex items-center justify-end gap-1 text-[10.5px] ${st.cls}`}>
                      {st.icon}
                      {st.txt}
                    </div>
                  </div>
                </li>
              )
            })
          ) : (
            <li className="p-4 text-center text-xs text-slate-500">{loading ? 'Optimizing…' : 'No route yet — configure stops first.'}</li>
          )}
        </ol>
        <footer className="border-t border-slate-800 px-3 py-2 text-[10.5px] text-slate-500">Cumulative km at arrival · status follows the simulated van</footer>
      </aside>
    </main>
  )
}
