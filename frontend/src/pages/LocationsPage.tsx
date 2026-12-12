import { Atom, Building2, Crosshair, ListOrdered, Loader2, MapPin, MousePointerClick, Plus, RotateCcw, TrafficCone } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { MapContainer } from 'react-leaflet'
import { useNavigate } from 'react-router-dom'
import { BaseTiles, ClickCatcher, DepotMarker, HotspotLayer, RouteLine, StopMarkers } from '../components/map/MapLayers'
import ParamPanel from '../components/ParamPanel'
import StopList from '../components/StopList'
import { Panel } from '../components/ui'
import { BENGALURU_CENTER, DEPOT_PRESETS, MAX_STOPS } from '../lib/constants'
import { DEFAULT_PARAMS } from '../lib/data'
import { btn } from '../lib/styles'
import { usePlanner } from '../state/planner'

type ClickMode = 'stop' | 'depot'

const inputCls = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none'

export default function LocationsPage() {
  const navigate = useNavigate()
  const p = usePlanner()
  const [mode, setMode] = useState<ClickMode>('stop')
  const [form, setForm] = useState({ name: '', lat: '', lng: '' })
  const [formErr, setFormErr] = useState<string | null>(null)

  const presets = p.stops.filter((s) => !s.custom)
  const depotPresetIdx = DEPOT_PRESETS.findIndex((d) => d.lat === p.depot.lat && d.lng === p.depot.lng)
  const previewLine: [number, number][] = [[p.depot.lat, p.depot.lng], ...p.activeStops.map((s): [number, number] => [s.lat, s.lng]), [p.depot.lat, p.depot.lng]]

  const onMapClick = (lat: number, lng: number) => {
    if (mode === 'depot') {
      p.setDepot({ id: 'depot', name: `Custom depot (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng })
      setMode('stop')
    } else p.addStop(lat, lng)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const lat = Number(form.lat)
    const lng = Number(form.lng)
    if (!form.lat || !form.lng || !Number.isFinite(lat) || !Number.isFinite(lng)) return setFormErr('Enter numeric latitude and longitude.')
    if (lat < 12.7 || lat > 13.3 || lng < 77.3 || lng > 77.9) return setFormErr('Coordinates must be within Bengaluru (lat 12.7–13.3, lng 77.3–77.9).')
    if (p.addStop(lat, lng, form.name)) {
      setForm({ name: '', lat: '', lng: '' })
      setFormErr(null)
    }
  }

  const run = () => {
    p.runOptimize()
    navigate('/map')
  }

  return (
    <main className="grid lg:h-[calc(100dvh-var(--nav-h))] lg:grid-cols-[460px_minmax(0,1fr)]">
      {/* ---------- left: dispatch inputs ---------- */}
      <div className="flex min-h-0 flex-col border-r border-slate-800">
        <div className="min-h-0 flex-1 space-y-4 p-4 lg:overflow-y-auto">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-400">Step 1 · Dispatch inputs</div>
            <h1 className="mt-0.5 text-lg font-semibold text-slate-50">Starting point & delivery stops</h1>
          </div>

          <Panel title="Depot / starting point" icon={<Building2 size={16} className="text-amber-400" />}>
            <div className="flex gap-2">
              <select
                aria-label="Depot"
                value={depotPresetIdx}
                onChange={(e) => p.setDepot(DEPOT_PRESETS[Number(e.target.value)])}
                className={inputCls}
              >
                {depotPresetIdx < 0 && <option value={-1}>{p.depot.name}</option>}
                {DEPOT_PRESETS.map((d, i) => (
                  <option key={d.name} value={i}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setMode(mode === 'depot' ? 'stop' : 'depot')}
                className={`${btn.ghost} shrink-0 ${mode === 'depot' ? '!border-amber-500 !bg-amber-500/15 !text-amber-200' : ''}`}
              >
                <Crosshair size={13} /> {mode === 'depot' ? 'Click map…' : 'Pick on map'}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] tabular-nums text-slate-500">
              {p.depot.lat.toFixed(4)}, {p.depot.lng.toFixed(4)} · van starts and returns here
            </p>
          </Panel>

          <Panel title="Add a delivery stop" icon={<Plus size={16} className="text-cyan-400" />} right={<span className="text-[11px] tabular-nums text-slate-500">{p.stops.length}/{MAX_STOPS}</span>}>
            <form onSubmit={submit} className="grid grid-cols-[1fr_90px_90px_auto] gap-2">
              <input aria-label="Stop name" placeholder="Stop name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              <input aria-label="Latitude" placeholder="12.9300" inputMode="decimal" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} className={inputCls} />
              <input aria-label="Longitude" placeholder="77.5500" inputMode="decimal" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} className={inputCls} />
              <button type="submit" className={btn.ghost}>
                Add
              </button>
            </form>
            {formErr && <p className="mt-1.5 text-[11px] text-amber-300">{formErr}</p>}
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
              <MousePointerClick size={12} /> Or click anywhere on the map to drop a stop there.
            </p>
          </Panel>

          <Panel
            title="South/West Bengaluru presets"
            icon={<MapPin size={16} className="text-indigo-400" />}
            right={
              <div className="flex gap-2 text-[11px]">
                <button onClick={() => p.setAllPresets(true)} className="text-slate-400 hover:text-slate-200">all</button>
                <button onClick={() => p.setAllPresets(false)} className="text-slate-400 hover:text-slate-200">none</button>
              </div>
            }
          >
            <div className="flex flex-wrap gap-1.5">
              {presets.map((s) => (
                <button
                  key={s.id}
                  onClick={() => p.toggleStop(s.id)}
                  aria-pressed={s.active}
                  className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                    s.active ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-100' : 'border-slate-700 text-slate-500 line-through hover:text-slate-300'
                  }`}
                >
                  {s.label}. {s.name.replace(/ \(.*\)$/, '')}
                </button>
              ))}
            </div>
          </Panel>

          <Panel
            title="Manual driver sequence"
            icon={<ListOrdered size={16} className="text-red-400" />}
            right={
              <button onClick={p.resetAll} className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200">
                <RotateCcw size={11} /> reset demo
              </button>
            }
          >
            <p className="mb-2 text-[11px] leading-4 text-slate-500">Drag to reorder — this is the baseline the driver would follow. Untick to skip a stop.</p>
            <StopList order={p.order} stops={p.stopById} onReorder={p.setOrder} onToggle={p.toggleStop} onRemove={p.removeStop} />
          </Panel>

          <Panel title="Vehicle & traffic" icon={<TrafficCone size={16} className="text-orange-400" />}>
            <label className="mb-4 flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 px-3 py-2">
              <span className="text-xs">
                <span className="font-medium text-slate-200">Peak-hour traffic</span>
                <span className="block text-[11px] text-slate-500">Apply Bengaluru congestion hotspots to travel times</span>
              </span>
              <input type="checkbox" checked={p.peak} onChange={(e) => p.setPeak(e.target.checked)} className="h-4 w-4 accent-orange-500" />
            </label>
            <ParamPanel params={p.params} onChange={p.setParams} onReset={() => p.setParams(DEFAULT_PARAMS)} icon={<Atom size={16} className="text-violet-400" />} />
          </Panel>
        </div>

        <div className="sticky bottom-0 z-[600] border-t border-slate-800 bg-slate-950/95 p-3">
          {p.error && <p className="mb-2 text-[11px] text-amber-300">{p.error}</p>}
          <button onClick={run} disabled={p.activeStops.length < 2} className={`${btn.primary} w-full justify-center py-2.5`}>
            {p.loading ? <Loader2 size={16} className="animate-spin" /> : <Atom size={16} />}
            Run Quantum Optimization →
          </button>
          <p className="mt-1.5 text-center text-[11px] text-slate-500">
            {p.activeStops.length} active stops · {p.params.mc_steps} sweeps · T = {p.params.temperature.toFixed(3)} · peak {p.peak ? 'on' : 'off'}
          </p>
        </div>
      </div>

      {/* ---------- right: map preview ---------- */}
      <section className="relative order-first h-[45vh] min-h-0 lg:order-none lg:h-auto">
        <MapContainer center={BENGALURU_CENTER} zoom={13} className={`h-full w-full ${mode === 'depot' ? 'cursor-crosshair' : ''}`}>
          <BaseTiles />
          <ClickCatcher onClick={onMapClick} />
          <HotspotLayer show={p.peak} />
          <RouteLine positions={previewLine} kind="preview" />
          <DepotMarker depot={p.depot} />
          <StopMarkers stops={p.order.map((id) => p.stopById[id]).filter(Boolean)} onClick={p.toggleStop} hint={(s) => (s.active ? 'Click pin to skip this stop' : 'Skipped · click pin to include')} />
        </MapContainer>
        <div className="absolute left-14 top-3 z-[500] rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-[11px] text-slate-300 shadow-xl">
          {mode === 'depot' ? (
            <span className="text-amber-300">Click the map to place the depot</span>
          ) : (
            <>Click map → add stop · click pin → toggle · dotted line = manual driver order</>
          )}
        </div>
      </section>
    </main>
  )
}
