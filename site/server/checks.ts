import type { Assignment, Guest, Hall, Wedding, WeddingEvent } from '../lib/types'
import { floor, reachable } from '../lib/geometry'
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
  const locks = new Map(w.assignments.filter(a => a.eventId === event.id && a.locked).map(a => [a.guestId, a]))
  for (const id of locks.keys()) requireThat(expected.has(id), 'Release the absent guest’s seat lock before replanning.')
  const seats = new Set<string>()
  requireThat(Array.isArray(assignments) && assignments.length === expected.size, 'The plan has the wrong number of seats.')
  for (const a of assignments) {
    const guest = expected.get(a?.guestId)
    requireThat(guest && !seats.has(a.seatId), 'Each attending guest must have exactly one unique chair.')
    requireThat(a.revision === w.revision + 1, 'The proposed assignments are out of date. Replan before approving.')
    checkChair(event, hall, guest, a)
    const lock = locks.get(guest.id)
    requireThat(a.locked === !!lock && (!lock || (lock.seatId === a.seatId && lock.table === a.table &&
      lock.seat === a.seat && lock.hallId === a.hallId)),
      `Keep or explicitly release ${guest.name}’s seat lock.`)
    expected.delete(guest.id)
    seats.add(a.seatId)
  }
  if (!event.seated || !w.seatRules?.[event.id]?.length) return
  // Reconstruct membership from the original guest roster. Do not trust the
  // planner's collapsed groups, table domains, objective or success report.
  const roster = new Map(attendees(w, event).map(g => [g.id, g]))
  const centres = floor(hall).tables
  for (const rule of w.seatRules[event.id]) {
    const parties = rule.parties.map(p => assignments.filter(a =>
      'guestId' in p ? p.guestId === a.guestId : roster.get(a.guestId)?.family === p.family))
    if (rule.kind === 'together') {
      requireThat(new Set(parties.flat().map(a => a.table)).size <= 1, 'Seat everyone in the together group at the same table.')
    } else if (rule.kind === 'caregiver' && parties.every(p => p.length)) {
      requireThat(parties.length === 2 && parties.every(p => p.length === 1), 'Choose two individual guests for the caregiver pair.')
      const [a, b] = parties.flat()
      requireThat(a.table === b.table && [1, 7].includes(Math.abs(a.seat - b.seat)),
        'Keep the caregiver and guest in adjacent chairs at one table.')
    } else if (rule.kind === 'apart') {
      for (let i = 0; i < parties.length; i++) for (let j = 0; j < i; j++) {
        for (const a of parties[i]) for (const b of parties[j]) {
          const x = centres[a.table - 1], y = centres[b.table - 1]
          requireThat(a.table !== b.table && Math.hypot(x.x - y.x, x.z - y.z) + 1e-9 >= (rule.metres ?? 0),
            `Keep these parties at different tables${rule.metres ? ' at least ' + rule.metres + ' m apart' : ''}.`)
        }
      }
    }
  }
}
