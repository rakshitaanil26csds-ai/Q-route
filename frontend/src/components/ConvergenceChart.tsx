import { useMemo, useRef, useState } from 'react'
import type { ConvergencePoint } from '../lib/types'

interface Props {
  data: ConvergencePoint[]
  greedyCost?: number
}

const BEST = '#10b981'
const MEAN = '#8b5cf6'
const W = 560
const H = 220
const M = { top: 14, right: 92, bottom: 30, left: 46 }

function niceTicks(lo: number, hi: number, count = 4): number[] {
  const span = hi - lo || 1
  const step = 10 ** Math.floor(Math.log10(span / count))
  const err = span / count / step
  const s = step * (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1)
  const out: number[] = []
  for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(+v.toFixed(6))
  return out
}

/** Best-so-far and replica-mean cost per Monte-Carlo sweep (single y-axis: traffic-weighted minutes). */
export default function ConvergenceChart({ data, greedyCost }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<number | null>(null)

  const geom = useMemo(() => {
    if (data.length < 2) return null
    const maxIter = data[data.length - 1].iter || 1
    const values = data.flatMap((d) => [d.best, d.mean])
    if (greedyCost) values.push(greedyCost)
    let lo = Math.min(...values)
    let hi = Math.max(...values)
    const pad = (hi - lo) * 0.08 || 1
    lo = Math.max(0, lo - pad)
    hi = hi + pad
    const x = (i: number) => M.left + (i / maxIter) * (W - M.left - M.right)
    const y = (v: number) => M.top + (1 - (v - lo) / (hi - lo)) * (H - M.top - M.bottom)
    const path = (key: 'best' | 'mean') =>
      data.map((d, i) => `${i ? 'L' : 'M'}${x(d.iter).toFixed(1)},${y(d[key]).toFixed(1)}`).join('')
    return { x, y, lo, hi, maxIter, best: path('best'), mean: path('mean'), yTicks: niceTicks(lo, hi), xTicks: niceTicks(0, maxIter, 5) }
  }, [data, greedyCost])

  if (!geom) return <div className="grid h-[220px] place-items-center text-sm text-slate-500">Run the optimizer to see convergence.</div>

  const last = data[data.length - 1]
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current!.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * W
    const iter = ((px - M.left) / (W - M.left - M.right)) * geom.maxIter
    let bestI = 0
    for (let i = 1; i < data.length; i++) if (Math.abs(data[i].iter - iter) < Math.abs(data[bestI].iter - iter)) bestI = i
    setHover(bestI)
  }
  const hp = hover !== null ? data[hover] : null
  const showGreedy = greedyCost !== undefined && greedyCost <= geom.hi && greedyCost >= geom.lo

  return (
    <div className="relative">
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded" style={{ background: BEST }} /> Best tour (all replicas)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded" style={{ background: MEAN }} /> Mean of Trotter replicas
        </span>
        {showGreedy && (
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t border-dashed border-slate-400" /> Greedy baseline
          </span>
        )}
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none select-none"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`Convergence: cost fell from ${data[0].best.toFixed(1)} to ${last.best.toFixed(1)} traffic-weighted minutes over ${geom.maxIter} sweeps`}
      >
        {geom.yTicks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={geom.y(t)} y2={geom.y(t)} stroke="#1e293b" />
            <text x={M.left - 6} y={geom.y(t) + 4} textAnchor="end" className="fill-slate-500 text-[10px]">
              {t}
            </text>
          </g>
        ))}
        {geom.xTicks.map((t) => (
          <text key={t} x={geom.x(t)} y={H - 12} textAnchor="middle" className="fill-slate-500 text-[10px]">
            {t}
          </text>
        ))}
        <text x={(W - M.right + M.left) / 2} y={H - 1} textAnchor="middle" className="fill-slate-500 text-[10px]">
          Monte-Carlo sweep (transverse field Γ decays →)
        </text>
        <text x={10} y={M.top - 4} className="fill-slate-500 text-[10px]">
          cost (min)
        </text>

        {showGreedy && (
          <line x1={M.left} x2={W - M.right} y1={geom.y(greedyCost!)} y2={geom.y(greedyCost!)} stroke="#94a3b8" strokeDasharray="4 4" />
        )}
        <path d={geom.mean} fill="none" stroke={MEAN} strokeWidth={2} strokeLinejoin="round" />
        <path d={geom.best} fill="none" stroke={BEST} strokeWidth={2} strokeLinejoin="round" />

        {/* direct labels at line ends */}
        <text x={W - M.right + 6} y={geom.y(last.best) + 4} className="fill-slate-200 text-[10px] font-semibold">
          best {last.best.toFixed(1)}
        </text>
        {Math.abs(geom.y(last.mean) - geom.y(last.best)) > 12 && (
          <text x={W - M.right + 6} y={geom.y(last.mean) + 4} className="fill-slate-400 text-[10px]">
            mean {last.mean.toFixed(1)}
          </text>
        )}

        {hp && (
          <g pointerEvents="none">
            <line x1={geom.x(hp.iter)} x2={geom.x(hp.iter)} y1={M.top} y2={H - M.bottom} stroke="#64748b" />
            <circle cx={geom.x(hp.iter)} cy={geom.y(hp.mean)} r={4} fill={MEAN} stroke="#0f172a" strokeWidth={2} />
            <circle cx={geom.x(hp.iter)} cy={geom.y(hp.best)} r={4} fill={BEST} stroke="#0f172a" strokeWidth={2} />
          </g>
        )}
      </svg>
      {hp && (
        <div
          className="pointer-events-none absolute top-8 rounded-md border border-slate-700 bg-slate-900/95 px-2.5 py-1.5 text-[11px] leading-5 text-slate-200 shadow-xl"
          style={{ left: `${Math.min(70, (geom.x(hp.iter) / W) * 100)}%` }}
        >
          <div className="font-semibold text-slate-100">Sweep {hp.iter}</div>
          <div>Best: {hp.best.toFixed(2)} min</div>
          <div>Replica mean: {hp.mean.toFixed(2)} min</div>
          <div className="text-slate-400">
            Γ = {hp.gamma.toFixed(3)} · J⊥ = {hp.jperp.toFixed(3)}
          </div>
        </div>
      )}
    </div>
  )
}
