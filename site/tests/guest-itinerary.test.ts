import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clockText, itinerary } from '../components/StudioGuest/itinerary'
import { project } from '../lib/guest-view'
import { sampleWedding } from '../server/fixtures'
import { perform } from '../server/workflow'
import { hosted } from '../server/hosted'

test('a replacement cab goes straight to the venue and preserves the room without sending the guest there first', async () => {
  const wedding = sampleWedding()
  const current = () => itinerary(project(wedding, 'riya', 'invite')!)
  assert.equal(current().next?.desc, 'Gate 2 · Dev Singh')
  await perform(
    wedding,
    { type: 'travelIncident', kind: 'cab', guestId: 'riya', minutes: 45, limit: 50_000 },
    hosted,
  )
  const waiting = current()
  assert.equal(waiting.next?.kind, 'train')
  assert.equal(clockText(waiting.next!.start), '4:05 pm')
  assert.equal(
    waiting.rows.some((row) => row.kind === 'car' || row.kind === 'stay'),
    false,
  )
  assert.equal(waiting.stay?.room, '204')
  await perform(
    wedding,
    {
      type: 'travelApprove',
      planId: wedding.travelPlans![0].id,
      optionIds: ['cab-0'],
      key: 'book',
    },
    hosted,
  )
  const confirmed = current()
  assert.equal(confirmed.next?.kind, 'car')
  assert.equal(clockText(confirmed.next!.start), '4:15 pm')
  assert.equal(confirmed.next?.desc, 'Gate 2 · Vikram Joshi')
  assert.equal(confirmed.direct, true)
  assert.equal(
    confirmed.rows.some((row) => row.kind === 'stay'),
    false,
  )
  assert.equal(confirmed.stay?.room, '204')
})

test('a reported delay can make a pickup unsafe without cancelling the booking', () => {
  const view = project(sampleWedding(), 'riya', 'invite')!
  const oldPickup = view.guest.ride!.pickup
  view.guest.ride!.delay = 5
  assert.equal(itinerary(view).next?.kind, 'car', 'the full ten-minute connection is still available')
  view.guest.ride!.delay = 6
  const held = itinerary(view)
  assert.equal(held.waiting, true)
  assert.equal(held.missed, true)
  assert.equal(
    held.rows.some((row) => row.kind === 'car'),
    false,
  )
  assert.equal(view.guest.ride!.pickup, oldPickup)
  view.guest.travel = [{ kind: 'train', status: 'cancelled', at: view.now, title: 'Train cancelled', detail: '' }]
  const cancelled = itinerary(view)
  assert.equal(cancelled.waiting, true)
  assert.equal(cancelled.arrival, undefined)
  assert.ok(cancelled.rows.every((row) => row.kind === 'event'))
})

test('venue notices match the guest’s current hall and disappear during a withdrawal', () => {
  const view = project(sampleWedding(), 'riya', 'invite')!
  const event = view.events.find((e) => e.id === 'reception')!
  const hall = view.halls.find((h) => h.id === event.hallId)!
  view.changes = [
    { eventId: event.id, at: view.now, before: 'Amber Hall', after: hall.name },
    { eventId: event.id, at: view.now, before: 'Lotus Hall', after: 'Amber Hall' },
  ]
  assert.deepEqual(itinerary(view).changes, [view.changes[0]])
  event.venuePending = true
  const pending = itinerary(view)
  assert.equal(pending.changes.length, 0)
  assert.equal(
    pending.rows.find((row) => row.kind === 'event' && row.event.id === event.id)?.desc,
    'Venue pending',
  )
})
