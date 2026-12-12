import { createContext, useContext } from 'react'
import type { OptimizeResponse, SolverParams, Stop, UiStop } from '../lib/types'

export interface PlannerState {
  depot: Stop
  stops: UiStop[]
  stopById: Record<string, UiStop>
  /** Manual driver sequence (all stop ids, including disabled ones). */
  order: string[]
  /** Active stops in manual driver order. */
  activeStops: UiStop[]
  peak: boolean
  params: SolverParams

  result: OptimizeResponse | null
  /** Inputs changed since `result` was computed. */
  stale: boolean
  loading: boolean
  error: string | null
  backendOnline: boolean | null
  fallbackReason: string | null
  lastRunAt: Date | null

  setDepot: (d: Stop) => void
  setOrder: (order: string[]) => void
  toggleStop: (id: string) => void
  setAllPresets: (active: boolean) => void
  addStop: (lat: number, lng: number, name?: string) => boolean
  removeStop: (id: string) => void
  setPeak: (p: boolean) => void
  setParams: (p: SolverParams) => void
  resetAll: () => void
  /** Run /api/optimize now with the current inputs. */
  runOptimize: () => Promise<void>
  /** Restore the default 10-stop RNSIT dataset and solve it. */
  loadDemo: () => Promise<void>
}

export const PlannerContext = createContext<PlannerState | null>(null)

export function usePlanner(): PlannerState {
  const ctx = useContext(PlannerContext)
  if (!ctx) throw new Error('usePlanner must be used inside <PlannerProvider>')
  return ctx
}
