export interface Stop {
  id: string
  name: string
  lat: number
  lng: number
}

export interface UiStop extends Stop {
  label: string
  active: boolean
  custom?: boolean
}

export interface Hotspot {
  name: string
  lat: number
  lng: number
  intensity: number
  radius_km: number
}

export interface SolverParams {
  mc_steps: number
  gamma0: number
  traffic_weight: number
  trotter_slices: number
  temperature: number
  seed: number
  ortools_time_ms: number
}

export interface Leg {
  from: string
  from_name: string
  to: string
  to_name: string
  distance_km: number
  time_min: number
  congestion: number
}

export interface RouteResult {
  order: string[]
  coords: [number, number][]
  legs: Leg[]
  distance_km: number
  time_min: number
  fuel_l: number
  co2_kg: number
  cost: number
  runtime_ms: number
  winner?: 'sqa' | 'ortools'
  /** One road polyline ([lat, lng][]) per leg; present for manual & quantum routes. */
  leg_geometry?: [number, number][][]
  geometry_source?: 'osrm' | 'straight'
}

export interface RoadData {
  distance_source: 'osrm' | 'haversine'
  geometry_source: 'osrm' | 'straight'
  matrix_ms: number
  geometry_ms: number
  osrm_calibration: number | null
}

export interface ConvergencePoint {
  iter: number
  best: number
  mean: number
  gamma: number
  jperp: number
}

export interface Savings {
  distance_km: number
  distance_pct: number
  time_min: number
  time_pct: number
  fuel_l: number
  co2_kg: number
}

export interface OptimizeResponse {
  routes: { manual: RouteResult; greedy: RouteResult; quantum: RouteResult }
  convergence: ConvergencePoint[]
  ortools: {
    available: boolean
    cost: number | null
    sqa_cost: number
    gap_pct: number | null
    agrees: boolean
    runtime_ms: number
    order: string[] | null
  }
  savings: { vs_manual: Savings; vs_greedy: Savings }
  params: SolverParams
  peak_traffic: boolean
  engine: 'backend' | 'browser'
  manual_geometry?: [number, number][]
  optimized_geometry?: [number, number][]
  road_data?: RoadData
}

export interface OptimizeRequest {
  depot: Stop
  stops: Stop[]
  manual_order: string[]
  peak_traffic: boolean
  params: SolverParams
}
