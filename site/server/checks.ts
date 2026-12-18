import type { Assignment, Guest, Hall, Wedding, WeddingEvent } from '../lib/types'
import { reachable } from '../lib/geometry'
import { seatId } from './fixtures'
import { intersects, money, recordById, requireThat, shift } from './rules'

export const attendees = (w: Wedding, event: WeddingEvent) =>
  w.guests.filter(g => g.rsvp === 'attending' && g.eventIds.includes(event.id))

export function slotAvailable(hall: Hall, event: WeddingEvent) {
  if (hall.available !== true || !Number.isFinite(Date.parse(event.start)) || !Number.isFinite(Date.parse(event.end)) ||
    Date.parse(event.end) <= Date.parse(event.start)) return false
  if (hall.slots == null) return true
  return hall.slots.every(s => Number.isFinite(Date.parse(s.start)) && Date.parse(s.start) < Date.parse(s.end) &&
    (s.available === true || !intersects(s.start, s.end, event.start, event.end))) &&
    hall.slots.some(s => s.available === true && Date.parse(s.start) <= Date.parse(event.start) && Date.parse(event.end) <= Date.parse(s.end))
}

export function rideConflicts(guests: Guest[], event?: WeddingEvent) {
  const errors = new Set<string>()
  const vehicles = new Map<string, string[]>()
  for (const g of guests) {
    const ride = g.ride
    if (!ride || g.rsvp === 'declining') continue
    const { arrival, pickup, plate } = ride
    if (pickup && arrival && Date.parse(pickup) < Date.parse(arrival)) errors.add(`${g.name} arrives after the pickup.`)
    const atVenue = pickup ? shift(pickup, 30) : arrival
    if (event && g.rsvp === 'attending' && g.eventIds.includes(event.id) && atVenue && Date.parse(atVenue) > Date.parse(event.start)) {
      errors.add(`${g.name} cannot arrive by the start. Allow 30 minutes from pickup.`)
    }
    if (pickup && plate) {
      const vehicle = plate.replace(/[\s-]/g, '').toUpperCase()
      const times = vehicles.get(vehicle) || []
      if (times.some(other => Math.abs(Date.parse(pickup) - Date.parse(other)) < 1_800_000)) {
        errors.add(`${plate} has overlapping pickups. Allow 30 minutes per ride.`)
      }
      times.push(pickup)
      vehicles.set(vehicle, times)
    }
  }
  return [...errors]
}

export function amount(w: Wedding, event: WeddingEvent, hall: Hall) {
  return hall.cost - recordById(w.halls, event.hallId, 'current hall').cost
}

// Re-evaluated on reservation using only inventory, attendees and the approval terms.
// We never grant permission based on a previous verifier result or an agent's checks.
export function blockers(w: Wedding, event: WeddingEvent, hall: Hall, indoor: boolean, limit: number) {
  const guests = attendees(w, event)
  const stepFree = guests.filter(g => g.stepFree)
  const cost = amount(w, event, hall)
  const errors: string[] = []
  if (!guests.length && event.seated) errors.push('Add an attending guest before creating a seating plan.')
  if (!slotAvailable(hall, event) || w.events.some(other => other.id !== event.id &&
    other.hallId === hall.id && intersects(event.start, event.end, other.start, other.end))) {
    errors.push('Unavailable at the event time.')
  }
  if (indoor && !hall.indoor) errors.push('An indoor venue is required.')
  const capacity = Math.min(hall.capacity, hall.tables * 8)
  if (!Number.isInteger(capacity) || !Number.isInteger(hall.accessible) || typeof hall.indoor !== 'boolean' ||
    typeof event.seated !== 'boolean' || guests.some(g => typeof g.stepFree !== 'boolean')) errors.push('Missing capacity or access details.')
  if (guests.length > capacity) errors.push(`${guests.length - capacity} places short.`)
  if (stepFree.length > hall.accessible) errors.push(`${stepFree.length - hall.accessible} more step-free places needed.`)
  if (![w.budget, w.committed, hall.cost, limit, cost].every(Number.isSafeInteger)) errors.push('Missing a valid quote or spending limit.')
  if (cost > limit) errors.push(`${money(cost - limit)} over the ${money(limit)} limit.`)
  if (cost + w.committed > w.budget) errors.push(`${money(cost + w.committed - w.budget)} over the wedding budget.`)
  if (cost + w.committed < 0) errors.push('Check the current quote and committed amount.')
  const locks = w.assignments.filter(a => a.eventId === event.id && a.locked)
  const conflict = locks.find(a => a.hallId !== hall.id || !guests.some(g => g.id === a.guestId))
  if (conflict) {
    const guest = w.guests.find(g => g.id === conflict.guestId)
    errors.push(`Release ${guest?.name || 'the guest'}’s lock at Table ${conflict.table}, Seat ${conflict.seat} in Seating first.`)
  }
  return errors.concat(rideConflicts(w.guests, event))
}

export function checkChair(event: WeddingEvent, hall: Hall, guest: Guest, assignment: Assignment) {
  const { table, seat } = assignment
  requireThat(assignment.guestId === guest.id && assignment.eventId === event.id && assignment.hallId === hall.id &&
    Number.isInteger(table) && Number.isInteger(seat) && table >= 1 && table <= hall.tables && seat >= 1 && seat <= 8 &&
    ((table - 1) * 8 + seat <= hall.capacity) && assignment.seatId === seatId(event.id, hall.id, table, seat),
    'The selected chair does not belong to this event and floor.')
  requireThat(!guest.excludedSeats?.includes(assignment.seatId), `This chair was excluded for ${guest.name}.`)
  requireThat(reachable(hall, table, seat, guest.stepFree),
    `${guest.name} needs a reachable ${guest.stepFree ? 'step-free ' : ''}chair.`)
}

// This function is independent of both allocation algorithms. Also validates a
// returned CP-SAT solution, including its event, revision and exact physical IDs.
export function verifyAssignments(w: Wedding, event: WeddingEvent, hall: Hall, assignments: Assignment[]) {
  const expected = new Map((event.seated ? attendees(w, event) : []).map(g => [g.id, g]))
  const locks = new Map(w.assignments.filter(a => a.eventId === event.id && a.locked).map(a => [a.guestId, a.seatId]))
  const seats = new Set<string>()
  requireThat(Array.isArray(assignments) && assignments.length === expected.size, 'The plan has the wrong number of seats.')
  for (const a of assignments) {
    const guest = expected.get(a?.guestId)
    requireThat(guest && !seats.has(a.seatId), 'Each attending guest must have exactly one unique chair.')
    requireThat(a.revision === w.revision + 1, 'The proposed assignments are out of date. Replan before approving.')
    checkChair(event, hall, guest, a)
    requireThat(a.locked === locks.has(guest.id) && (!a.locked || locks.get(guest.id) === a.seatId),
      `Keep or explicitly release ${guest.name}’s seat lock.`)
    expected.delete(guest.id)
    seats.add(a.seatId)
  }
}
