import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { checkBackend, optimize } from '../lib/api'
import { MAX_STOPS } from '../lib/constants'
import { DEFAULT_PARAMS, DEPOT, PRESET_STOPS } from '../lib/data'
import type { OptimizeRequest, OptimizeResponse, SolverParams, Stop, UiStop } from '../lib/types'
import { PlannerContext, type PlannerState } from './planner'

const initialStops = (): UiStop[] => PRESET_STOPS.map((s, i) => ({ ...s, label: String(i + 1), active: true }))

function buildRequest(depot: Stop, active: UiStop[], peak: boolean, params: SolverParams): OptimizeRequest {
  return {
    depot: { ...depot, id: 'depot' },
    stops: active.map(({ id, name, lat, lng }) => ({ id, name, lat, lng })),
    manual_order: active.map((s) => s.id),
    peak_traffic: peak,
    params,
  }
}

const signature = (req: OptimizeRequest) => JSON.stringify(req)

export default function PlannerProvider({ children }: { children: ReactNode }) {
  const [depot, setDepotState] = useState<Stop>(DEPOT)
  const [stops, setStops] = useState<UiStop[]>(initialStops)
  const [order, setOrder] = useState<string[]>(() => PRESET_STOPS.map((s) => s.id))
  const [peak, setPeak] = useState(true)
  const [params, setParams] = useState<SolverParams>(DEFAULT_PARAMS)
  const [result, setResult] = useState<OptimizeResponse | null>(null)
  const [resultSig, setResultSig] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null)
  const [fallbackReason, setFallbackReason] = useState<string | null>(null)
  const [lastRunAt, setLastRunAt] = useState<Date | null>(null)
  const customCounter = useRef(0)
  const requestId = useRef(0)
  const requestedSig = useRef<string | null>(null)

  const stopById = useMemo(() => Object.fromEntries(stops.map((s) => [s.id, s])), [stops])
  const activeStops = useMemo(() => order.map((id) => stopById[id]).filter((s): s is UiStop => !!s?.active), [order, stopById])
  const request = useMemo(() => buildRequest(depot, activeStops, peak, params), [depot, activeStops, peak, params])
  const currentSig = useMemo(() => signature(request), [request])

  // Backend health polling
  useEffect(() => {
    let alive = true
    const ping = async () => {
      const ok = await checkBackend()
      if (alive) setBackendOnline(ok)
    }
    ping()
    const t = setInterval(ping, 10000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  const solve = useCallback(async (req: OptimizeRequest) => {
    const sig = signature(req)
    requestedSig.current = sig
    if (req.stops.length < 2) {
      requestId.current++
      setLoading(false)
      setError('Enable at least 2 delivery stops to optimize.')
      return
    }
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    const { data, fallbackReason: reason } = await optimize(req)
    if (id !== requestId.current) return // a newer request superseded this one
    setResult(data)
    setResultSig(sig)
    setBackendOnline(!reason)
    setFallbackReason(reason ?? null)
    setLastRunAt(new Date())
    setLoading(false)
  }, [])

  // Shared state → any edit on any screen re-solves (debounced, last-request-wins).
  useEffect(() => {
    if (currentSig === requestedSig.current) return
    const t = setTimeout(() => solve(request), 500)
    return () => clearTimeout(t)
  }, [currentSig, request, solve])

  const runOptimize = useCallback(() => solve(request), [solve, request])

  const resetInputs = useCallback(() => {
    setDepotState(DEPOT)
    setStops(initialStops())
    setOrder(PRESET_STOPS.map((s) => s.id))
    setPeak(true)
    setParams(DEFAULT_PARAMS)
    customCounter.current = 0
  }, [])

  const loadDemo = useCallback(() => {
    resetInputs()
    return solve(buildRequest(DEPOT, initialStops(), true, DEFAULT_PARAMS))
  }, [resetInputs, solve])

  const toggleStop = useCallback((id: string) => setStops((ss) => ss.map((s) => (s.id === id ? { ...s, active: !s.active } : s))), [])
  const setAllPresets = useCallback((active: boolean) => setStops((ss) => ss.map((s) => (s.custom ? s : { ...s, active }))), [])
  const removeStop = useCallback((id: string) => {
    setStops((ss) => ss.filter((s) => s.id !== id))
    setOrder((o) => o.filter((x) => x !== id))
  }, [])

  const addStop = useCallback(
    (lat: number, lng: number, name?: string) => {
      if (stops.length >= MAX_STOPS) {
        setError(`Demo limit: ${MAX_STOPS} stops.`)
        return false
      }
      customCounter.current += 1
      const n = customCounter.current
      const s: UiStop = {
        id: `c${n}-${Date.now().toString(36)}`,
        name: name?.trim() || `Custom stop C${n} (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        lat,
        lng,
        label: `C${n}`,
        active: true,
        custom: true,
      }
      setStops((ss) => [...ss, s])
      setOrder((o) => [...o, s.id])
      return true
    },
    [stops.length],
  )

  const value: PlannerState = {
    depot,
    stops,
    stopById,
    order,
    activeStops,
    peak,
    params,
    result,
    stale: !!result && resultSig !== currentSig,
    loading,
    error,
    backendOnline,
    fallbackReason,
    lastRunAt,
    setDepot: (d) => setDepotState({ ...d, id: 'depot' }),
    setOrder,
    toggleStop,
    setAllPresets,
    addStop,
    removeStop,
    setPeak,
    setParams,
    resetAll: resetInputs,
    runOptimize,
    loadDemo,
  }

  return <PlannerContext.Provider value={value}>{children}</PlannerContext.Provider>
}
