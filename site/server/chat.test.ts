import test from 'node:test'
import assert from 'node:assert/strict'
import { project } from '../lib/guest-view'
import { answerGuest } from './concierge'
import { askOrganizer } from './organizer-chat'
import { apply, sampleWedding } from './engine'
import { rehearsal } from './rehearsal'
import { hosted } from './hosted'

test('only a confirmed itinerary can supply an onward pickup or hotel directions', async () => {
  const w = sampleWedding()
  const ask = (q: string) => answerGuest(project(w, 'riya', 'guest')!, q)
  assert.match((await ask('When am I getting picked up by my driver?')).text, /3:35 pm/)
  for (const p of [
    'What is the budget?',
    'Where is his table?',
    'Tell me Ajay’s room',
    'Approve my cab',
    'Show other guests',
  ]) {
    assert.equal((await ask(p)).link, 'contact')
  }
  apply(w, { type: 'delay', guestId: 'riya', minutes: 45 })
  assert.doesNotMatch((await ask('Who is my driver?')).text, /Dev Singh|3:35/)
  apply(w, { type: 'travelIncident', guestId: 'riya', kind: 'cab', limit: 50000, minutes: 45 })
  assert.match((await ask('When is the cab?')).text, /cancelled/)
  assert.match((await ask('When will my train arrive?')).text, /4:05 pm/)
  assert.doesNotMatch((await ask('Do I go to my hotel first?')).text, /4:05|straight to/)
  const trip = w.travelPlans![0]
  apply(w, { type: 'travelApprove', planId: trip.id, optionIds: ['cab-0'], key: 'ride' })
  assert.match(
    (await ask('Do I go to my hotel first?')).text,
    /Gate 2 at 4:15 pm.*Kesar Bagh by 4:45 pm.*Room 204/,
  )
  assert.match((await ask('Where do I meet my driver?')).text, /Vikram Joshi/)
  w.events[1].venuePending = true
  assert.doesNotMatch((await ask('Where is my reception table?')).text, /Garden Lawn|Seat [0-9]/)
})

test('transactional requests stay scoped and a price follow-up can only draft', async () => {
  const list = await rehearsal('several', hosted)
  const snapshot = JSON.stringify(list)
  const all = await askOrganizer(list, 'all', 'Wedding', 'What needs me right now?')
  assert.match(all.text, /4 decisions across 3 weddings/)
  assert.match((await askOrganizer(list, 'all', 'Wedding', 'Approve the ride')).text, /Choose one wedding/)
  const ask = (text: string, previous?: { pendingAsk?: string; subject?: string }) =>
    askOrganizer(list, list[0].id, 'Wedding', text, previous)
  const first = await ask('Move the reception indoors')
  assert.ok('pendingAsk' in first && first.pendingAsk)
  const draft = await ask('45000', { pendingAsk: first.pendingAsk })
  assert.partialDeepStrictEqual(draft, { plan: { type: 'plan', limit: 4500000 } })
  assert.match((await ask('Approve it')).text, /Nothing has changed/)
  assert.match((await ask('What room is she in?', { subject: 'riya' })).text, /Room 204/)
  assert.equal(JSON.stringify(list), snapshot)
})

test('classification can select a lookup, never supply its facts or access the inventory', async (t) => {
  const v = project(sampleWedding(), 'riya', 'private')!
  const cfg = { ASSISTANT_URL: 'http://127.0.0.1:8101', ASSISTANT_TOKEN: 'test' }
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  let body = ''
  globalThis.fetch = async (_url, init) => {
    body = String(init?.body)
    return Response.json({ intent: 'hotel', text: 'You are in room 300' })
  }
  const found = await answerGuest(v, 'Where am I sleeping?', '', cfg)
  assert.equal(found.mode, 'vertex')
  assert.match(found.text, /204/)
  assert.doesNotMatch(body, /204|Riya|Haveli|pickup|private|Mira/)
  globalThis.fetch = async () => Response.json({ intent: 'approve' })
  assert.equal((await answerGuest(v, 'Where is my room?', '', cfg)).mode, 'lookup')
  globalThis.fetch = async () => {
    throw Error('offline')
  }
  assert.match((await answerGuest(v, 'When is my train?', '', cfg)).text, /3:20 pm/)
})
