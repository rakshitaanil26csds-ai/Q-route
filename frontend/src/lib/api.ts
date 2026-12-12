import { optimizeLocally } from './solver'
import type { OptimizeRequest, OptimizeResponse } from './types'

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 15000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function checkBackend(): Promise<boolean> {
  try {
    const r = await fetchWithTimeout(`${API_BASE}/api/health`, {}, 2500)
    if (!r.ok) return false
    const data = await r.json()
    return data?.status === 'ok'
  } catch {
    return false
  }
}

/** Calls FastAPI; on any network/server failure silently falls back to the in-browser solver. */
export async function optimize(req: OptimizeRequest): Promise<{ data: OptimizeResponse; fallbackReason?: string }> {
  try {
    const r = await fetchWithTimeout(`${API_BASE}/api/optimize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    }, 30000) // first call for a new stop set waits on OSRM (cached afterwards)
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const data = (await r.json()) as OptimizeResponse
    if (!data?.routes?.quantum) throw new Error('Malformed response')
    return { data }
  } catch (err) {
    // Yield a frame so the "optimizing" state paints before the CPU-bound local solve.
    await new Promise((res) => setTimeout(res, 16))
    return { data: optimizeLocally(req), fallbackReason: err instanceof Error ? err.message : String(err) }
  }
}
