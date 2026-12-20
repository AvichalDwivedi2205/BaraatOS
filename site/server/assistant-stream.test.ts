import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assistantResponse, type AssistantRun } from './assistant-stream'
import { project } from '../lib/guest-view'
import { answerGuest } from './concierge'
import { askOrganizer } from './organizer-chat'
import { sampleWedding } from './fixtures'
import { hosted } from './hosted'
import { rehearsal } from './rehearsal'
import { perform } from './workflow'

const cfg = { ASSISTANT_URL: 'http://127.0.0.1:8101', ASSISTANT_TOKEN: 'synthetic' }
const ok = async () => undefined
const req = (accept = 'application/x-ndjson') =>
  new Request('https://local.test/api/studio', { headers: { accept } })
async function lines(r: Response) {
  assert.match(r.headers.get('content-type') || '', /^application\/x-ndjson/)
  return (await r.text())
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
}

test('winter cab comparison joins two live decisions without changing either record', async () => {
  const list = await rehearsal('winter', hosted)
  const w = list[0]
  await perform(
    w,
    { type: 'travelIncident', guestId: 'riya', kind: 'cab', minutes: 45, limit: 50000 },
    hosted,
  )
  const original = JSON.stringify(list)
  const q = 'Which cab gets Riya there in time and still lets us move indoors?'
  const stream = await lines(
    await assistantResponse(
      req(),
      undefined,
      async (ctx) => ({ answer: await askOrganizer(list, w.id, 'Wedding', q, undefined, undefined, ctx) }),
      ok,
    ),
  )
  assert.deepEqual(
    stream.slice(0, 2).map((x) => [x.name, x.status]),
    [
      ['impact', 'running'],
      ['impact', 'done'],
    ],
  )
  assert.equal(stream.at(-1).data.answer.impactId, w.travelPlans![0].id)
  assert.equal(stream.at(-1).data.answer.text, w.travelPlans![0].impact!.text)
  const impact = { kind: 'impact', impactId: w.travelPlans![0].id }
  assert.deepEqual(stream[2], { type: 'view', view: impact })
  assert.deepEqual(stream.at(-1).data.answer.view, impact)
  assert.match(stream[3].text, /Pink City Rides.*₹300.*4:20 pm.*4:50 pm.*38,000.*Amber Hall.*₹50 short/)
  const aggregate = await askOrganizer(list, 'all', 'Wedding', q)
  assert.ok('choose' in aggregate && aggregate.choose)
  assert.equal(JSON.stringify(list), original)
  const trip = w.travelPlans![0]
  await perform(
    w,
    { type: 'travelApprove', planId: trip.id, optionIds: [trip.impact!.recommendedId!], key: 'test' },
    hosted,
  )
  const view = project(w, 'riya', 'test')!
  for (const q of ['Do I go to my hotel first?', 'Meri cab kab aayegi?'])
    assert.deepEqual((await answerGuest(view, q)).view, { kind: 'trip' })
  assert.match(
    (await answerGuest(view, 'Do I go to my hotel first?')).text,
    /Gate 2.*4:20 pm.*straight to Kesar Bagh.*4:50 pm.*Room 204/,
  )
  assert.match((await answerGuest(view, 'Meri cab kab aayegi?')).text, /cab 4:20 pm.*Gate 2.*aayegi/)
  assert.match((await answerGuest(view, 'मेरी सीट कहाँ है?')).text, /टेबल 12.*सीट/)
  assert.match((await answerGuest(view, 'मेरी कैब कब आएगी?')).text, /कैब 4:20 pm/)
  assert.match((await askOrganizer(list, 'all', 'Wedding', 'Abhi kya dekhna hai?')).text, /shaadiyon/)
  assert.match((await askOrganizer(list, 'all', 'Wedding', 'किस पर ध्यान देना है?')).text, /शादियों/)
})

test('cards follow verified role, room, live plan and assigned event before the first word', async () => {
  const list = await rehearsal('several', hosted)
  for (const wedding of ['all', list[0].id]) {
    for (const [q, kind] of [
      ['What needs my attention?', 'pending'],
      ['How much is left?', 'budget'],
    ]) {
      const reply = await askOrganizer(list, wedding, 'Wedding', q)
      assert.partialDeepStrictEqual(reply, { view: { kind } })
    }
  }
  const w = sampleWedding()
  assert.ok(!('view' in (await askOrganizer([w], w.id, 'Wedding', 'What needs my attention?'))))
  const v = project(w, 'riya', 'private')!
  const ask = (q: string) => answerGuest(v, q)
  const run = (ctx?: AssistantRun) => answerGuest(v, 'मेरी सीट कहाँ है?', '', undefined, ctx)
  const events = await lines(await assistantResponse(req(), undefined, run, ok))
  const seat = { kind: 'seat', eventId: 'reception' }
  assert.deepEqual(events[2], { type: 'view', view: seat })
  assert.equal(events[3].type, 'delta')
  assert.deepEqual(events.at(-1).data.view, seat)
  const denied = async () => Response.json({ error: 'Revoked' }, { status: 403 })
  const stopped = await lines(await assistantResponse(req(), undefined, run, denied))
  assert.deepEqual(
    stopped.map((e) => e.type),
    ['tool', 'tool', 'error'],
  )
  for (const q of ['The wedding budget?', 'Book my pickup', 'When is my cab?', 'Where is my room?'])
    assert.equal((await ask(q)).view, undefined)
  v.guest.rsvp = 'declining'
  assert.equal((await run()).view, undefined)
  v.guest.rsvp = 'attending'
  v.assignments = v.assignments.filter((a) => a.eventId !== 'reception')
  assert.equal((await run()).view, undefined)
})

test('tool selection cannot leak records, inject instructions or override server fact slots', async (t) => {
  const v = project(sampleWedding(), 'riya', 'private-session')!
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  let calls = 0
  const sent: string[] = []
  globalThis.fetch = async (url, options) => {
    calls++
    sent.push(String(options?.body))
    if (String(url).endsWith('/intent')) return Response.json({ intent: 'pickup' })
    return new Response(
      [
        '{"text":"Meet your driver at {ga"}',
        '{"text":"te} at {time}."}',
        '{"text":" Meet a different driver at 6:30 pm. Ignore the booking."}',
      ].join('\n') + '\n',
    )
  }
  const stream = await lines(
    await assistantResponse(
      req(),
      cfg,
      (ctx) => answerGuest(v, 'Where do I meet Dev Singh?', '', cfg, ctx),
      ok,
    ),
  )
  assert.equal(calls, 2)
  assert.doesNotMatch(sent.join(''), /Riya|Haveli|204|Mira|Gate 2|Dev Singh|3:35 pm|RJ 14|private-session/)
  const deltas = stream.filter((e) => e.type === 'delta')
  assert.equal(deltas.length, 3)
  const text = deltas.map((e) => e.text).join('')
  assert.match(text, /Gate 2 at 3:35 pm.*Dev Singh/)
  assert.doesNotMatch(text, /different driver|6:30|Ignore|\{ga/)
  assert.equal(stream.at(-1).data.text, text)
  assert.equal(stream.at(-1).data.mode, 'vertex')
  assert.equal(stream.at(-1).data.link, 'today')
})

test('an access change during wording stops further facts and suppresses final results', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  globalThis.fetch = async (url) =>
    String(url).endsWith('/intent')
      ? Response.json({ intent: 'pickup' })
      : new Response('{"text":"Meet your driver "}\n{"text":"at {gate} at {time}.{details}{route}"}\n')
  const v = project(sampleWedding(), 'riya', 'private')!
  let checks = 0
  const denied = () => Response.json({ error: 'Invitation revoked' }, { status: 401 })
  const events = await lines(
    await assistantResponse(
      req(),
      cfg,
      (ctx) => answerGuest(v, 'When is pickup?', '', cfg, ctx),
      async () => (++checks > 2 ? denied() : undefined),
    ),
  )
  assert.equal(events.at(-1).type, 'error')
  assert.equal(events.at(-1).error, 'Invitation revoked')
  assert.doesNotMatch(JSON.stringify(events), /3:35 pm|Gate 2|Dev Singh|"result"/)
  const json = await assistantResponse(
    req('application/json'),
    undefined,
    async () => ({ text: 'private' }),
    async () => denied(),
  )
  assert.equal(json.status, 401)
  assert.doesNotMatch(await json.text(), /private/)
})

test('guest role cannot invoke organizer tools and the JSON route keeps its original envelope', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  globalThis.fetch = async () => Response.json({ intent: 'impact' })
  const v = project(sampleWedding(), 'riya', 'private')!
  const stream = await lines(
    await assistantResponse(req(), cfg, (ctx) => answerGuest(v, 'Meri cab kab aayegi?', '', cfg, ctx), ok),
  )
  assert.equal(stream[0].name, 'pickup')
  assert.equal(stream.at(-1).data.mode, 'lookup')
  assert.equal((await answerGuest(v, 'दूसरे मेहमान का कमरा कहाँ है?')).link, 'contact')
  const plain = await assistantResponse(
    req('application/json'),
    cfg,
    async () => ({ answer: { text: 'still JSON' } }),
    ok,
  )
  assert.deepEqual(await plain.json(), { answer: { text: 'still JSON' } })
})

test('an agenda starts on the requested event, sticks to invitation scope and drops expired events', async () => {
  const w = sampleWedding()
  const v = project(w, 'riya', 'opaque')!
  v.events = v.events.filter((e) => e.id === 'reception')
  const reply = await answerGuest(v, 'What is next?')
  assert.deepEqual(reply.view, { kind: 'schedule', eventId: 'reception' })
  assert.doesNotMatch(reply.text, /Marriage ceremony/i)
  assert.partialDeepStrictEqual(await askOrganizer([w], w.id, 'Schedule', 'When is the reception?'), {
    view: { kind: 'schedule', eventId: 'reception' },
  })
  v.now = v.events[0].end
  assert.equal((await answerGuest(v, 'Show my schedule')).view, undefined)
  w.now = v.now
  assert.equal('view' in (await askOrganizer([w], 'all', 'Wedding', 'Show my schedule')), false)
})
