import { time } from '@/lib/format'
import { hallName, stayName } from '@/lib/locations'
import type { GuestView, WeddingEvent } from '@/lib/types'

export type GuestPage = 'memories' | 'today' | 'events' | 'venue' | 'invite' | 'rsvp' | 'delay' | 'access'
export type Go = (page: GuestPage, eventId?: string) => void
export type Detail = 'train' | 'car' | 'stay'
export type Moment = { start: string; end?: string; title: string; desc?: string } & (
  { kind: 'event'; event: WeddingEvent } | { kind: Detail }
)

export function clockText(iso: string) {
  const [h, m] = time(iso).split(':')
  return (+h % 12 || 12) + ':' + m + (+h < 12 ? ' am' : ' pm')
}

export const displayTimes = (text: string) =>
  text.replace(
    /\b([01]\d|2[0-3]):([0-5]\d)\b(?!\s*[ap]m)/gi,
    (_, h, m) => (+h % 12 || 12) + ':' + m + (+h < 12 ? ' am' : ' pm'),
  )

// A booking can still be on file while the connection is impossible. Do not
// show the old driver or give check-in directions until the host resolves it.
export function itinerary(w: GuestView) {
  const g = w.guest
  const hall = (id: string) => w.halls.find((h) => h.id === id)
  const cab = g.travel?.find((n) => n.kind === 'cab')
  const train = g.travel?.find((n) => n.kind === 'train')
  const hotel = g.travel?.find((n) => n.kind === 'hotel')
  const trainCancelled = train?.status === 'cancelled'
  const ride = g.ride
  const arrival =
    !trainCancelled && ride?.arrival
      ? new Date(Date.parse(ride.arrival) + (ride.delay || 0) * 60000).toISOString()
      : undefined
  const missed = !!(ride?.pickup && arrival && Date.parse(ride.pickup) - Date.parse(arrival) < 10 * 60000)
  const waiting = cab?.status === 'cancelled' || trainCancelled || missed
  const direct = !waiting && cab?.status === 'confirmed'
  const stay = hotel?.status === 'cancelled' ? undefined : g.stay
  const rows: Moment[] = w.events.map((event) => ({
    kind: 'event',
    start: event.start,
    end: event.end,
    title: event.name,
    desc: event.venuePending ? 'Venue pending' : hallName(hall(event.hallId)),
    event,
  }))
  if (arrival) rows.push({ kind: 'train', start: arrival, title: 'Train arrival', desc: ride?.station })
  if (!waiting && ride?.pickup)
    rows.push({
      kind: 'car',
      start: ride.pickup,
      title: 'Meet your driver',
      desc: [ride.point, ride.driver].filter(Boolean).join(' · '),
    })
  if (!waiting && stay?.checkIn)
    rows.push({
      kind: 'stay',
      start: stay.checkIn,
      title: 'Hotel check-in',
      desc: stayName(stay),
    })
  rows.sort((a, b) => a.start.localeCompare(b.start))
  const next = waiting
    ? rows.find((row) => row.kind === 'train')
    : rows.find((row) => (row.end || row.start) > w.now && row.kind !== 'train') ||
      rows.find((row) => row.start > w.now)
  const changes = w.changes.filter((change) =>
    w.events.some((e) => e.id === change.eventId && !e.venuePending && hall(e.hallId)?.name === change.after),
  )
  return {
    rows,
    next,
    hall,
    changes,
    arrival,
    ride,
    stay,
    cab,
    train,
    hotel,
    trainCancelled,
    missed,
    waiting,
    direct,
  }
}
