import type { Action, ActionResult, Guest, Hall, Ride, RSVP, Stay, Wedding, WeddingEvent } from '../lib/types'
import { checkConnection } from './travel'
import { checkChair, rideConflicts, slotAvailable, verifyAssignments } from './checks'
import { chair, checkEventDate, seatId } from './fixtures'
import { advance, at, log } from './proposals'
import { dateOnly, flag, integer, intersects, newId, recordById, requireThat, textField, timestamp } from './rules'

function put<T extends { id:string }>(all:T[], item:T) {
  const index = all.findIndex(old => old.id === item.id)
  if (index === -1) all.push(item)
  else all[index] = item
}

function response(value: RSVP, fromGuest = false) {
  requireThat(['attending','declining','unsure'].includes(value) || (!fromGuest && value === 'pending'), 'Select an RSVP response.')
  return value
}

function optional(value: unknown, field: string, max = 100) {
  return textField(value, field, max, true) || undefined
}

function rideRecord(input: Ride): Ride {
  const arrival = input.arrival ? timestamp(input.arrival, 'arrival') : undefined
  const pickup = input.pickup ? timestamp(input.pickup, 'pickup') : undefined
  const point = optional(input.point, 'the pickup point')
  if (pickup) requireThat(point, 'Enter a pickup point for this ride.')
  return {
    train: optional(input.train, 'the train'), station: optional(input.station, 'the station'), arrival, point, pickup,
    driver: optional(input.driver, 'the driver'), contact: optional(input.contact, 'the driver contact'),
    plate: optional(input.plate, 'the vehicle number', 40),
    delay: input.delay == null ? undefined : integer(input.delay, 'the delay in minutes', 0, 1440),
  }
}

function stayRecord(input: Stay): Stay {
  const checkIn = input.checkIn ? timestamp(input.checkIn, 'hotel check-in') : undefined
  const departure = input.departure ? timestamp(input.departure, 'hotel departure') : undefined
  if (departure && checkIn) requireThat(checkIn < departure, 'Hotel departure must be after check-in.')
  return { hotel: textField(input.hotel, 'the hotel'), room: optional(input.room, 'the room', 32), floor: optional(input.floor, 'the hotel floor', 40), checkIn, departure,
    address: optional(input.address, 'the hotel address', 250) }
}

function flagAttendance(w: Wedding, guest: Guest) {
  const id = 'attendance-' + guest.id
  const hasSeat = w.assignments.some(a => a.guestId === guest.id)
  const missing = w.events.some(e => guest.eventIds.includes(e.id) && e.seated &&
    !w.assignments.some(a => a.guestId === guest.id && a.eventId === e.id))
  if (guest.rsvp !== 'attending' && hasSeat) {
    put(w.decisions, { id, guestId: guest.id, at: at(w), title: `Review ${guest.name}’s seats`,
      detail: 'Attendance changed. Review the seating plan before releasing assigned chairs.' })
  } else if (guest.rsvp === 'attending' && missing) {
    put(w.decisions, { id, guestId: guest.id, at: at(w), title: `Find a seat for ${guest.name}`,
      detail: 'Now attending. Review the seating plan for their invited events.' })
  } else {
    w.decisions = w.decisions.filter(d => d.id !== id)
  }
}

function saveGuest(w: Wedding, input: Guest) {
  requireThat(input && typeof input === 'object', 'Enter a guest.')
  const old = input.id ? recordById(w.guests, input.id, 'guest') : undefined
  requireThat(Array.isArray(input.eventIds) && input.eventIds.length, 'Invite this guest to at least one event.')
  const eventIds = [...new Set(input.eventIds.map(id => recordById(w.events, id, 'invited event').id))]
  const g: Guest = {
    id: old?.id || newId('guest'), name: textField(input.name, 'a guest name'), rsvp: response(input.rsvp),
    family: optional(input.family, 'the family'), eventIds,
    stepFree: flag(input.stepFree, 'whether step-free access is needed'), warm: flag(input.warm ?? false, 'a warmth preference'),
  }
  if (old?.sharedEvents && old.name === g.name) g.sharedEvents = old.sharedEvents.filter(id => eventIds.includes(id))
  if (input.ride) g.ride = rideRecord(input.ride)
  if (input.stay) g.stay = stayRecord(input.stay)
  // Confirmation references are server-owned and only follow an unchanged booking.
  if (old?.travel) {
    const same = (kind:string) => {
      if (kind==='hotel') return old.stay?.hotel===g.stay?.hotel && old.stay?.room===g.stay?.room &&
        old.stay?.checkIn===g.stay?.checkIn && old.stay?.departure===g.stay?.departure
      const fields = kind==='cab' ? ['plate','pickup','point','driver'] as const : ['train','station','arrival'] as const
      return fields.every(key=>old.ride?.[key]===g.ride?.[key])
    }
    g.travel=old.travel.filter(n=>n.status==='confirmed'?same(n.kind):
      n.kind==='hotel'?!g.stay:n.kind==='train'?!g.ride?.train:!g.ride?.pickup)
    w.decisions=w.decisions.filter(d=>!old.travel!.some(n=>d.id==='travel-'+n.kind+'-'+g.id&&!g.travel!.includes(n)))
  }
  if (input.preference) {
    const hall = recordById(w.halls, input.preference.hallId, 'preferred hall')
    const table = integer(input.preference.table, 'a preferred table', 1, hall.tables)
    const seat = integer(input.preference.seat, 'a preferred seat', 1, 8)
    requireThat((table - 1) * 8 + seat <= hall.capacity, 'Choose a chair on the selected floor.')
    g.preference = { hallId: hall.id, table, seat }
  }
  if (input.excludedSeats) {
    requireThat(Array.isArray(input.excludedSeats), 'Check the list of excluded seats.')
    g.excludedSeats = [...new Set(input.excludedSeats.map(id => {
      const [eventId, hallId, table, seat] = textField(id, 'an excluded seat', 256).split(':')
      const hall = recordById(w.halls, hallId, 'hall')
      const event = recordById(w.events, eventId, 'event')
      const t = integer(Number(table), 'an excluded table', 1, hall.tables)
      const s = integer(Number(seat), 'an excluded seat', 1, 8)
      requireThat(id === seatId(event.id, hall.id, t, s) && (t - 1) * 8 + s <= hall.capacity, 'Choose an existing chair to exclude.')
      return id
    }))]
  }
  const errors = rideConflicts([...w.guests.filter(other => other.id !== g.id), g])
  requireThat(!errors.length, errors.join(' '))
  for (const a of w.assignments.filter(a => a.guestId === g.id)) {
    if (!eventIds.includes(a.eventId)) requireThat(!a.locked, 'Release the seat lock before removing an invitation.')
    else checkChair(recordById(w.events, a.eventId, 'event'), recordById(w.halls, a.hallId, 'hall'), g, a)
  }
  if (old && old.family !== g.family) {
    const referenced = Object.values(w.seatRules || {}).some(list => list.some(rule =>
      rule.parties.some(p => 'family' in p && (p.family === old.family || p.family === g.family))))
    requireThat(!referenced, 'Review the seating rules for this family before changing membership.')
  }
  if (g.id === 'riya' && (old?.ride?.arrival !== g.ride?.arrival || old?.ride?.pickup !== g.ride?.pickup ||
      old?.ride?.train !== g.ride?.train || old?.ride?.plate !== g.ride?.plate)) delete w.arrivalAlert
  put(w.guests, g)
  w.assignments = w.assignments.filter(a => a.guestId !== g.id || eventIds.includes(a.eventId))
  flagAttendance(w, g)
  advance(w)
  log(w, old ? 'Guest updated' : 'Guest added', g.name)
  return { message: `${g.name} saved.` }
}

function saveHall(w: Wedding, input: Hall) {
  requireThat(input && typeof input === 'object', 'Add a hall.')
  const old = input.id ? recordById(w.halls, input.id, 'hall') : undefined
  const tables = integer(input.tables, 'the number of tables', 1, 20)
  const capacity = integer(input.capacity, 'usable places', 1, tables * 8)
  const hall: Hall = {
    id: old?.id || newId('hall'), name: textField(input.name, 'the hall name'), entrance: textField(input.entrance, 'an entrance'), floor: optional(input.floor, 'the hall floor', 40),
    tables, capacity, cost: integer(input.cost, 'the quoted cost in paise'), accessible: integer(input.accessible, 'step-free places', 0, capacity),
    indoor: flag(input.indoor, 'whether the hall is indoors'), available: flag(input.available, 'the hall availability'),
  }
  if (input.slots != null) {
    requireThat(Array.isArray(input.slots), 'Check the hall time slots.')
    hall.slots = input.slots.map(s => {
      const start = timestamp(s?.start, 'the start of the slot')
      const end = timestamp(s?.end, 'the end of the slot')
      requireThat(start < end, 'Each hall slot must end after it begins.')
      return { start, end, available: flag(s.available, 'a slot status') }
    })
  }
  for (const a of w.assignments.filter(a => a.hallId === hall.id)) {
    checkChair(recordById(w.events, a.eventId, 'event'), hall, recordById(w.guests, a.guestId, 'guest'), a)
  }
  for (const e of w.events.filter(e => e.hallId === hall.id && w.seatRules?.[e.id]?.length)) {
    verifyAssignments(w,e,hall,w.assignments.filter(a => a.eventId === e.id).map(a => ({...a,revision:w.revision+1})))
  }
  put(w.halls, hall)
  advance(w)
  log(w, old ? 'Hall updated' : 'Hall added', hall.name)
  return { message: `${hall.name} saved.` }
}

function saveEvent(w: Wedding, input: WeddingEvent) {
  requireThat(input && typeof input === 'object', 'Enter the event.')
  const old = input.id ? recordById(w.events, input.id, 'event') : undefined
  const hall = recordById(w.halls, input.hallId, 'hall')
  requireThat(!old?.venuePending, 'Approve a new hall before editing this event.')
  requireThat(!old || old.hallId === hall.id, 'Request a hall change and approve the proposal to move this event.')
  const event: WeddingEvent = {
    id: old?.id || newId('event'), name: textField(input.name, 'an event name'), hallId: hall.id,
    start: timestamp(input.start, 'the start time'), end: timestamp(input.end, 'the end time'),
    seated: flag(input.seated, 'a seating plan'),
  }
  checkEventDate(w, event)
  requireThat(slotAvailable(hall, event), `Check the available time slots for ${hall.name}.`)
  requireThat(!w.events.some(e => e.id !== event.id && e.hallId === hall.id && intersects(e.start, e.end, event.start, event.end)),
    'Another event has this hall at that time.')
  const errors = rideConflicts(w.guests, event)
  requireThat(!errors.length, errors.join(' '))
  if (!event.seated) {
    requireThat(!w.seatRules?.[event.id]?.length, 'Review seating rules before switching to open seating.')
    w.approvedTables = w.approvedTables?.filter(id => id !== event.id)
    requireThat(!w.assignments.some(a => a.eventId === event.id && a.locked), 'Release physical seat locks before switching to open seating.')
    w.assignments = w.assignments.filter(a => a.eventId !== event.id)
  }
  put(w.events, event)
  w.events.sort((a, b) => a.start.localeCompare(b.start))
  advance(w)
  log(w, old ? 'Event updated' : 'Event added', event.name, { eventId: event.id })
  return { message: `${event.name} saved.` }
}

function saveSeat(w: Wedding, action: Extract<Action, { type: 'seat' }>) {
  const event = recordById(w.events, action.eventId, 'event')
  const hall = recordById(w.halls, event.hallId, 'hall')
  const g = recordById(w.guests, action.guestId, 'guest')
  const table = integer(action.table, 'a table', 1, hall.tables)
  const seat = integer(action.seat, 'a chair', 1, 8)
  const locked = flag(action.locked, 'a seat lock state')
  const assignments = w.assignments.filter(a => a.eventId === event.id)
  const old = assignments.find(a => a.guestId === g.id)
  const unlocking = old?.locked && !locked && old.table === table && old.seat === seat
  requireThat(event.seated && g.eventIds.includes(event.id) && (g.rsvp === 'attending' || unlocking),
    'Choose a confirmed guest at a seated event.')
  requireThat(!old?.locked || (old.table === table && old.seat === seat), 'Release this lock before choosing another chair.')
  requireThat(unlocking || slotAvailable(hall, event), 'The hall is unavailable at this time. Review the venue before assigning a chair.')
  const selected = chair(event, hall, g.id, table, seat, w.revision + 1, locked)
  checkChair(event, hall, g, selected)
  const occupant = assignments.find(a => a.guestId !== g.id && a.seatId === selected.seatId)
  const affected = [selected]
  let detail = `${g.name} · Table ${table} · Seat ${seat}`
  if (occupant) {
    const other = recordById(w.guests, occupant.guestId, 'guest')
    requireThat(!occupant.locked, `${other.name} has this seat locked. Release it first.`)
    requireThat(old, `${other.name} is seated here. Choose an empty chair.`)
    requireThat(action.swapGuestId === other.id, `Confirm a swap with ${other.name} before saving.`)
    const swapped = chair(event, hall, other.id, old.table, old.seat, w.revision + 1)
    checkChair(event, hall, other, swapped)
    affected.push(swapped)
    detail += ` · ${other.name} moves to Table ${old.table}, Seat ${old.seat}`
  } else {
    requireThat(!action.swapGuestId, 'The occupant changed. Review this seat again.')
  }
  const updated = w.assignments.filter(a => a.eventId !== event.id || !affected.some(b => b.guestId === a.guestId)).concat(affected)
  if (w.seatRules?.[event.id]?.length && !unlocking) {
    const seats = updated.filter(a => a.eventId === event.id)
    verifyAssignments({...w,assignments:updated},event,hall,seats.map(a => ({...a,revision:w.revision+1})))
  }
  if (!old || old.seatId !== selected.seatId) w.approvedTables = w.approvedTables?.filter(id => id !== event.id)
  w.assignments = updated
  flagAttendance(w, g)
  advance(w)
  log(w, locked ? 'Seat locked' : unlocking ? 'Seat unlocked' : 'Seat updated', detail, { eventId: event.id })
  return { message: detail }
}

function settings(w: Wedding, patch: Extract<Action, { type: 'settings' }>['patch']) {
  requireThat(patch && typeof patch === 'object', 'Check the wedding details.')
  const update: typeof patch = {}
  for (const key of ['couple', 'city', 'host', 'contact', 'address', 'venue'] as const) {
    if (Object.hasOwn(patch, key)) update[key] = textField(patch[key], key, key === 'address' ? 250 : 100, key === 'contact')
  }
  if (patch.date !== undefined) update.date = dateOnly(patch.date, 'start date')
  if (patch.endDate !== undefined) update.endDate = dateOnly(patch.endDate, 'end date')
  if (patch.limit !== undefined) update.limit = integer(patch.limit, 'the spending limit in paise')
  if (patch.budget !== undefined) update.budget = integer(patch.budget, 'the budget in paise', 1)
  if (patch.committed !== undefined) update.committed = integer(patch.committed, 'the committed amount in paise')
  const future = { ...w, ...update }
  requireThat(future.date <= future.endDate, 'End date cannot be before the start date.')
  requireThat(future.budget >= future.committed, 'Your budget must cover the amount already committed.')
  for (const event of w.events) checkEventDate(future, event)
  Object.assign(w, update)
  advance(w)
  log(w, 'Wedding settings saved', w.couple)
  return { message: 'Wedding details saved.' }
}

export function editRecord(w: Wedding, action: Action): ActionResult {
  switch (action.type) {
    case 'guest': return saveGuest(w, action.guest)
    case 'hall': return saveHall(w, action.hall)
    case 'event': return saveEvent(w, action.event)
    case 'seat': return saveSeat(w, action)
    case 'settings': return settings(w, action.patch)
    case 'clock': {
      requireThat(w.demo, 'The clock follows local time for this wedding.')
      w.now = timestamp(action.now, 'the wedding time')
      advance(w)
      return { message: 'Wedding time updated.' }
    }
    case 'rsvp': {
      const guest = recordById(w.guests, action.guestId, 'guest')
      const rsvp = response(action.rsvp, true)
      if (guest.rsvp !== rsvp) {
        guest.rsvp = rsvp
        flagAttendance(w, guest)
        advance(w)
        log(w, 'RSVP received', `${guest.name} · ${rsvp}`)
      }
      return { message: 'Thank you. Your response has been saved.' }
    }
    case 'delay': {
      const guest = recordById(w.guests, action.guestId, 'guest')
      const minutes = integer(action.minutes, 'the delay in minutes', 1, 1440)
      if(guest.ride?.delay===minutes && !(guest.id==='riya' && w.arrivalAlert?.minutes))return { message: 'This delay has already been reported.' }
      const cab=w.travelPlans?.find(p=>p.guestId===guest.id&&p.kind==='cab'&&['pending','failed','blocked'].includes(p.status))
      // A newer first-party report supersedes an earlier simulated delay.
      if (guest.id === 'riya' && w.arrivalAlert) delete w.arrivalAlert.minutes
      guest.ride = { ...guest.ride, delay: minutes }
      const title = `${guest.name} is delayed`
      const detail = `${minutes} minutes reported. Review the pickup. No ride has been changed.`
      const cancellation=w.decisions.find(d=>d.id==='travel-cab-'+guest.id)
      if(cancellation){
        cancellation.detail='Pickup cancelled. Train delayed by '+minutes+' minutes. Review the new pickup.'
        cancellation.at=at(w)
      }else put(w.decisions, { id: 'delay-' + guest.id, title, detail, at: at(w), guestId: guest.id })
      advance(w)
      log(w, title, detail)
      checkConnection(w,guest,cab?.limit)
      return { message: 'Your host can see the delay. Your ride is unchanged.' }
    }
    case 'dismiss': {
      const decision = recordById(w.decisions, action.decisionId, 'decision')
      w.decisions = w.decisions.filter(d => d.id !== decision.id)
      log(w, 'Decision resolved', decision.title)
      return { message: 'Marked as reviewed.' }
    }
    case 'invite':
    case 'revoke': {
      const guest = recordById(w.guests, action.guestId, 'guest')
      log(w, action.type === 'invite' ? 'Private invitation created' : 'Private invitation revoked', guest.name)
      return {}
    }
    default: throw new Error('Choose a supported action.')
  }
}
