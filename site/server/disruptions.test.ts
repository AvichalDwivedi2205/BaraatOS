import assert from 'node:assert/strict'
import { test } from 'node:test'
import { project } from '../lib/guest-view'
import { waitingForHost } from '../lib/studioQueue'
import type { Wedding } from '../lib/types'
import { ingest } from './disruptions'
import { sampleWedding } from './fixtures'
import { hosted } from './hosted'
import { perform } from './workflow'

const now = 2_000_000_000
function sample() {
  const w = sampleWedding()
  w.code = 'mira'
  w.committed = w.budget - 3_830_000
  return w
}
function detail(w: Wedding, kind = 'rain.alert') {
  return {
    version: 1,
    kind,
    weddingId: w.id,
    revision: w.revision,
    observedAt: now,
    incidentId: crypto.randomUUID(),
    ...(kind === 'train.delay' ? { minutes: 45 } : {}),
  }
}

test('one delayed train, one lost cab and rain coalesce without spending or changing the invitation', async () => {
  const w = sample()
  const before = structuredClone(project(w, 'riya', 'private'))
  const committed = w.committed
  const deliveries = ['train.delay', 'cab.cancelled', 'rain.alert'].map((k) => detail(w, k))
  for (const d of deliveries) {
    const { result } = await ingest(w, d, hosted, now)
    assert.equal(result.outcome, 'pending')
    assert.ok(waitingForHost(w).some((t) => t.id === result.proposalId))
    assert.deepEqual(project(w, 'riya', 'private'), before)
    assert.equal(w.committed, committed)
    const saved = structuredClone(w)
    assert.equal((await ingest(w, d, hosted, now)).result.outcome, 'duplicate')
    assert.deepEqual(w, saved)
  }
  assert.equal(waitingForHost(w).length, 2)
  const trip = w.travelPlans![0]
  const hall = w.proposals[0]
  assert.equal(hall.hallId, 'amber')
  assert.equal(hall.assignments.length, 120)
  assert.equal(trip.impact?.recommendedId, 'cab-1')
  assert.match(trip.reason, /45 minutes.*cancelled/)
  const book = { type: 'travelApprove' as const, planId: trip.id, key: 'confirmed', optionIds: ['cab-1'] }
  await assert.rejects(perform(w, { ...book, optionIds: ['cab-0'] }, hosted), /short/)
  assert.equal(w.committed, committed)
  await perform(w, book, hosted)
  assert.equal(w.budget - w.committed, 3_800_000)
  assert.equal(w.guests.find((g) => g.id === 'riya')?.ride?.delay, 45)
  assert.equal(w.arrivalAlert, undefined)
  await assert.rejects(perform(w, { type: 'approve', proposalId: hall.id, key: 'old' }, hosted), /changed/)
  assert.equal(w.proposals[0].status, 'pending')
  await perform(w, { type: 'approve', proposalId: w.proposals[0].id, key: 'new' }, hosted)
  assert.equal(w.committed, w.budget)
  assert.equal(w.history.filter((e) => e.reference).length, 2)
  assert.equal((await ingest(w, detail(w), hosted, now + 1)).result.outcome, 'stale')
})

test('untrusted deliveries cannot choose the wedding, subject, action or price', async () => {
  const w = sample(),
    d = detail(w)
  const before = structuredClone(w)
  for (const patch of [
    { weddingId: sample().id },
    { guestId: 'riya' },
    { cost: 1 },
    { version: 2 },
    { kind: 'approve' },
    { kind: 'train.delay', minutes: 0 },
    { minutes: 45 },
    { incidentId: 'invalid' },
  ])
    await assert.rejects(ingest(w, { ...d, ...patch }, hosted, now))
  for (const patch of [{ revision: 2 }, { observedAt: now - 901 }, { observedAt: now + 31 }])
    assert.equal((await ingest(w, { ...d, ...patch }, hosted, now)).result.outcome, 'stale')
  await assert.rejects(ingest({ ...w, demo: false }, d, hosted, now))
  await assert.rejects(ingest({ ...w, code: 'other' }, d, hosted, now))
  assert.deepEqual(w, before)
})

test('out-of-order alerts and planner errors leave the newer proposal intact and allow safe retry', async () => {
  const w = sample()
  await ingest(w, detail(w, 'train.delay'), hosted, now)
  const before = structuredClone(w)
  assert.equal(
    (await ingest(w, { ...detail(w, 'train.delay'), minutes: 10, observedAt: now - 1 }, hosted, now)).result
      .outcome,
    'stale',
  )
  const rain = detail(w)
  await assert.rejects(
    ingest(
      w,
      rain,
      async () => {
        throw Error('planner unavailable')
      },
      now,
    ),
  )
  assert.deepEqual(w, before)
  assert.equal((await ingest(w, rain, hosted, now)).result.outcome, 'pending')
  assert.equal(w.disruptions?.length, 2)
})
