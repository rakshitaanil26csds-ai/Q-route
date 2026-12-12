import { ChevronDown, ChevronUp, GripVertical, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { UiStop } from '../lib/types'

interface Props {
  order: string[]
  stops: Record<string, UiStop>
  onReorder: (order: string[]) => void
  onToggle: (id: string) => void
  onRemove: (id: string) => void
}

/** The driver's manual sequence: drag (or use arrows) to reorder, checkbox to toggle a stop. */
export default function StopList({ order, stops, onReorder, onToggle, onRemove }: Props) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return
    const next = order.slice()
    const [x] = next.splice(from, 1)
    next.splice(to, 0, x)
    onReorder(next)
  }

  let seq = 0
  return (
    <ol className="space-y-1">
      {order.map((id, idx) => {
        const s = stops[id]
        if (!s) return null
        if (s.active) seq++
        return (
          <li
            key={id}
            draggable
            onDragStart={(e) => {
              setDragId(id)
              e.dataTransfer.effectAllowed = 'move'
            }}
            onDragOver={(e) => {
              e.preventDefault()
              setOverId(id)
            }}
            onDragLeave={() => setOverId((o) => (o === id ? null : o))}
            onDrop={(e) => {
              e.preventDefault()
              if (dragId) move(order.indexOf(dragId), idx)
              setDragId(null)
              setOverId(null)
            }}
            onDragEnd={() => {
              setDragId(null)
              setOverId(null)
            }}
            className={`group flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs transition ${
              overId === id && dragId !== id ? 'border-emerald-500 bg-emerald-500/10' : 'border-slate-800 bg-slate-900/60'
            } ${dragId === id ? 'opacity-40' : ''} ${s.active ? '' : 'opacity-50'}`}
          >
            <GripVertical size={14} className="shrink-0 cursor-grab text-slate-600" />
            <span className="w-5 text-right tabular-nums text-slate-500">{s.active ? seq : '–'}</span>
            <span
              className={`grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold text-white ${
                s.custom ? 'bg-cyan-600' : 'bg-indigo-600'
              }`}
            >
              {s.label}
            </span>
            <span className={`flex-1 truncate ${s.active ? 'text-slate-200' : 'text-slate-500 line-through'}`} title={s.name}>
              {s.name}
            </span>
            <span className="flex opacity-0 transition group-hover:opacity-100">
              <button aria-label="Move up" onClick={() => move(idx, idx - 1)} className="p-0.5 text-slate-500 hover:text-slate-200">
                <ChevronUp size={14} />
              </button>
              <button aria-label="Move down" onClick={() => move(idx, idx + 1)} className="p-0.5 text-slate-500 hover:text-slate-200">
                <ChevronDown size={14} />
              </button>
              {s.custom && (
                <button aria-label="Remove stop" onClick={() => onRemove(id)} className="p-0.5 text-slate-500 hover:text-red-400">
                  <Trash2 size={13} />
                </button>
              )}
            </span>
            <input
              type="checkbox"
              checked={s.active}
              onChange={() => onToggle(id)}
              aria-label={`Include ${s.name}`}
              className="h-3.5 w-3.5 accent-emerald-500"
            />
          </li>
        )
      })}
    </ol>
  )
}
