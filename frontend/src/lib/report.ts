import { itineraryRows } from './analytics'
import { DIESEL_INR_PER_L } from './constants'
import type { OptimizeResponse, Stop, UiStop } from './types'

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const n = (v: number | null | undefined, d = 2) => (v === null || v === undefined || Number.isNaN(v) ? '' : v.toFixed(d))

export function buildCsv(result: OptimizeResponse, stops: Record<string, UiStop>, depot: Stop, peak: boolean, generatedAt: Date): string {
  const { manual: m, greedy: g, quantum: q } = result.routes
  const s = result.savings.vs_manual
  const lines: unknown[][] = [
    ['Q-Route Optimization Report'],
    ['Generated', generatedAt.toISOString()],
    ['Depot', depot.name, n(depot.lat, 5), n(depot.lng, 5)],
    ['Peak traffic', peak ? 'ON' : 'OFF'],
    ['Engine', result.engine === 'backend' ? 'FastAPI backend' : 'Browser fallback'],
    ['Distance source', result.road_data?.distance_source ?? 'haversine'],
    [],
    ['Itinerary'],
    ['Stop #', 'Location', 'Latitude', 'Longitude', 'Manual seq', 'Optimized seq', 'Manual leg km', 'Optimized leg km', 'Manual leg min', 'Optimized leg min', 'Manual traffic x', 'Optimized traffic x'],
    ...itineraryRows(result, stops, depot.name).map((r) => [
      r.label,
      r.name,
      n(r.lat, 5),
      n(r.lng, 5),
      r.manualSeq ?? '',
      r.optimizedSeq ?? '',
      n(r.manual?.km),
      n(r.optimized?.km),
      n(r.manual?.min, 1),
      n(r.optimized?.min, 1),
      n(r.manual?.congestion),
      n(r.optimized?.congestion),
    ]),
    [],
    ['Solver comparison'],
    ['Solver', 'Distance km', 'Time min', 'Fuel L', 'CO2 kg', 'Cost (traffic-weighted min)', 'Runtime ms'],
    ...[
      ['Manual driver', m],
      ['Greedy nearest-neighbour', g],
      ['Quantum-inspired SQA', q],
    ].map(([name, r]) => {
      const rr = r as typeof m
      return [name, n(rr.distance_km), n(rr.time_min, 1), n(rr.fuel_l), n(rr.co2_kg), n(rr.cost), n(rr.runtime_ms, 1)]
    }),
    [],
    ['Savings vs manual'],
    ['Distance km', n(s.distance_km)],
    ['Distance %', n(s.distance_pct, 1)],
    ['Time min', n(s.time_min, 1)],
    ['Fuel L', n(s.fuel_l)],
    [`Fuel INR (@${DIESEL_INR_PER_L}/L)`, n(s.fuel_l * DIESEL_INR_PER_L, 0)],
    ['CO2 kg', n(s.co2_kg)],
    [],
    ['Audit'],
    ['Monte-Carlo sweeps', result.params.mc_steps],
    ['Trotter slices', result.params.trotter_slices],
    ['Gamma0', result.params.gamma0],
    ['Temperature', result.params.temperature],
    ['OR-Tools available', result.ortools.available ? 'yes' : 'no'],
    ['OR-Tools agrees', result.ortools.agrees ? 'yes' : 'no'],
    ['OR-Tools gap %', n(result.ortools.gap_pct)],
  ]
  return lines.map((l) => l.map(esc).join(',')).join('\r\n')
}

export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob(['﻿', text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
