import type { Hotspot, SolverParams, Stop } from './types'

// Mirrors backend/optimizer.py so the UI works fully offline.
export const DEPOT: Stop = { id: 'depot', name: 'Depot - RNSIT, Channasandra', lat: 12.9021, lng: 77.5187 }

export const PRESET_STOPS: Stop[] = [
  { id: 's1', name: 'Uttarahalli', lat: 12.905, lng: 77.544 },
  { id: 's2', name: 'Banashankari 2nd Stage', lat: 12.9255, lng: 77.5468 },
  { id: 's3', name: 'Jayanagar 4th Block', lat: 12.925, lng: 77.5838 },
  { id: 's4', name: 'Kengeri Satellite Town', lat: 12.9135, lng: 77.487 },
  { id: 's5', name: 'RR Nagar (Rajarajeshwari Nagar)', lat: 12.9274, lng: 77.5155 },
  { id: 's6', name: 'Nayandahalli (Mysore Rd)', lat: 12.9442, lng: 77.5249 },
  { id: 's7', name: 'Hosakerehalli', lat: 12.933, lng: 77.543 },
  { id: 's8', name: 'JP Nagar 6th Phase', lat: 12.9063, lng: 77.5857 },
  { id: 's9', name: 'Padmanabhanagar', lat: 12.9165, lng: 77.559 },
  { id: 's10', name: 'Chikkalasandra', lat: 12.9126, lng: 77.553 },
]

export const HOTSPOTS: Hotspot[] = [
  { name: 'Banashankari TTMC Junction', lat: 12.9183, lng: 77.5738, intensity: 1.0, radius_km: 1.3 },
  { name: 'Kathriguppe ORR / Hosakerehalli', lat: 12.93, lng: 77.545, intensity: 0.8, radius_km: 1.1 },
  { name: 'Nayandahalli Junction (Mysore Rd)', lat: 12.946, lng: 77.526, intensity: 1.0, radius_km: 1.2 },
  { name: 'South End Circle, Jayanagar', lat: 12.937, lng: 77.58, intensity: 0.7, radius_km: 1.0 },
  { name: 'Kengeri TTMC (Mysore Rd)', lat: 12.914, lng: 77.484, intensity: 0.6, radius_km: 1.0 },
  { name: 'Kanakapura Rd / JP Nagar', lat: 12.906, lng: 77.573, intensity: 0.8, radius_km: 1.2 },
  { name: 'Uttarahalli Main Rd', lat: 12.908, lng: 77.539, intensity: 0.5, radius_km: 0.9 },
  { name: 'Basavanagudi (Bull Temple Rd circles)', lat: 12.9425, lng: 77.57, intensity: 0.8, radius_km: 1.0 },
  { name: 'Central Silk Board Junction', lat: 12.9177, lng: 77.6238, intensity: 1.0, radius_km: 1.6 },
]

export const DEFAULT_PARAMS: SolverParams = {
  mc_steps: 400,
  gamma0: 3.0,
  traffic_weight: 1.0,
  trotter_slices: 12,
  temperature: 0.02,
  seed: 42,
  ortools_time_ms: 200,
}

export const MODEL = {
  ROAD_CIRCUITY: 1.35,
  FREE_FLOW_KMPH: 30,
  BASE_URBAN_CONGESTION: 0.12,
  PEAK_SEVERITY: 1.6,
  VAN_KMPL: 11,
  IDLE_FUEL_FACTOR: 0.55,
  CO2_KG_PER_L: 2.68,
}
