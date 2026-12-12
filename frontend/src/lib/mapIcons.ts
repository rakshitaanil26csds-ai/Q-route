import L from 'leaflet'

const iconCache = new Map<string, L.DivIcon>()

export function pinIcon(label: string, cls: string, size = 28): L.DivIcon {
  const k = `${label}|${cls}|${size}`
  let icon = iconCache.get(k)
  if (!icon) {
    icon = L.divIcon({ className: '', html: `<div class="pin ${cls}">${label}</div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] })
    iconCache.set(k, icon)
  }
  return icon
}

const vanIcon = (cls: string, glyph: string) =>
  L.divIcon({
    className: '',
    html: `<div class="van ${cls}"><span style="color:white;font-size:14px">${glyph}</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })

export const MANUAL_VAN = vanIcon('van-manual', 'M')
export const OPT_VAN = vanIcon('van-opt', 'Q')
