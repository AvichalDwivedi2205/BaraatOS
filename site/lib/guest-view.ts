import type { GuestView, PrivateTable, Wedding } from './types'

export function updateConsent(w: Wedding, guestId: string, eventId: string, share: boolean) {
  const g = w.guests.find((x) => x.id === guestId)
  if (!g || typeof share !== 'boolean') throw new Error('Choose whether to share your name.')
  if (!g.eventIds.includes(eventId)) throw new Error('Choose an invited event.')
  if (
    share &&
    (g.rsvp !== 'attending' ||
      !w.approvedTables?.includes(eventId) ||
      !w.assignments.some(
        (a) =>
          a.eventId === eventId &&
          a.guestId === guestId &&
          a.revision === w.revision &&
          w.events.some((e) => e.id === eventId && !e.venuePending && e.hallId === a.hallId),
      ))
  )
    throw new Error('Wait for a confirmed seat before sharing your name.')
  const shared = new Set(g.sharedEvents)
  if (shared.has(eventId) === share) return false
  if (share) shared.add(eventId)
  else shared.delete(eventId)
  g.sharedEvents = [...shared]
  // Saving updates the storage version for every invitation. Consent does
  // not affect feasibility and must not invalidate a pending booking.
  return true
}

export function project(w: Wedding, id: string, invitationKey: string): GuestView | undefined {
  const g = w.guests.find((x) => x.id === id)
  if (!g) return
  const { id: guestId, name, rsvp, eventIds, stepFree, ride, stay, travel, sharedEvents } = g
  const guest = { id: guestId, name, rsvp, eventIds, stepFree, ride, stay, travel, sharedEvents }
  const { couple, city, date, endDate, venue, address, host, contact, paint, demo, now, revision } = w
  const events = w.events
    .filter((x) => eventIds.includes(x.id))
    .map((e) => (e.venuePending ? { ...e, hallId: '' } : e))
    .sort((a, b) => a.start.localeCompare(b.start))
  const assignments = w.assignments.filter(
    (x) =>
      x.guestId === id &&
      events.some((e) => e.id === x.eventId && e.hallId === x.hallId) &&
      x.revision === revision,
  )
  const changes = w.history
    .filter(
      (a) =>
        a.eventId &&
        events.some((e) => e.id === a.eventId && !e.venuePending) &&
        a.fromHallId &&
        a.toHallId &&
        a.fromHallId !== a.toHallId,
    )
    .sort((a, b) => b.revision - a.revision)
    .map((a) => ({
      eventId: a.eventId!,
      at: a.at,
      before: w.halls.find((h) => h.id === a.fromHallId)?.name || 'Previous hall',
      after: w.halls.find((h) => h.id === a.toHallId)?.name || 'New hall',
    }))
  // Anonymous hall geometry is needed for routing. Other parties' assignments,
  // contact fields, consent flags and rules never leave the server.
  const halls = w.halls.map(({ id, name, entrance, floor, capacity, tables, indoor, accessible }) => ({
    id,
    name,
    entrance,
    floor,
    capacity,
    tables,
    indoor,
    accessible,
    available: true,
    cost: 0,
  }))
  const tables: PrivateTable[] = []
  for (const a of assignments) {
    if (rsvp !== 'attending' || !w.approvedTables?.includes(a.eventId)) continue
    const hall = halls.find((h) => h.id === a.hallId)
    if (!hall) continue
    const count = Math.min(8, hall.capacity - (a.table - 1) * 8)
    if (a.seat > count || a.seat < 1) continue
    const peers = w.assignments.filter(
      (b) =>
        b.eventId === a.eventId &&
        b.hallId === a.hallId &&
        b.revision === revision &&
        b.table === a.table &&
        b.guestId !== id,
    )
    const places = Array.from({ length: count }, (_, index) => {
      const seat = index + 1
      const peer = peers.find((b) => b.seat === seat)
      const other =
        peer &&
        w.guests.find(
          (x) =>
            x.id === peer.guestId &&
            x.rsvp === 'attending' &&
            x.eventIds.includes(a.eventId) &&
            x.sharedEvents?.includes(a.eventId),
        )
      return other && /^[\p{L}\p{M} .’'-]{1,60}$/u.test(other.name) ? { seat, name: other.name } : { seat }
    })
    // Seat numbers increase clockwise. Facing the table, left is clockwise.
    tables.push({
      eventId: a.eventId,
      table: a.table,
      seat: a.seat,
      left: (a.seat % 8) + 1,
      right: ((a.seat + 6) % 8) + 1,
      places,
    })
  }
  return {
    invitationKey,
    couple,
    city,
    date,
    endDate,
    venue,
    address,
    host,
    contact,
    paint,
    demo,
    now,
    revision,
    guest,
    events,
    assignments,
    halls,
    changes,
    tables,
  }
}
