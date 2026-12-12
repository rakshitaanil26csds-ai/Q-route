import { HOTSPOTS } from './data'
import { haversineKm } from './solver'
import type { OptimizeResponse, RouteResult, UiStop } from './types'

export interface LegZone {
  normalKm: number
  peakKm: number
  /** Minutes lost to congestion vs free flow: time × (1 − 1/multiplier). */
  delayMin: number
  normalDelayMin: number
  peakDelayMin: number
}

const inHotspot = (lat: number, lng: number) => HOTSPOTS.some((h) => haversineKm(lat, lng, h.lat, h.lng) <= h.radius_km)

const zoneCache = new WeakMap<RouteResult, LegZone[]>()

/**
 * Splits each leg's distance into km driven inside Bengaluru peak-traffic hotspot zones vs normal roads,
 * walking the OSRM road polyline (or the straight leg offline) in ≤100 m steps.
 * Congestion delay is apportioned to the zones by distance share.
 */
export function legZones(route: RouteResult): LegZone[] {
  const cached = zoneCache.get(route)
  if (cached) return cached
  const out = route.legs.map((leg, i) => {
    const geo = route.leg_geometry?.[i]
    const pts: [number, number][] = geo && geo.length >= 2 ? geo : [route.coords[i], route.coords[i + 1]]
    let total = 0
    let inside = 0
    for (let k = 1; k < pts.length; k++) {
      const [a, b] = [pts[k - 1], pts[k]]
      const d = haversineKm(a[0], a[1], b[0], b[1])
      const steps = Math.max(1, Math.ceil(d / 0.1))
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps
        total += d / steps
        if (inHotspot(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) inside += d / steps
      }
    }
    const frac = total > 0 ? inside / total : 0
    const delayMin = leg.time_min * (1 - 1 / Math.max(1, leg.congestion))
    return {
      normalKm: leg.distance_km * (1 - frac),
      peakKm: leg.distance_km * frac,
      delayMin,
      normalDelayMin: delayMin * (1 - frac),
      peakDelayMin: delayMin * frac,
    }
  })
  zoneCache.set(route, out)
  return out
}

export function zoneTotals(route: RouteResult) {
  return legZones(route).reduce(
    (acc, z) => ({
      normalKm: acc.normalKm + z.normalKm,
      peakKm: acc.peakKm + z.peakKm,
      normalDelayMin: acc.normalDelayMin + z.normalDelayMin,
      peakDelayMin: acc.peakDelayMin + z.peakDelayMin,
    }),
    { normalKm: 0, peakKm: 0, normalDelayMin: 0, peakDelayMin: 0 },
  )
}

/** Cumulative km at arrival of each node in route.order (index 0 = depot start = 0). */
export function cumulativeKm(route: RouteResult): number[] {
  const out = [0]
  route.legs.forEach((l) => out.push(out[out.length - 1] + l.distance_km))
  return out
}

export interface ItineraryRow {
  id: string
  label: string
  name: string
  lat: number
  lng: number
  manualSeq: number | null
  optimizedSeq: number | null
  manual: { km: number; min: number; congestion: number } | null
  optimized: { km: number; min: number; congestion: number } | null
}

/** One row per delivery stop (in optimized order) plus the return-to-depot leg; metrics are for the leg arriving at that stop. */
export function itineraryRows(result: OptimizeResponse, stops: Record<string, UiStop>, depotName: string): ItineraryRow[] {
  const { manual, quantum } = result.routes
  const arriving = (r: RouteResult, idx: number) => {
    const l = idx > 0 ? r.legs[idx - 1] : undefined
    return l ? { km: l.distance_km, min: l.time_min, congestion: l.congestion } : null
  }
  const rows: ItineraryRow[] = quantum.order.slice(1, -1).map((id) => {
    const qi = quantum.order.indexOf(id)
    const mi = manual.order.indexOf(id)
    const s = stops[id]
    const leg = quantum.legs[qi - 1]
    return {
      id,
      label: s?.label ?? '?',
      name: s?.name ?? leg?.to_name ?? id,
      lat: s?.lat ?? NaN,
      lng: s?.lng ?? NaN,
      manualSeq: mi > 0 ? mi : null,
      optimizedSeq: qi,
      manual: mi > 0 ? arriving(manual, mi) : null,
      optimized: arriving(quantum, qi),
    }
  })
  rows.push({
    id: 'depot-return',
    label: 'D',
    name: `Return to ${depotName}`,
    lat: quantum.coords[quantum.coords.length - 1]?.[0] ?? NaN,
    lng: quantum.coords[quantum.coords.length - 1]?.[1] ?? NaN,
    manualSeq: manual.order.length - 1,
    optimizedSeq: quantum.order.length - 1,
    manual: arriving(manual, manual.order.length - 1),
    optimized: arriving(quantum, quantum.order.length - 1),
  })
  return rows
}

export const fmt = (v: number | null | undefined, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '—' : v.toFixed(d))
