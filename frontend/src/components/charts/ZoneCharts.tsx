import { useState } from 'react'
import { legZones, zoneTotals } from '../../lib/analytics'
import { COLORS } from '../../lib/constants'
import type { RouteResult, UiStop } from '../../lib/types'

function Legend() {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-slate-300">
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS.normalZone }} /> Normal roads
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS.peakZone }} /> Peak traffic zones
      </span>
    </div>
  )
}

/** Horizontal stacked bars: one per leg, split into km on normal roads vs inside peak-traffic hotspots. */
export function LegBreakdownChart({ route, stops }: { route: RouteResult; stops: Record<string, UiStop> }) {
  const [hover, setHover] = useState<number | null>(null)
  const zones = legZones(route)
  const max = Math.max(...route.legs.map((l) => l.distance_km), 0.1)
  const lbl = (id: string) => (id === 'depot' ? 'D' : (stops[id]?.label ?? '?'))
  const h = hover !== null ? { leg: route.legs[hover], z: zones[hover] } : null

  return (
    <div className="relative">
      <Legend />
      <div className="mt-3 space-y-1" onPointerLeave={() => setHover(null)}>
        {route.legs.map((leg, i) => {
          const z = zones[i]
          return (
            <div key={i} className={`grid grid-cols-[64px_1fr_52px] items-center gap-2 rounded py-0.5 text-[11px] ${hover === i ? 'bg-slate-800/60' : ''}`} onPointerEnter={() => setHover(i)}>
              <span className="tabular-nums text-slate-400">
                {lbl(leg.from)} → {lbl(leg.to)}
              </span>
              <div className="flex h-3.5 gap-[2px]">
                {z.normalKm > 0.005 && <div className="h-full rounded-l-[2px]" style={{ width: `${(z.normalKm / max) * 100}%`, background: COLORS.normalZone }} />}
                {z.peakKm > 0.005 && <div className="h-full rounded-r-[4px]" style={{ width: `${(z.peakKm / max) * 100}%`, background: COLORS.peakZone }} />}
              </div>
              <span className="text-right tabular-nums text-slate-300">{leg.distance_km.toFixed(2)}</span>
            </div>
          )
        })}
      </div>
      <div className="mt-1 grid grid-cols-[64px_1fr_52px] gap-2 text-[10px] text-slate-500">
        <span />
        <span>leg distance (km) →</span>
        <span className="text-right">km</span>
      </div>
      {h && (
        <div className="pointer-events-none absolute right-16 top-8 z-10 w-60 rounded-md border border-slate-700 bg-slate-900/95 px-2.5 py-1.5 text-[11px] leading-5 text-slate-200 shadow-xl">
          <div className="font-semibold text-slate-100">
            {h.leg.from_name} → {h.leg.to_name}
          </div>
          <div>Distance: {h.leg.distance_km.toFixed(2)} km ({h.z.peakKm.toFixed(2)} km in peak zones)</div>
          <div>Drive time: {h.leg.time_min.toFixed(1)} min · traffic ×{h.leg.congestion.toFixed(2)}</div>
          <div className="text-slate-400">Congestion delay ≈ {h.z.delayMin.toFixed(1)} min</div>
        </div>
      )}
    </div>
  )
}

function Donut({ title, route }: { title: string; route: RouteResult }) {
  const t = zoneTotals(route)
  const total = t.normalKm + t.peakKm || 1
  const R = 52
  const C = 2 * Math.PI * R
  const gap = 3
  const segs = [
    { k: 'Normal roads', v: t.normalKm, color: COLORS.normalZone },
    { k: 'Peak traffic zones', v: t.peakKm, color: COLORS.peakZone },
  ].filter((s) => s.v > 0.01)
  let offset = 0
  return (
    <figure className="flex flex-col items-center">
      <svg viewBox="0 0 140 140" className="h-36 w-36" role="img" aria-label={`${title}: ${t.normalKm.toFixed(1)} km normal roads, ${t.peakKm.toFixed(1)} km in peak zones`}>
        <circle cx={70} cy={70} r={R} fill="none" stroke="#1e293b" strokeWidth={16} />
        {segs.map((s) => {
          const len = (s.v / total) * C
          const dash = Math.max(0, len - (segs.length > 1 ? gap : 0))
          const el = (
            <circle key={s.k} cx={70} cy={70} r={R} fill="none" stroke={s.color} strokeWidth={16} strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)">
              <title>{`${s.k}: ${s.v.toFixed(2)} km (${((s.v / total) * 100).toFixed(0)}%)`}</title>
            </circle>
          )
          offset += len
          return el
        })}
        <text x={70} y={68} textAnchor="middle" className="fill-slate-50 text-[18px] font-semibold">
          {total.toFixed(1)}
        </text>
        <text x={70} y={84} textAnchor="middle" className="fill-slate-500 text-[10px]">
          km total
        </text>
      </svg>
      <figcaption className="mt-1 text-center text-xs">
        <div className="font-medium text-slate-200">{title}</div>
        <div className="tabular-nums text-slate-400">
          {t.peakKm.toFixed(1)} km in peak zones ({((t.peakKm / total) * 100).toFixed(0)}%)
        </div>
      </figcaption>
    </figure>
  )
}

export function ZoneDonuts({ manual, quantum }: { manual: RouteResult; quantum: RouteResult }) {
  return (
    <div>
      <Legend />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Donut title="Manual driver route" route={manual} />
        <Donut title="Quantum-optimized route" route={quantum} />
      </div>
    </div>
  )
}

/** Congestion delay minutes per route, stacked normal-road vs peak-zone share. */
export function DelayBars({ manual, quantum }: { manual: RouteResult; quantum: RouteResult }) {
  const rows = [
    { name: 'Manual', t: zoneTotals(manual) },
    { name: 'Quantum SQA', t: zoneTotals(quantum) },
  ]
  const max = Math.max(...rows.map((r) => r.t.normalDelayMin + r.t.peakDelayMin), 0.1)
  return (
    <div className="space-y-2">
      {rows.map(({ name, t }) => {
        const total = t.normalDelayMin + t.peakDelayMin
        return (
          <div key={name} className="grid grid-cols-[90px_1fr_64px] items-center gap-2 text-xs" title={`${name}: ${t.normalDelayMin.toFixed(1)} min on normal roads + ${t.peakDelayMin.toFixed(1)} min in peak zones`}>
            <span className="text-slate-300">{name}</span>
            <div className="flex h-4 gap-[2px]">
              <div className="h-full rounded-l-[2px]" style={{ width: `${(t.normalDelayMin / max) * 100}%`, background: COLORS.normalZone }} />
              <div className="h-full rounded-r-[4px]" style={{ width: `${(t.peakDelayMin / max) * 100}%`, background: COLORS.peakZone }} />
            </div>
            <span className="text-right tabular-nums text-slate-200">{total.toFixed(0)} min</span>
          </div>
        )
      })}
      <p className="text-[10.5px] leading-4 text-slate-500">Delay = drive time × (1 − 1/traffic multiplier), apportioned to zones by distance share.</p>
    </div>
  )
}
