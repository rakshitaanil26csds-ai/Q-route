import { Atom, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import type { SolverParams } from '../lib/types'

interface SliderProps {
  label: string
  hint: string
  value: number
  min: number
  max: number
  step: number
  fmt?: (v: number) => string
  onChange: (v: number) => void
}

function Slider({ label, hint, value, min, max, step, fmt, onChange }: SliderProps) {
  const id = `sl-${label.replace(/\W+/g, '-')}`
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <label htmlFor={id} className="font-medium text-slate-200">
          {label}
        </label>
        <span className="tabular-nums text-emerald-300">{fmt ? fmt(value) : value}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full" />
      <p className="text-[10.5px] leading-4 text-slate-500">{hint}</p>
    </div>
  )
}

interface Props {
  params: SolverParams
  onChange: (p: SolverParams) => void
  onReset: () => void
  icon?: ReactNode
}

export default function ParamPanel({ params, onChange, onReset, icon }: Props) {
  const set = <K extends keyof SolverParams>(k: K, v: SolverParams[K]) => onChange({ ...params, [k]: v })
  return (
    <section className="space-y-3">
      <header className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          {icon ?? <Atom size={16} className="text-violet-400" />} Quantum annealer parameters
        </h3>
        <button onClick={onReset} className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200">
          <RotateCcw size={12} /> defaults
        </button>
      </header>
      <Slider
        label="Monte-Carlo steps (sweeps)"
        hint="Annealing sweeps over all Trotter replicas. More = slower but more thorough."
        value={params.mc_steps}
        min={20}
        max={2000}
        step={20}
        onChange={(v) => set('mc_steps', v)}
      />
      <Slider
        label="Initial tunneling field Γ₀"
        hint="Transverse-field strength (× mean leg cost). High Γ₀ lets replicas tunnel out of local traffic minima early."
        value={params.gamma0}
        min={0.1}
        max={10}
        step={0.1}
        fmt={(v) => v.toFixed(1)}
        onChange={(v) => set('gamma0', v)}
      />
      <Slider
        label="Tunneling temperature T"
        hint="Thermal noise of each replica (× mean leg cost). Low T = greedy quantum descent; high T = more classical hopping."
        value={params.temperature}
        min={0.005}
        max={0.5}
        step={0.005}
        fmt={(v) => v.toFixed(3)}
        onChange={(v) => set('temperature', v)}
      />
      <Slider
        label="Traffic penalty weight"
        hint="0 = shortest distance only, 1 = real congestion, >1 = avoid jams aggressively."
        value={params.traffic_weight}
        min={0}
        max={3}
        step={0.1}
        fmt={(v) => `${v.toFixed(1)}×`}
        onChange={(v) => set('traffic_weight', v)}
      />
      <Slider
        label="Trotter slices (replicas P)"
        hint="Imaginary-time copies of the route coupled by J⊥(Γ) in the path-integral picture."
        value={params.trotter_slices}
        min={2}
        max={32}
        step={1}
        onChange={(v) => set('trotter_slices', v)}
      />
    </section>
  )
}
