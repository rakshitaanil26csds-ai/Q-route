/**
 * Browser-side port of backend/optimizer.py: used automatically when the FastAPI
 * backend is unreachable. Same cost model, greedy baseline and Simulated Quantum
 * Annealing (Path-Integral Monte Carlo) — only the OR-Tools cross-check is missing.
 */
import { HOTSPOTS, MODEL } from './data'
import type { ConvergencePoint, OptimizeRequest, OptimizeResponse, RouteResult, Savings, Stop } from './types'

type Matrix = number[][]

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371.0088
  const toRad = (d: number) => (d * Math.PI) / 180
  const p1 = toRad(lat1)
  const p2 = toRad(lat2)
  const dp = p2 - p1
  const dl = toRad(lng2 - lng1)
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2
  return 2 * r * Math.asin(Math.sqrt(a))
}

function hotspotScore(a: Stop, b: Stop, samples = 7): number {
  let total = 0
  for (let s = 0; s < samples; s++) {
    const t = s / (samples - 1)
    const la = a.lat + t * (b.lat - a.lat)
    const ln = a.lng + t * (b.lng - a.lng)
    for (const h of HOTSPOTS) {
      const d = haversineKm(la, ln, h.lat, h.lng)
      total += h.intensity * Math.exp(-(d * d) / (2 * h.radius_km ** 2))
    }
  }
  return total / samples
}

interface CostModel {
  dist: Matrix
  congestion: Matrix
  time: Matrix
  cost: Matrix
}

function buildModel(nodes: Stop[], peak: boolean, trafficWeight: number): CostModel {
  const n = nodes.length
  const z = () => Array.from({ length: n }, () => new Array<number>(n).fill(0))
  const dist = z()
  const congestion = z()
  const time = z()
  const cost = z()
  for (let i = 0; i < n; i++) {
    congestion[i][i] = 1
    for (let j = i + 1; j < n; j++) {
      const d = haversineKm(nodes[i].lat, nodes[i].lng, nodes[j].lat, nodes[j].lng) * MODEL.ROAD_CIRCUITY
      let c = 1 + MODEL.BASE_URBAN_CONGESTION
      if (peak) c += MODEL.PEAK_SEVERITY * hotspotScore(nodes[i], nodes[j])
      const free = (d / MODEL.FREE_FLOW_KMPH) * 60
      dist[i][j] = dist[j][i] = d
      congestion[i][j] = congestion[j][i] = c
      time[i][j] = time[j][i] = free * c
      cost[i][j] = cost[j][i] = free * (1 + trafficWeight * (c - 1))
    }
  }
  return { dist, congestion, time, cost }
}

const tourCost = (t: number[], C: Matrix) => {
  let s = 0
  for (let k = 0; k < t.length - 1; k++) s += C[t[k]][t[k + 1]]
  return s
}

export function greedy(C: Matrix): number[] {
  const n = C.length
  const tour = [0]
  const left = new Set<number>(Array.from({ length: n - 1 }, (_, i) => i + 1))
  while (left.size) {
    const last = tour[tour.length - 1]
    let best = -1
    for (const j of left) if (best < 0 || C[last][j] < C[last][best]) best = j
    tour.push(best)
    left.delete(best)
  }
  return [...tour, 0]
}

function twoOptPolish(tour: number[], C: Matrix): number[] {
  const t = tour.slice()
  let improved = true
  while (improved) {
    improved = false
    for (let i = 1; i < t.length - 2; i++) {
      for (let j = i + 1; j < t.length - 1; j++) {
        const [a, b, c, d] = [t[i - 1], t[i], t[j], t[j + 1]]
        if (C[a][c] + C[b][d] < C[a][b] + C[c][d] - 1e-9) {
          reverse(t, i, j)
          improved = true
        }
      }
    }
  }
  return t
}

function reverse(t: number[], i: number, j: number) {
  while (i < j) {
    ;[t[i], t[j]] = [t[j], t[i]]
    i++
    j--
  }
}

/** Mulberry32 — small seeded PRNG so runs are reproducible. */
function rngFrom(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function simulatedQuantumAnnealing(
  C: Matrix,
  init: number[],
  p: { mc_steps: number; gamma0: number; trotter_slices: number; temperature: number; seed: number },
): { tour: number[]; history: ConvergencePoint[] } {
  const rnd = rngFrom(p.seed)
  const randInt = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1)) // inclusive
  const n = C.length
  const inner = n - 1
  const P = Math.max(2, Math.round(p.trotter_slices))
  const steps = Math.max(1, Math.round(p.mc_steps))
  let sum = 0
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) sum += C[i][j]
  const scale = n > 1 ? sum / (n * (n - 1)) : 1
  const PT = Math.max(1e-6, p.temperature * scale * P)
  const g0 = Math.max(1e-6, p.gamma0 * scale)
  const g1 = 1e-3 * scale
  const key = (a: number, b: number) => (a < b ? a * 4096 + b : b * 4096 + a)
  const edges = (t: number[]) => {
    const s = new Set<number>()
    for (let k = 0; k < t.length - 1; k++) s.add(key(t[k], t[k + 1]))
    return s
  }

  const reps: number[][] = []
  for (let k = 0; k < P; k++) {
    const t = init.slice()
    if (k > 0 && inner > 2) {
      for (let m = 0; m < Math.max(1, inner >> 1); m++) {
        let i = randInt(1, inner)
        let j = randInt(1, inner)
        if (i > j) [i, j] = [j, i]
        reverse(t, i, j)
      }
    }
    reps.push(t)
  }
  const es = reps.map(edges)
  const costs = reps.map((t) => tourCost(t, C))
  let bi = 0
  costs.forEach((c, k) => (c < costs[bi] ? (bi = k) : 0))
  let bestTour = reps[bi].slice()
  let bestCost = costs[bi]
  const mean = () => costs.reduce((a, b) => a + b, 0) / P
  const history: ConvergencePoint[] = [{ iter: 0, best: bestCost, mean: mean(), gamma: g0 / scale, jperp: 0 }]
  if (inner < 3) return { tour: bestTour, history }

  const recordEvery = Math.max(1, Math.floor(steps / 200))
  for (let step = 1; step <= steps; step++) {
    const gamma = g0 * (g1 / g0) ** (step / steps)
    const J = -0.5 * PT * Math.log(Math.max(Math.tanh(gamma / PT), 1e-300))
    for (let k = 0; k < P; k++) {
      const t = reps[k]
      const mine = es[k]
      const up = es[(k + 1) % P]
      const down = es[(k - 1 + P) % P]
      for (let m = 0; m < inner * 2; m++) {
        let removed: number[]
        let added: number[]
        let dCost: number
        let apply: () => void
        if (rnd() < 0.65 || inner < 4) {
          let i = randInt(1, inner)
          let j = randInt(1, inner - 1)
          if (j >= i) j++
          if (i > j) [i, j] = [j, i]
          const [a, b, c, d] = [t[i - 1], t[i], t[j], t[j + 1]]
          removed = [key(a, b), key(c, d)]
          added = [key(a, c), key(b, d)]
          dCost = C[a][c] + C[b][d] - C[a][b] - C[c][d]
          apply = () => reverse(t, i, j)
        } else {
          const L = randInt(1, Math.min(3, inner - 2))
          const i = randInt(1, inner - L + 1)
          const e = i + L - 1
          const choices: number[] = []
          for (let q = 0; q <= inner; q++) if (q < i - 1 || q > e) choices.push(q)
          if (!choices.length) continue
          const q = choices[Math.floor(rnd() * choices.length)]
          const [a, s0, s1, b, x, y] = [t[i - 1], t[i], t[e], t[e + 1], t[q], t[q + 1]]
          const rev = rnd() < 0.5
          const [h, tl] = rev ? [s1, s0] : [s0, s1]
          removed = [key(a, s0), key(s1, b), key(x, y)]
          added = [key(a, b), key(x, h), key(tl, y)]
          dCost = C[a][b] + C[x][h] + C[tl][y] - C[a][s0] - C[s1][b] - C[x][y]
          apply = () => {
            const seg = t.slice(i, e + 1)
            if (rev) seg.reverse()
            const rest = [...t.slice(0, i), ...t.slice(e + 1)]
            const ins = q < i ? q + 1 : q + 1 - L
            const next = [...rest.slice(0, ins), ...seg, ...rest.slice(ins)]
            for (let z = 0; z < next.length; z++) t[z] = next[z]
          }
        }
        let dOverlap = 0
        for (const r of removed) dOverlap -= (up.has(r) ? 1 : 0) + (down.has(r) ? 1 : 0)
        for (const r of added) dOverlap += (up.has(r) ? 1 : 0) + (down.has(r) ? 1 : 0)
        const dE = dCost - J * dOverlap
        if (dE <= 0 || rnd() < Math.exp(-dE / PT)) {
          apply()
          for (const r of removed) mine.delete(r)
          for (const r of added) mine.add(r)
          costs[k] += dCost
          if (costs[k] < bestCost - 1e-9) {
            costs[k] = bestCost = tourCost(t, C)
            bestTour = t.slice()
          }
        }
      }
    }
    if (step % recordEvery === 0 || step === steps) {
      history.push({ iter: step, best: bestCost, mean: mean(), gamma: gamma / scale, jperp: J / scale })
    }
  }
  return { tour: bestTour, history }
}

function summarise(tour: number[], nodes: Stop[], m: CostModel, runtime: number): RouteResult {
  let dist = 0
  let time = 0
  let fuel = 0
  const legs = []
  for (let k = 0; k < tour.length - 1; k++) {
    const [i, j] = [tour[k], tour[k + 1]]
    const d = m.dist[i][j]
    const c = m.congestion[i][j]
    const t = m.time[i][j]
    fuel += (d / MODEL.VAN_KMPL) * (1 + MODEL.IDLE_FUEL_FACTOR * (c - 1))
    dist += d
    time += t
    legs.push({
      from: nodes[i].id,
      from_name: nodes[i].name,
      to: nodes[j].id,
      to_name: nodes[j].name,
      distance_km: d,
      time_min: t,
      congestion: c,
    })
  }
  return {
    order: tour.map((i) => nodes[i].id),
    coords: tour.map((i) => [nodes[i].lat, nodes[i].lng]),
    legs,
    distance_km: dist,
    time_min: time,
    fuel_l: fuel,
    co2_kg: fuel * MODEL.CO2_KG_PER_L,
    cost: tourCost(tour, m.cost),
    runtime_ms: runtime,
  }
}

function savings(b: RouteResult, o: RouteResult): Savings {
  const d = b.distance_km - o.distance_km
  return {
    distance_km: d,
    distance_pct: b.distance_km ? (100 * d) / b.distance_km : 0,
    time_min: b.time_min - o.time_min,
    time_pct: b.time_min ? (100 * (b.time_min - o.time_min)) / b.time_min : 0,
    fuel_l: b.fuel_l - o.fuel_l,
    co2_kg: b.co2_kg - o.co2_kg,
  }
}

export function optimizeLocally(req: OptimizeRequest): OptimizeResponse {
  const nodes = [req.depot, ...req.stops]
  const idx = new Map(nodes.map((n, i) => [n.id, i]))
  const manualIds = req.manual_order.filter((id) => idx.has(id) && id !== req.depot.id)
  for (const s of req.stops) if (!manualIds.includes(s.id)) manualIds.push(s.id)
  const manualTour = [0, ...manualIds.map((id) => idx.get(id)!), 0]
  const m = buildModel(nodes, req.peak_traffic, req.params.traffic_weight)

  let t0 = performance.now()
  const manual = summarise(manualTour, nodes, m, 0)
  manual.runtime_ms = performance.now() - t0

  t0 = performance.now()
  const g = greedy(m.cost)
  const greedyRes = summarise(g, nodes, m, performance.now() - t0)

  t0 = performance.now()
  const { tour, history } = simulatedQuantumAnnealing(m.cost, g, req.params)
  const polished = twoOptPolish(tour, m.cost)
  const quantum = summarise(polished, nodes, m, performance.now() - t0)
  quantum.winner = 'sqa'

  return {
    routes: { manual, greedy: greedyRes, quantum },
    convergence: history,
    ortools: {
      available: false,
      cost: null,
      sqa_cost: quantum.cost,
      gap_pct: null,
      agrees: false,
      runtime_ms: 0,
      order: null,
    },
    savings: { vs_manual: savings(manual, quantum), vs_greedy: savings(greedyRes, quantum) },
    params: req.params,
    peak_traffic: req.peak_traffic,
    engine: 'browser',
    road_data: { distance_source: 'haversine', geometry_source: 'straight', matrix_ms: 0, geometry_ms: 0, osrm_calibration: null },
  }
}
