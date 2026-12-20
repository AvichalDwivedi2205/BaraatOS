import type { Hall, Stay, Guest } from './types'
import { time } from './format'

export function checkInText(g: Guest, withLabel = true) {
  const prefix = withLabel ? 'Check-in ' : ''
  const waiting = g.travel?.some((t) => t.kind === 'cab' && t.status === 'cancelled')
  if (!waiting && g.stay?.checkIn) {
    const [h, m] = time(g.stay.checkIn).split(':')
    return prefix + (+h % 12 || 12) + ':' + m + (+h < 12 ? ' am' : ' pm')
  }
  if (!waiting && g.travel?.some((t) => t.kind === 'cab' && t.status === 'confirmed'))
    return withLabel ? 'Check-in after the celebrations' : 'After the celebrations'
  return withLabel ? 'Check-in to confirm' : 'To confirm'
}

export function floorName(floor?: string) {
  const value = floor?.trim()
  if (!value) return ''
  if (/^(ground|g|gf|0)$/i.test(value)) return 'Ground floor'
  if (/^\d+$/.test(value)) return 'Floor ' + value
  if (/^\d+(?:st|nd|rd|th)$/i.test(value)) return value + ' floor'
  return value
}
export function hallName(hall?: Hall, entrance = false) {
  return [hall?.name, floorName(hall?.floor), entrance && hall?.entrance].filter(Boolean).join(' · ')
}
export function roomName(stay?: Stay) {
  if (!stay) return ''
  return [stay.room ? 'Room ' + stay.room : 'Awaiting assignment', floorName(stay.floor)]
    .filter(Boolean)
    .join(' · ')
}
export function stayName(stay?: Stay) {
  return stay ? stay.hotel + ' · ' + roomName(stay) : ''
}
export function guestSearch(g: Guest) {
  return [g.name, g.family, stayName(g.stay), g.stay?.floor && g.stay.floor + ' floor']
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

export function localAddress(address: string, city: string) {
  const parts = address.split(',').map(x => x.trim()).filter(Boolean)
  if (city && !parts.some(x => x.toLowerCase() === city.trim().toLowerCase())) parts.push(city)
  return parts.join(', ')
}
