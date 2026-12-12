import type { Stop } from './types'

/** Series colours (validated for the dark surface: L 0.48–0.70, CVD-separated). */
export const COLORS = {
  manual: '#ef4444',
  greedy: '#0ea5e9',
  quantum: '#10b981',
  normalZone: '#6366f1',
  peakZone: '#ea580c',
} as const

export const DIESEL_INR_PER_L = 90
export const MAX_STOPS = 30
export const SIM_SECONDS = 14

/** Bengaluru South/West dispatch hubs the depot can be moved to. The id stays "depot" for the solvers. */
export const DEPOT_PRESETS: Stop[] = [
  { id: 'depot', name: 'Depot - RNSIT, Channasandra', lat: 12.9021, lng: 77.5187 },
  { id: 'depot', name: 'Hub - Kengeri Satellite Town', lat: 12.9095, lng: 77.4826 },
  { id: 'depot', name: 'Hub - Banashankari 3rd Stage', lat: 12.9289, lng: 77.5466 },
  { id: 'depot', name: 'Hub - Jayanagar 9th Block', lat: 12.9254, lng: 77.5939 },
  { id: 'depot', name: 'Hub - Vijayanagar', lat: 12.9719, lng: 77.5357 },
]

export const BENGALURU_CENTER: [number, number] = [12.919, 77.537]
