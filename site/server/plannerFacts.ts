import type { Wedding } from '../lib/types'

// The planner needs equality groups, never names or booking contacts.
export function plannerFacts(w: Wedding, eventId: string) {
  const groups = (values: (string | undefined)[]) =>
    new Map([...new Set(values.filter(Boolean))].map((value, index) => [value, String(index + 1)]))
  const families = groups(w.guests.map((g) => g.family))
  const vehicles = groups(w.guests.map((g) => g.ride?.plate?.replace(/[\s-]/g, '').toUpperCase()))
  const rules = (w.seatRules?.[eventId] || []).map(({ kind, parties, metres }) => ({
    kind,
    metres,
    parties: parties.map((p) =>
      'guestId' in p ? [p.guestId] : w.guests.filter((g) => g.family === p.family).map((g) => g.id),
    ),
  }))
  const guests = w.guests.map(
    ({ id, rsvp, eventIds, stepFree, warm, family, ride, preference, excludedSeats }) => ({
      id,
      rsvp,
      eventIds,
      stepFree,
      warm,
      family: families.get(family),
      preference,
      excludedSeats,
      ride: ride && {
        arrival: ride.arrival,
        pickup: ride.pickup,
        plate: vehicles.get(ride.plate?.replace(/[\s-]/g, '').toUpperCase()),
      },
    }),
  )
  const events = w.events.map(({ id, hallId, start, end, seated }) => ({ id, hallId, start, end, seated }))
  const halls = w.halls.map(({ id, indoor, available, capacity, cost, accessible, tables, slots }) => ({
    id,
    indoor,
    available,
    capacity,
    cost,
    accessible,
    tables,
    slots,
  }))
  const { id, revision, budget, committed, assignments } = w
  return {
    id,
    revision,
    budget,
    committed,
    events,
    halls,
    guests,
    assignments,
    seatRules: { [eventId]: rules },
  }
}
