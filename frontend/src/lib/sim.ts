import type { RouteResult } from './types'
import { haversineKm } from './solver'

export interface VanState {
  pos: [number, number] | null
  km: number
  minutes: number
  stopsDone: number
  done: boolean
}

interface PreparedLeg {
  pts: [number, number][]
  cum: number[] // cumulative path length (km) at each vertex
}

const prepared = new WeakMap<RouteResult, PreparedLeg[]>()

/** Per-leg polylines (road geometry if present, else straight) with cumulative lengths, memoised per result. */
function legsOf(route: RouteResult): PreparedLeg[] {
  let legs = prepared.get(route)
  if (!legs) {
    legs = route.legs.map((_, i) => {
      const geo = route.leg_geometry?.[i]
      const pts: [number, number][] = geo && geo.length >= 2 ? geo : [route.coords[i], route.coords[i + 1]]
      const cum = [0]
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + haversineKm(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]))
      return { pts, cum }
    })
    prepared.set(route, legs)
  }
  return legs
}

/** Point at fraction f (0..1) of a polyline's length. */
function along({ pts, cum }: PreparedLeg, f: number): [number, number] {
  const total = cum[cum.length - 1]
  if (total <= 0) return pts[pts.length - 1]
  const target = f * total
  let lo = 0
  let hi = cum.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (cum[mid] <= target) lo = mid
    else hi = mid
  }
  const seg = cum[hi] - cum[lo]
  const t = seg > 0 ? (target - cum[lo]) / seg : 0
  const [a, b] = [pts[lo], pts[hi]]
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

/**
 * Position of a van after `simMin` simulated minutes. Each leg takes its traffic-aware
 * time; within a leg the van moves at constant speed along the road polyline.
 */
export function vanAt(route: RouteResult | undefined, simMin: number): VanState {
  if (!route || route.coords.length < 2) return { pos: null, km: 0, minutes: 0, stopsDone: 0, done: false }
  const legs = legsOf(route)
  let t = 0
  let km = 0
  for (let i = 0; i < route.legs.length; i++) {
    const leg = route.legs[i]
    if (simMin <= t + leg.time_min) {
      const f = leg.time_min > 0 ? (simMin - t) / leg.time_min : 1
      return { pos: along(legs[i], f), km: km + leg.distance_km * f, minutes: simMin, stopsDone: i, done: false }
    }
    t += leg.time_min
    km += leg.distance_km
  }
  const end = route.coords[route.coords.length - 1]
  return { pos: end, km, minutes: t, stopsDone: route.legs.length, done: true }
}
