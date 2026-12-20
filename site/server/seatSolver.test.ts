import assert from 'node:assert/strict'
import { test } from 'node:test'
import { floor } from '../lib/geometry'
import type { Assignment, SeatRule } from '../lib/types'
import { allocate, evaluate } from './allocator'
import { verifyAssignments } from './checks'
import { chair, sampleWedding, seatId } from './fixtures'
import { hosted } from './hosted'
import { SeatConflict } from './seatSolver'

const request = { type: 'plan', eventId: 'reception', indoor: true, limit: 5_000_000 } as const
const guest = (n: number) => ({ guestId: 'guest-' + String(n).padStart(3, '0') })
const rules: SeatRule[] = [
  { kind: 'apart', parties: [{ family: 'Mehta' }, { family: 'Kohli' }], metres: 12 },
  { kind: 'together', parties: [guest(17), guest(25), guest(33)] },
  { kind: 'caregiver', parties: [guest(1), guest(8)] },
  { kind: 'nearby', parties: [guest(41), guest(81)] },
  { kind: 'stage', parties: [guest(113)] },
]
const lookup = (seats: Assignment[], n: number) => seats.find((a) => a.guestId === guest(n).guestId)!
function setup(count = 120) {
  const w = sampleWedding(),
    event = w.events[1],
    hall = w.halls[1]
  w.guests = w.guests.slice(0, count)
  w.assignments = w.assignments.filter(
    (a) => a.eventId === event.id && w.guests.some((g) => g.id === a.guestId),
  )
  const solve = () => {
    const seats = allocate(w, event, hall)
    verifyAssignments(w, event, hall, seats)
    return seats
  }
  return { w, event, hall, solve }
}

test('rain, a cancellation and a late guest preserve every seat except the requested swap', () => {
  const { w, solve } = setup()
  const before = new Map(w.assignments.map((a) => [a.guestId, a]))
  for (const state of ['rain', 'cancel', 'late']) {
    if (state === 'cancel') w.guests[34].rsvp = 'declining'
    if (state === 'late') w.guests.push({ ...w.guests[35], id: 'late', family: undefined })
    const seats = solve()
    assert.equal(seats.length, state === 'cancel' ? 119 : 120)
    assert.equal(seats.find((a) => a.guestId === 'riya')?.seatId, 'reception:amber:12:4')
    const changed = seats.filter((a) => {
      const b = before.get(a.guestId)
      return b && (a.table !== b.table || a.seat !== b.seat)
    })
    assert.deepEqual(changed.map((a) => a.guestId).sort(), ['guest-092', 'riya'])
  }
})

test('Strands seats 120 in the rain, checks four accessible routes and honors all five rules', async () => {
  const { w, event, hall, solve } = setup()
  const baseline = solve()
  w.seatRules = { reception: rules }
  const snapshot = JSON.stringify(w)
  const result = await hosted(w, request)
  assert.equal(JSON.stringify(w), snapshot)
  assert.equal(result.hallId, hall.id)
  const seats = result.assignments
  verifyAssignments(w, event, hall, seats)
  assert.equal(new Set(seats.map((a) => a.seatId)).size, 120)
  for (let n = 1; n <= 4; n++) assert.equal(lookup(seats, n).table, 1)
  for (let n = 9; n <= 16; n++) {
    const [a, b] = [1, n].map((i) => floor(hall).tables[lookup(seats, i).table - 1])
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 12)
  }
  assert.equal(new Set([17, 25, 33].map((i) => lookup(seats, i).table)).size, 1)
  assert.equal(Math.abs(lookup(seats, 1).seat - lookup(seats, 8).seat), 7)
  assert.equal(lookup(seats, 41).table, lookup(seats, 81).table)
  assert.ok(lookup(seats, 113).table <= floor(hall).columns)
  const { rank, tradeoffs } = evaluate(w, event, hall, seats, 3800000)
  assert.ok(rank[0] < evaluate(w, event, hall, baseline, 3800000).rank[0])
  for (const term of ['apart', 'together', 'caregiver', 'Nearby', 'stage'])
    assert.ok(tradeoffs.some((t) => t.includes(term)))
  assert.doesNotMatch(JSON.stringify([result.warnings, result.evidence, tradeoffs]), /Mehta|Kohli|Riya/)
  w.guests.reverse()
  assert.deepEqual(solve(), seats)
})

test('independent verifier rejects legal chairs that violate any mandatory rule', () => {
  const { w, event, hall, solve } = setup()
  const baseline = solve()
  for (const rule of [rules[0], rules[1], { kind: 'caregiver', parties: [guest(1), guest(3)] } as const]) {
    w.seatRules = { reception: [{ ...rule, parties: [...rule.parties] }] }
    assert.throws(() => verifyAssignments(w, event, hall, baseline), /apart|same table|adjacent/)
  }
  w.seatRules = { reception: [{ kind: 'apart', parties: [guest(1), guest(9)], metres: 5.6 }] }
  verifyAssignments(w, event, hall, baseline)
  w.seatRules.reception[0].metres = 5.61
  assert.throws(() => verifyAssignments(w, event, hall, baseline), /5.61 m/)
  w.seatRules = { reception: [rules[3], rules[4]] }
  verifyAssignments(w, event, hall, baseline)
})

test('a locked caregiver at seat 1 can only use seat 8 if seat 2 is excluded', () => {
  const { w, event, hall, solve } = setup(3)
  w.assignments = [chair(event, hall, guest(1).guestId, 1, 1, 1, true)]
  w.guests[1].excludedSeats = [seatId(event.id, hall.id, 1, 2)]
  w.seatRules = { reception: [{ kind: 'caregiver', parties: [guest(1), guest(2)] }] }
  const seats = solve()
  assert.equal(lookup(seats, 1).locked, true)
  assert.equal(lookup(seats, 2).seat, 8)
  w.guests[1].excludedSeats.push(seatId(event.id, hall.id, 1, 8))
  assert.throws(solve, /adjacent chairs/)
  w.guests[1].rsvp = 'declining'
  assert.equal(solve().length, 2)
  w.guests[0].rsvp = 'declining'
  assert.throws(solve, /lock/)
})

test('a partial table does not create a new wraparound adjacency', () => {
  const { w, event, hall, solve } = setup(2)
  hall.capacity = hall.accessible = 5
  w.assignments = [
    chair(event, hall, guest(1).guestId, 1, 1, 1, true),
    chair(event, hall, guest(2).guestId, 1, 5, 1, true),
  ]
  const baseline = solve()
  w.seatRules = { reception: [{ kind: 'caregiver', parties: [guest(1), guest(2)] }] }
  assert.throws(solve, /adjacent/)
  assert.throws(() => verifyAssignments(w, event, hall, baseline), /adjacent/)
})

test('a declined family member leaves the group, and another event’s rules never apply', () => {
  const { w, solve } = setup(9)
  w.seatRules = {
    ceremony: [{ kind: 'apart', parties: [guest(1), guest(2)] }],
    reception: [{ kind: 'together', parties: [{ family: 'Mehta' }, guest(9)] }],
  }
  assert.throws(solve, /9.*together/)
  w.guests[7].rsvp = 'declining'
  assert.equal(new Set(solve().map((a) => a.table)).size, 1)
})

test('impossible distance and transitive contradictions block the hosted graph and any higher cap', async () => {
  const { w, solve } = setup()
  w.seatRules = { reception: [{ ...rules[0], metres: 100 }] }
  assert.throws(solve, /100 m/)
  const result = await hosted(w, { ...request, limit: 3_000_000 })
  assert.equal(result.hallId, null)
  assert.deepEqual(result.assignments, [])
  assert.match(result.warnings.join(' '), /100 m/)
  assert.doesNotMatch(result.evidence.join(' '), /higher limit · 1|Separate feasibility/)
  w.seatRules.reception = [
    { kind: 'together', parties: [guest(1), guest(2)] },
    { kind: 'caregiver', parties: [guest(2), guest(3)] },
    { kind: 'apart', parties: [guest(1), guest(3)] },
  ]
  assert.throws(solve, /together and apart/)
})

test('search exhaustion is explicit and never yields a partially relaxed plan', () => {
  const { w, hall, solve } = setup(9)
  hall.tables = 8
  hall.capacity = hall.accessible = 64
  w.seatRules = { reception: [{ kind: 'apart', parties: w.guests.map((g) => ({ guestId: g.id })) }] }
  assert.throws(solve, (e: unknown) => e instanceof SeatConflict && e.exhausted)
})
