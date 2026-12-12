import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function Panel({ title, icon, right, children, className = '' }: { title?: ReactNode; icon?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-800 bg-slate-900/50 p-4 ${className}`}>
      {(title || right) && (
        <header className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            {icon}
            {title}
          </h2>
          {right}
        </header>
      )}
      {children}
    </section>
  )
}

export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow: string; title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-400">{eyebrow}</div>
        <h1 className="mt-0.5 text-xl font-semibold text-slate-50">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Shown on result-driven screens before the first optimization finishes. */
export function EmptyResult({ loading, error }: { loading: boolean; error: string | null }) {
  return (
    <div className="grid min-h-[50vh] place-items-center rounded-2xl border border-dashed border-slate-800 p-8 text-center">
      <div>
        <p className="text-sm text-slate-300">{loading ? 'Annealing routes… results will appear here in a moment.' : (error ?? 'No optimization result yet.')}</p>
        {!loading && (
          <Link to="/locations" className="mt-3 inline-block rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">
            Configure stops →
          </Link>
        )}
      </div>
    </div>
  )
}
