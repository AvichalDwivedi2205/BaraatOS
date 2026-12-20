import type { Assignment, Guest, Hall, Wedding, WeddingEvent } from '../lib/types'
import { dateOnly, flag, integer, newId, recordById, requireThat, shift, textField, timestamp } from './rules'

export function seatId(eventId: string, hallId: string, table: number, seat: number) {
  return `${eventId}:${hallId}:${table}:${seat}`
}

export function chair(event: WeddingEvent, hall: Hall, guestId: string, table: number, seat: number, revision: number, locked = false): Assignment {
  return { guestId, eventId: event.id, hallId: hall.id, table, seat, revision, locked, seatId: seatId(event.id, hall.id, table, seat) }
}

function layouts(): Hall[] {
  const hall = (id: string, name: string, capacity: number, rupees: number, accessible: number, entrance: string): Hall =>
    ({ id, name, capacity, cost: rupees * 100, accessible, tables: capacity / 8, indoor: id !== 'lawn', available: true, entrance })
  return [
    hall('lawn', 'Garden Lawn', 144, 0, 12, 'East entrance'),
    hall('amber', 'Amber Hall', 128, 38_000, 8, 'West entrance'),
    hall('pearl', 'Pearl Hall', 96, 20_000, 8, 'East entrance'),
    hall('palace', 'Palace Hall', 160, 65_000, 16, 'West entrance'),
    hall('lotus', 'Lotus Hall', 128, 0, 8, 'East entrance'),
  ]
}

const firstNames = ['Aarav', 'Diya', 'Kavya', 'Varun', 'Neha', 'Aditi', 'Kabir', 'Rohan', 'Meera', 'Zoya', 'Vikram', 'Ajay', 'Leena', 'Tara', 'Ayan', 'Isha']
const families = ['Mehta', 'Kohli', 'Rao', 'Khan', 'Bose', 'Mathur', 'Reddy', 'Sen', 'Sethi', 'Nair', 'Bajaj', 'Shah', 'Saxena', 'Kapur', 'Chawla']

export function fillSampleFloors(halls:Hall[]){
  const floors:Record<string,string>={lawn:'Ground',lotus:'1',amber:'2',pearl:'Ground',palace:'1'}
  const defaults=layouts()
  for(const h of halls){
    if(defaults.some(x=>x.id===h.id&&x.name===h.name))h.floor??=floors[h.id]
  }
}

export function sampleWedding(): Wedding {
  const day = '2026-12-20'
  const at = (time: string) => timestamp(day + 'T' + time, 'sample time')
  const [lawn, amber, pearl, palace, lotus] = layouts()
  fillSampleFloors([lawn, amber, pearl, palace, lotus])
  const reception = { id: 'reception', name: 'Reception', start: at('19:00'), end: at('23:00'), hallId: lawn.id, seated: true }
  const ceremony = { id: 'ceremony', name: 'Marriage ceremony', start: at('17:00'), end: at('18:30'), hallId: lotus.id, seated: true }
  for (const h of [lawn, amber, pearl, palace]) {
    h.slots = [{ start: at('18:30'), end: at('23:59'), available: true }]
  }
  lotus.slots = [{ start: at('16:30'), end: at('18:45'), available: true }]

  const assignments: Assignment[] = []
  const guests = Array.from({ length: 120 }, (_, i): Guest => {
    const family = families[Math.floor(i / 8)]
    const riya = i === 92
    const id = riya ? 'riya' : `guest-${String(i + 1).padStart(3, '0')}`
    const name = riya ? 'Riya Shah' : firstNames[(i + Math.floor(i / 8) * 3) % firstNames.length] + ' ' + family
    assignments.push(chair(reception, lawn, id, 1 + Math.floor(i / 8), 1 + i % 8, 1))
    // Use a distinct table order at the ceremony and preserve the step-free row.
    assignments.push(chair(ceremony, lotus, id, i < 8 ? 1 : 16 - Math.floor(i / 8), 1 + i % 8, 1))
    const guest: Guest = { id, name, family, eventIds: [ceremony.id, reception.id], rsvp: 'attending', stepFree: i < 4, warm: i % 8 === 2 }
    if (riya) {
      guest.preference = { hallId: amber.id, table: 12, seat: 4 }
      guest.ride = {
        train: 'Jaipur Express', station: 'Jaipur Junction', arrival: at('15:20'), point: 'Gate 2',
        pickup: at('15:35'), plate: 'RJ 14 KB 0707', driver: 'Dev Singh', contact: '+91 00000 00007',
      }
      guest.stay = { hotel: 'Haveli Kesar', address: 'Civil Lines, Jaipur', room: '204', floor: '2', checkIn: at('16:05'), departure: at('16:35') }
    }
    return guest
  })
  return {
    id: newId('wedding'), couple: 'Mira & Arjun', city: 'Jaipur', date: day, endDate: day,
    venue: 'Kesar Bagh', address: 'Civil Lines, Jaipur, Rajasthan', host: 'Avichal', contact: '+91 00000 00001',
    demo: true, now: at('15:00'), budget: 300_000_000, committed: 294_000_000, limit: 5_000_000,
    revision: 1, events: [ceremony, reception], guests, halls: [lawn, amber, pearl, palace, lotus], assignments,
    history: [], decisions: [], proposals: [], receipts: {},
    reservations: [
      { eventId: ceremony.id, hallId: lotus.id, reference: 'SANDBOX-LOTUS-01', at: at('10:00') },
      { eventId: reception.id, hallId: lawn.id, reference: 'SANDBOX-LAWN-01', at: at('10:00') },
    ],
  }
}

export function checkEventDate(w: Pick<Wedding, 'date'|'endDate'>, event: WeddingEvent) {
  requireThat(event.start < event.end, 'The event must end after it starts.')
  const localDay = shift(event.start, 330).slice(0, 10)
  requireThat(localDay >= w.date && localDay <= w.endDate, 'Choose a start within the wedding dates.')
}

export function createWedding(input: Record<string, unknown>): Wedding {
  requireThat(input && typeof input === 'object', 'Add the wedding details.')
  const couple = textField(input.couple, 'the couple’s names')
  const city = textField(input.city, 'the city')
  const date = dateOnly(input.date, 'start date')
  const endDate = dateOnly(input.endDate || date, 'end date')
  requireThat(endDate >= date, 'The last day cannot be before the wedding starts.')
  const budget = integer(input.budget, 'the wedding budget in paise', 1)
  const committed = integer(input.committed ?? 0, 'the committed amount in paise', 0, budget)
  const halls = layouts()
  const hall = recordById(halls, input.hallId || 'lawn', 'floor layout')
  const start = timestamp(input.start, 'the first event')
  const event: WeddingEvent = {
    id: newId('event'), name: textField(input.eventName, 'a first event'), start,
    end: input.end ? timestamp(input.end, 'the end time') : shift(start, 120),
    seated: flag(input.seated ?? true, 'a seating plan'), hallId: hall.id,
  }
  checkEventDate({ date, endDate }, event)
  return {
    id: newId('wedding'), couple, city, date, endDate, budget, committed, limit: integer(input.limit ?? 0, 'a change limit in paise'),
    venue: textField(input.venue, 'the venue', 100, true) || city, address: textField(input.address, 'the address', 250, true) || city,
    host: textField(input.host, 'the host', 100, true) || 'Avichal', contact: textField(input.contact, 'a host contact', 100, true),
    demo: false, now: new Date().toISOString(), revision: 1, events: [event], halls,
    guests: [], assignments: [], history: [], decisions: [], proposals: [], receipts: {}, reservations: [],
  }
}
