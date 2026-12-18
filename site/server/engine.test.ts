import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reachable } from '../lib/geometry'
import type { Action, PlannerResult, Wedding } from '../lib/types'
import { apply, createWedding, parseCommand, sampleWedding } from './engine'

const plan = { type: 'plan', eventId: 'reception', indoor: true, limit: 5_000_000 } as const
const publish = (proposalId: string, key = 'approve:' + proposalId + ':abc') =>
  ({ type: 'approve', proposalId, key } as const)
const reception = (w: Wedding) => w.assignments.filter(a => a.eventId === 'reception')
const riya = (w: Wedding) => w.guests.find(g => g.id === 'riya')!
const amber = (w: Wedding) => w.halls.find(h => h.id === 'amber')!
const publicPlan = (w: Wedding) => JSON.stringify([w.events, w.guests, w.assignments, w.revision, w.committed, w.reservations])
const first = { couple: 'Tara and Kabir', city: 'Delhi', date: '2026-12-22', start: '2026-12-22T18:00',
  budget: 100_000_000, eventName: 'Sangeet', hallId: 'pearl' }
function unchanged(w: Wedding, action: Action, error: RegExp) {
  const before = JSON.stringify(w)
  assert.throws(() => apply(w, action), error)
  assert.equal(JSON.stringify(w), before)
}

test('seed has separate event routes and the correct 15:00 IST arrival sequence', () => {
  const w = sampleWedding()
  assert.equal(w.now, '2026-12-20T09:30:00.000Z')
  assert.equal(w.guests.length, 120)
  assert.equal(w.guests.filter(g => g.stepFree).length, 4)
  const r = riya(w)
  assert.deepEqual(r.eventIds, ['ceremony','reception'])
  assert.equal(r.ride?.point, 'Gate 2')
  assert.equal(r.ride?.plate, 'RJ 14 KB 0707')
  assert.equal(r.ride?.pickup, '2026-12-20T10:05:00.000Z')
  assert.equal(r.ride?.arrival, '2026-12-20T09:50:00.000Z')
  assert.equal(w.assignments.some(a => a.locked), false)
  assert.equal(new Set(w.assignments.map(a => a.seatId)).size, 240)
  assert.deepEqual(w.assignments.filter(a => a.guestId === r.id).map(a => a.hallId).sort(), ['lawn', 'lotus'])
})

test('read-only questions and missing or ambiguous inputs never create a draft', () => {
  const w = sampleWedding(), before = JSON.stringify(w)
  for (const text of ['What changed?', 'Where is Riya seated?', 'Move it indoors for ₹30,000',
    'Move the reception indoors', 'Do not move reception indoors for ₹50,000', 'Move ceremony and reception inside for ₹10,000',
    'Move the reception inside for ₹40,000 or ₹50,000']) {
    assert.ok(apply(w, { type: 'command', text }).message)
  }
  assert.equal(JSON.stringify(w), before)
  assert.match(apply(w, { type: 'command', text: 'Where is Riya seated?' }).message!, /Garden Lawn/)
  const parsed = parseCommand(w, 'Move the reception indoors for up to ₹50,000')
  assert.ok('type' in parsed)
  assert.equal(parsed.limit, plan.limit)
  assert.equal(parsed.eventId, plan.eventId)
  assert.equal(parsed.indoor, plan.indoor)
})

test('draft and rejection preserve every published detail', () => {
  const w = sampleWedding(), before = publicPlan(w)
  const { proposalId } = apply(w, plan)
  assert.equal(publicPlan(w), before)
  apply(w, { type: 'reject', proposalId: proposalId! })
  assert.equal(publicPlan(w), before)
  unchanged(w, publish(proposalId!), /verified proposal/)
})

test('one approval books Amber, protects Lotus and gives four accessible routes', () => {
  const w = sampleWedding()
  const unaffected = () => JSON.stringify([w.events[0], riya(w).ride, w.reservations.find(r => r.eventId === 'ceremony'),
    w.assignments.filter(a => a.eventId === 'ceremony').map(a => [a.guestId, a.seatId])])
  const before = unaffected()
  const { proposalId } = apply(w, plan)
  const p = w.proposals[0]
  assert.equal(p.affected, 120)
  assert.equal(p.hallId, 'amber')
  assert.equal(p.mode, 'Demo planner')
  assert.equal(p.cost, 3_800_000)
  assert.match(p.options.find(o => o.hallId === 'pearl')!.reasons.join(' '), /24 places short/)
  assert.match(p.options.find(o => o.hallId === 'palace')!.reasons.join(' '), /₹15,000.*₹5,000/)
  const action = publish(proposalId!)
  apply(w, action)
  assert.equal(w.revision, 2)
  assert.equal(w.budget - w.committed, 2_200_000)
  assert.equal(w.reservations.filter(r => r.hallId === 'amber').length, 1)
  assert.equal(w.reservations.some(r => r.hallId === 'lawn'), false)
  assert.match(w.history[0].reference!, /^SANDBOX-/)
  assert.equal(unaffected(), before)
  const assignments = reception(w)
  assert.equal(new Set(assignments.map(a => a.seatId)).size, 120)
  assert.equal(new Set(assignments.map(a => a.guestId)).size, 120)
  assert.ok(w.assignments.every(a => a.revision === w.revision))
  assert.equal(assignments.find(a => a.guestId === 'riya')!.seatId, 'reception:amber:12:4')
  for (const g of w.guests.filter(g => g.stepFree)) {
    const place = assignments.find(a => a.guestId === g.id)!
    assert.ok(reachable(amber(w), place.table, place.seat, true))
  }
  const saved: Wedding = JSON.parse(JSON.stringify(w))
  apply(saved, action)
  assert.equal(JSON.stringify(saved), JSON.stringify(w))
  unchanged(saved, publish('other', action.key), /different proposal/)
  unchanged(saved, publish(proposalId!, 'different'), /plan changed/)
})

test('checked cap adjustment never auto-raises the limit, even on retry', () => {
  const w = sampleWedding()
  const { proposalId } = apply(w, { ...plan, limit: 3_000_000 })
  assert.equal(w.proposals[0].status, 'blocked')
  assert.equal(w.proposals[0].suggestedLimit, 3_800_000)
  unchanged(w, publish(proposalId!), /verified proposal/)
  apply(w, { ...plan, limit: w.proposals[0].suggestedLimit! })
  assert.equal(w.proposals[0].hallId, 'amber')
  assert.equal(w.committed, 294_000_000)
  // A budget-only relaxation would still fail if no accessible solution exists.
  amber(w).accessible = 3
  apply(w, { ...plan, limit: 3_000_000 })
  assert.equal(w.proposals[0].suggestedLimit, undefined)
})

test('locks and swaps need explicit consent, then constraints are rechecked', () => {
  const w = sampleWedding()
  const action = { type: 'seat', eventId: 'reception', guestId: 'riya', table: 12, seat: 5, locked: true } as const
  const neighbor = reception(w).find(a => a.table === 12 && a.seat === 6)!
  unchanged(w, { ...action, seat: 6 }, /Confirm a swap/)
  apply(w, { ...action, seat: 6, swapGuestId: neighbor.guestId })
  assert.equal(reception(w).find(a => a.guestId === neighbor.guestId)?.seat, 5)
  unchanged(w, action, /Release this lock/)
  apply(w, plan)
  assert.equal(w.proposals[0].status, 'blocked')
  assert.equal(w.proposals[0].suggestedLimit, undefined)
  assert.match(w.proposals[0].warnings.join(' '), /Riya.*lock/)
  apply(w, { ...action, seat: 6, locked: false })
  assert.equal(w.proposals[0].status, 'stale')
  apply(w, plan)
  assert.equal(w.proposals[0].hallId, 'amber')
  const accessibleGuest = w.guests.find(g => g.stepFree)!
  unchanged(w, { ...action, table: 1, seat: 1, swapGuestId: accessibleGuest.id }, /step-free/)
})

test('in-flight inventory withdrawal or quote change preserves the published plan', () => {
  for (const edit of ['availability','quote','overlap','price','timing','stepFree','duplicate','exclusion','vehicle'] as const) {
    const w = sampleWedding()
    const { proposalId } = apply(w, plan)
    const hall = amber(w)
    switch (edit) {
      case 'availability': hall.available = false; break
      case 'quote': hall.cost++; break
      case 'overlap': hall.slots!.push({ ...hall.slots![0], available: false }); break
      case 'price': w.proposals[0].cost = 1; break
      case 'timing': riya(w).ride!.pickup = w.events[1].start; break
      case 'stepFree': hall.accessible = 0; break
      case 'duplicate': w.proposals[0].assignments[1] = w.proposals[0].assignments[0]; break
      case 'exclusion': riya(w).excludedSeats = ['reception:amber:12:4']; break
      case 'vehicle': w.guests[0].ride = { ...riya(w).ride, plate:'rj14-kb0707' }; break
    }
    unchanged(w, publish(proposalId!), /./)
    assert.equal(w.proposals[0].status, 'pending')
  }
})

test('edits invalidate drafts and duplicate revisions cannot be approved', () => {
  const w = sampleWedding()
  const { proposalId } = apply(w, plan)
  apply(w, { type: 'hall', hall: { ...amber(w), available: false } })
  assert.equal(w.proposals[0].status, 'stale')
  unchanged(w, publish(proposalId!), /plan changed/)
  apply(w, plan)
  assert.equal(w.proposals[0].status, 'blocked')
})

test('external results are untrusted, timeouts stay distinct from infeasibility', () => {
  const w = sampleWedding()
  const source = sampleWedding()
  apply(source, plan)
  const input: PlannerResult = { hallId: 'amber', assignments: source.proposals[0].assignments, evidence: ['Test fixture'], warnings: [], mode: 'test' }
  const before = JSON.stringify(w)
  assert.throws(() => apply(w, plan, { ...input, assignments: input.assignments.slice(1) }), /number of seats/)
  assert.throws(() => apply(w, plan, { ...input, evidence: [] }), /incomplete/)
  assert.throws(() => apply(w, plan, { ...input, hallId: 'palace' }), /verification/)
  assert.equal(JSON.stringify(w), before)
  const timeout = { ...input, hallId: null, status:'timeout', assignments: [] }
  apply(w, plan, timeout)
  assert.equal(w.proposals[0].status, 'failed')
  assert.match(w.proposals[0].warnings.join(' '), /timed out/)
  apply(w, plan, input)
  assert.equal(w.proposals[0].mode, 'test')
  assert.equal(w.proposals[0].status, 'pending')
})

test('preference is editable, independent of display name, and never defeats exclusions', () => {
  const w = sampleWedding()
  w.guests.reverse()
  const g = riya(w)
  g.name = 'Rekha'
  g.preference!.seat = 7
  apply(w, plan)
  assert.equal(w.proposals[0].assignments.find(a => a.guestId === 'riya')?.seat, 7)
  g.excludedSeats = ['reception:amber:12:7']
  apply(w, plan)
  assert.notEqual(w.proposals[0].assignments.find(a => a.guestId === 'riya')?.seat, 7)
})

test('declines and delay reports require human follow-up, never automatically book', () => {
  const w = sampleWedding()
  const reservations = JSON.stringify(w.reservations)
  apply(w, { type:'delay', guestId:'riya', minutes:35 })
  assert.equal(w.decisions.length, 1)
  assert.equal(riya(w).ride?.plate, 'RJ 14 KB 0707')
  apply(w, { type:'rsvp', guestId:'riya', rsvp:'declining' })
  assert.equal(w.decisions.length, 2)
  assert.equal(JSON.stringify(w.reservations), reservations)
  apply(w, plan)
  assert.equal(w.proposals[0].affected, 119)
  assert.equal(w.proposals[0].assignments.some(a => a.guestId === 'riya'), false)
})

test('empty wedding accepts its own guest, ride, first seating plan and explicit approval', () => {
  const w = createWedding(first)
  const eventId = w.events[0].id
  assert.equal(w.events[0].start, '2026-12-22T12:30:00.000Z')
  assert.equal(w.guests.length + w.assignments.length + w.reservations.length, 0)
  const request = { ...plan, eventId, hallId: 'pearl', limit: 0 }
  apply(w, request)
  assert.equal(w.proposals[0].status, 'blocked')
  const g = { id:'', name:'Naina', eventIds:[eventId], rsvp:'attending', stepFree:true } as const
  const ride = { pickup:'2026-12-22T17:00', plate:'DEMO-02', point:'Platform 1' }
  apply(w, { type:'guest', guest:{ ...g, eventIds:[eventId], ride } })
  unchanged(w, { type:'guest', guest:{ ...g, eventIds:[eventId], ride, name:'Another' } }, /overlap/)
  const { proposalId } = apply(w, request)
  assert.equal(w.assignments.length, 0)
  apply(w, publish(proposalId!))
  assert.equal(w.assignments[0].guestId, w.guests[0].id)
  assert.equal(w.reservations.length, 1)
  assert.equal(w.decisions.length, 0)
})

test('field validation prevents missing facts, direct venue changes and invalid financial writes', () => {
  const w = sampleWedding()
  assert.throws(() => createWedding({ ...first, date:'2026-02-30' }), /valid/)
  unchanged(w, { ...plan, limit: -1 }, /limit/)
  unchanged(w, { type:'settings', patch:{ budget:1 } }, /committed/)
  unchanged(w, { type:'hall', hall:{ ...amber(w), capacity:129 } }, /usable/)
  unchanged(w, { type:'hall', hall:{ ...amber(w), cost:0.008 } }, /quoted/)
  unchanged(w, { type:'event', event: { ...w.events[1], hallId:'amber' } }, /approve/)
  unchanged(w, { type:'rsvp', guestId:'unknown', rsvp:'attending' }, /guest/)
})

test('open seating is a distinct event state, without missing-chair warnings', () => {
  const w = createWedding({ ...first, seated:false })
  const eventId = w.events[0].id
  apply(w, { type:'guest', guest:{ id:'', name:'Rhea', eventIds:[eventId], stepFree:false, rsvp:'attending' } })
  const { proposalId } = apply(w, { ...plan, eventId, hallId:'pearl' })
  const p = w.proposals[0]
  assert.equal(p.status,'pending')
  assert.equal(p.affected,1)
  assert.deepEqual(p.assignments,[])
  assert.ok(p.checks.includes('Open seating'))
  apply(w, publish(proposalId!))
  assert.equal(w.decisions.length,0)
  assert.equal(w.assignments.length,0)
})

test('a second move uses the current quote as its basis and leaves one active slot', () => {
  const w = sampleWedding()
  const {proposalId} = apply(w, plan)
  apply(w, publish(proposalId!))
  const back = apply(w, { ...plan, indoor:false, limit:0, hallId:'lawn' })
  assert.equal(w.proposals[0].cost, -3_800_000)
  apply(w, publish(back.proposalId!))
  assert.equal(w.committed, 294_000_000)
  assert.equal(w.reservations.filter(r => r.eventId === 'reception').length, 1)
  assert.equal(w.reservations.find(r => r.eventId === 'reception')!.hallId, 'lawn')
  assert.equal(w.history.filter(a => a.reference).length, 2)
})

test('an earlier guest can take another chair to accommodate later hard exclusions', () => {
  const w = createWedding(first)
  const eventId = w.events[0].id
  const hall = w.halls.find(h => h.id === 'pearl')!
  Object.assign(hall, { capacity:2, tables:1, accessible:2 })
  const shared = { eventIds:[eventId], stepFree:false, rsvp:'attending' as const }
  const prefix = eventId + ':pearl:1:'
  w.guests = [
    { ...shared, id:'a', name:'First', preference:{ hallId:'pearl', table:1, seat:1 } },
    { ...shared, id:'b', name:'Second', excludedSeats:[prefix+'2'] },
  ]
  const action = { ...plan, eventId, hallId:'pearl' }
  apply(w, action)
  const result = w.proposals[0]
  assert.equal(result.status,'pending')
  assert.equal(result.assignments.find(a => a.guestId === 'a')?.seat,2)
  assert.equal(result.assignments.find(a => a.guestId === 'b')?.seat,1)
  w.guests[0].excludedSeats = [prefix+'2']
  apply(w, action)
  assert.equal(w.proposals[0].status,'blocked')
})
