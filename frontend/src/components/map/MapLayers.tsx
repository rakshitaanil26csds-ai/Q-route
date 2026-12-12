import L from 'leaflet'
import { useEffect } from 'react'
import { Circle, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { COLORS } from '../../lib/constants'
import { HOTSPOTS } from '../../lib/data'
import { pinIcon } from '../../lib/mapIcons'
import type { Stop, UiStop } from '../../lib/types'

export function BaseTiles() {
  return (
    <TileLayer
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
    />
  )
}

export function HotspotLayer({ show }: { show: boolean }) {
  if (!show) return null
  return (
    <>
      {HOTSPOTS.map((h) => (
        <Circle
          key={h.name}
          center={[h.lat, h.lng]}
          radius={h.radius_km * 1000}
          pathOptions={{ color: '#f97316', weight: 1, fillColor: '#f97316', fillOpacity: 0.12 * h.intensity + 0.04 }}
        >
          <Tooltip className="stop-tip" sticky>
            🚦 {h.name} · peak congestion intensity {Math.round(h.intensity * 100)}%
          </Tooltip>
        </Circle>
      ))}
    </>
  )
}

export function DepotMarker({ depot }: { depot: Stop }) {
  return (
    <Marker position={[depot.lat, depot.lng]} icon={pinIcon('DEPOT', 'pin-depot', 34)} zIndexOffset={1000}>
      <Tooltip className="stop-tip" direction="top" offset={[0, -16]}>
        <b>{depot.name}</b>
        <br />
        Start &amp; end point · {depot.lat.toFixed(4)}, {depot.lng.toFixed(4)}
      </Tooltip>
    </Marker>
  )
}

interface StopMarkersProps {
  stops: UiStop[]
  /** Optional label override per stop id (e.g. visit sequence number). */
  labelOf?: (s: UiStop) => string
  hint?: (s: UiStop) => string
  onClick?: (id: string) => void
  hideInactive?: boolean
}

export function StopMarkers({ stops, labelOf, hint, onClick, hideInactive }: StopMarkersProps) {
  return (
    <>
      {stops
        .filter((s) => !hideInactive || s.active)
        .map((s) => (
          <Marker
            key={s.id}
            position={[s.lat, s.lng]}
            icon={pinIcon(labelOf ? labelOf(s) : s.label, s.active ? (s.custom ? 'pin-custom' : 'pin-on') : 'pin-off')}
            eventHandlers={onClick ? { click: () => onClick(s.id) } : undefined}
          >
            <Tooltip className="stop-tip" direction="top" offset={[0, -14]}>
              <b>
                {s.label}. {s.name}
              </b>
              <br />
              {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
              {hint && (
                <>
                  <br />
                  {hint(s)}
                </>
              )}
            </Tooltip>
          </Marker>
        ))}
    </>
  )
}

export function RouteLine({ positions, kind }: { positions: [number, number][]; kind: 'manual' | 'quantum' | 'preview' }) {
  if (positions.length < 2) return null
  if (kind === 'manual')
    return <Polyline positions={positions} pathOptions={{ color: COLORS.manual, weight: 4, dashArray: '10 10', opacity: 0.9, lineJoin: 'round' }} />
  if (kind === 'preview')
    return <Polyline positions={positions} pathOptions={{ color: '#a5b4fc', weight: 2, dashArray: '4 6', opacity: 0.8 }} />
  return (
    <>
      <Polyline positions={positions} pathOptions={{ color: '#022c22', weight: 9, opacity: 0.55 }} />
      <Polyline positions={positions} pathOptions={{ color: COLORS.quantum, weight: 5, opacity: 1, lineJoin: 'round' }} />
    </>
  )
}

export function ClickCatcher({ onClick }: { onClick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onClick(e.latlng.lat, e.latlng.lng) })
  return null
}

export function MapLegend({ manualKm, quantumKm, peak, osrm, showManual = true, showQuantum = true }: { manualKm?: number; quantumKm?: number; peak: boolean; osrm?: boolean; showManual?: boolean; showQuantum?: boolean }) {
  return (
    <div className="space-y-1 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-[11px] shadow-xl">
      {showManual && (
        <div className="flex items-center gap-2">
          <span className="w-6 border-t-[3px] border-dashed border-red-500" />
          Manual driver route {manualKm !== undefined && <span className="tabular-nums text-slate-400">{manualKm.toFixed(1)} km</span>}
        </div>
      )}
      {showQuantum && (
        <div className="flex items-center gap-2">
          <span className="w-6 border-t-[3px] border-emerald-500" />
          Quantum-inspired route {quantumKm !== undefined && <span className="tabular-nums text-slate-400">{quantumKm.toFixed(1)} km</span>}
        </div>
      )}
      {peak && (
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full border border-orange-500 bg-orange-500/30" /> Peak-hour congestion zone
        </div>
      )}
      {osrm !== undefined && <div className="pt-0.5 text-[10px] text-slate-500">{osrm ? 'Road geometry: OSRM · © OpenStreetMap' : 'Straight-line legs (OSRM offline)'}</div>}
    </div>
  )
}

/** Fits the view to the given points whenever `fitKey` changes (e.g. a new optimization result). */
export function FitToPoints({ points, fitKey, padRight = 40 }: { points: [number, number][]; fitKey: unknown; padRight?: number }) {
  const map = useMap()
  useEffect(() => {
    if (points.length < 2) return
    map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [40, 40], paddingBottomRight: [padRight, 40], animate: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refit only when the key changes, not on every new array
  }, [map, fitKey])
  return null
}
