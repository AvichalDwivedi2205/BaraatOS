// Run against the local Vinext preview only. Sign in using the same top-level
// navigation as the app, then keep three independent browser cookie jars.
// Each run creates one local sample, revokes its two links and never sends them.
import { before, after, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'

const baseURL = process.env.BARAATOS_URL || 'http://127.0.0.1:5249'
assert.match(baseURL, /^http:\/\/127\.0\.0\.1:\d+$/)
const plan = { type: 'plan', eventId: 'reception', limit: 5_000_000, indoor: true, guided: true }
const reception = view => view.events.find(e => e.id === 'reception')
const ceremony = view => view.events.find(e => e.id === 'ceremony')
const seat = (view, eventId = 'reception') => view.assignments.find(a => a.eventId === eventId)
const approval = (proposalId, key = randomUUID()) => ({ type: 'approve', proposalId, key })

// Never include a response body, request payload, token, URL fragment or cookie
// value in an assertion failure or browser trace.
async function request(ctx, path, body, expected = 200, headers = {}) {
  let result
  try {
    result = await ctx.request.fetch(path, {
      method: body ? 'POST' : 'GET', data: body, maxRedirects: 0, timeout: 40_000,
      headers: { ...(body ? { 'X-Baraat': '1', 'Content-Type':'application/json' } : {}), ...headers },
    })
  } catch {
    throw new Error('Local HTTP request failed. Check the local Vinext server.')
  }
  const status = result.status()
  if (expected !== null) assert.equal(status, expected, 'Unexpected API response status')
  assert.ok(result.headers()['content-type']?.includes('application/json'), 'Expected the local BaraatOS API')
  assert.ok(result.headers()['cache-control']?.includes('no-store'), 'Private response must not be cached')
  assert.ok(result.headers()['referrer-policy'] === 'no-referrer')
  const data = await result.json().catch(() => null)
  await result.dispose()
  assert.ok(data && typeof data === 'object', 'Expected a JSON object')
  if (status >= 400) assert.ok(Object.keys(data).length === 1 && typeof data.error === 'string', 'Errors must omit records')
  return { status, data }
}

function isolated(payload, guestId) {
  const { view } = payload
  assert.ok(view && view.guest?.id === guestId, 'Wrong invitation scope')
  assert.ok(view.assignments.every(a => a.guestId === guestId && a.revision === view.revision))
  assert.ok(view.events.every(e => view.guest.eventIds.includes(e.id)))
  const serialized = JSON.stringify(payload)
  const forbidden = [
    'wedding','guests','travelPlans','travelReceipts','proposals','decisions','history','reservations','receipts','evidence',
    'budget','committed','limit','invitation','token','family','preference','excludedSeats',
  ]
  for (const field of forbidden) assert.ok(!serialized.includes('"' + field + '":'), 'Internal data in guest response')
  assert.ok(view.halls.every(h => !h.cost && !h.slots), 'Inventory prices or slots leaked')
  if (guestId !== 'riya') {
    for (const value of ['riya', 'Riya Shah', 'RJ 14 KB 0707', 'Dev Singh', 'Haveli Kesar', 'reception:amber:12:4', 'reception:lawn:12:5']) {
      assert.ok(!serialized.includes(value), 'Another guest’s private itinerary leaked')
    }
  }
  return view
}

describe('BaraatOS local API · organizer and two private invitations', { concurrency: false }, () => {
  let browser, host, a, b, weddingId, secondId, tokenA, tokenB, rejectedId
  const readHost = async () => (await request(host, '/api/host?id=' + encodeURIComponent(weddingId))).data
  const writeHost = (action, version, status) =>
    request(host, '/api/host', { action, version, wedding: weddingId }, status)
  const readGuest = async (ctx, query = '') => (await request(ctx, '/api/guest' + query)).data
  async function issue(guestId) {
    const { version } = await readHost()
    const { data } = await writeHost({ type: 'invite', guestId }, version)
    const match = /^\/guest#([a-f0-9]{64})$/.exec(data.result?.invitation ?? '')
    assert.ok(match, 'Expected an opaque invitation fragment')
    return match[1]
  }
  async function revoke(guestId) {
    const { version } = await readHost()
    await writeHost({ type: 'revoke', guestId }, version)
  }

  before(async () => {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const context = () => browser.newContext({ baseURL, serviceWorkers: 'block' })
    ;[host, a, b] = await Promise.all([context(), context(), context()])
    await request(host, '/api/host', undefined, 401)
    await request(a, '/api/guest', undefined, 401)
    const page = await host.newPage()
    await page.goto('/signin-with-chatgpt?return_to=/favicon.svg', { waitUntil:'commit' })
    await page.close()
    const { data } = await request(host, '/api/host', { action:{ type:'sample' } })
    weddingId = data.wedding?.id
    secondId = data.wedding?.guests?.find(g => g.id !== 'riya')?.id
    assert.ok(weddingId && secondId && data.wedding.demo && data.wedding.guests.length === 120)
  })

  after(async () => {
    try {
      if (weddingId && tokenA) await revoke('riya')
      if (weddingId && tokenB) await revoke(secondId)
    } finally {
      await browser?.close()
    }
  })

  it('requires an organizer identity, rejects untrusted headers and unknown wedding IDs, and enforces CSRF checks', async () => {
    const url = '/api/host?id=' + encodeURIComponent(weddingId)
    await request(b, url, undefined, 401)
    await request(b, url, undefined, 401, {
      'oai-authenticated-user-id':'local_seedy', 'oai-authenticated-user-email':'seedy@sites.test',
    })
    await request(host, '/api/host?id=' + randomUUID(), undefined, 404)
    const { version } = await readHost()
    const body = { action:{ type:'invite', guestId:'riya' }, wedding:weddingId, version }
    await request(b, '/api/host', body, 401)
    await request(host, '/api/host', body, 403, { 'X-Baraat':'' })
    await request(host, '/api/host', body, 403, { 'Sec-Fetch-Site':'cross-site' })
    await request(host, '/api/host', { ...body, wedding:randomUUID() }, 404)
    await writeHost({ type:'invite', guestId:randomUUID() }, version, 422)
  })

  it('exchanges opaque links for independent HTTP-only sessions and exposes only each guest’s own schedule and route', async () => {
    tokenA = await issue('riya')
    tokenB = await issue(secondId)
    assert.ok(tokenA !== tokenB)
    await request(a, '/api/guest', { token:randomUUID().replaceAll('-', '').repeat(2) }, 401)
    for (const [ctx, token] of [[a,tokenA], [b,tokenB]]) {
      const { data } = await request(ctx, '/api/guest', { token })
      assert.ok(data.ok && Object.keys(data).length === 1)
      const cookies = await ctx.cookies()
      assert.ok(cookies.some(c => c.path === '/api/guest' && c.httpOnly && c.sameSite !== 'None' && c.value !== token))
    }
    const riya = isolated(await readGuest(a), 'riya')
    assert.equal(riya.guest.ride?.plate, 'RJ 14 KB 0707')
    assert.equal(seat(riya)?.seatId, 'reception:lawn:12:5')
    const second = isolated(await readGuest(b, '?guestId=riya&id=riya&wedding=' + weddingId), secondId)
    assert.ok(!second.guest.ride)
    assert.equal(reception(second).hallId, 'lawn')
    assert.equal(ceremony(second).hallId, 'lotus')
    await request(host, '/api/guest', undefined, 401)
  })

  it('rejects cross-guest writes, organizer operations and wedding overrides even with a valid guest session', async () => {
    const { version } = await readHost()
    const asRiya = { type:'rsvp', guestId:'riya', rsvp:'declining' }
    for (const action of [asRiya, {type:'delay', guestId:'riya', minutes:60}, {type:'invite', guestId:'riya'}, plan, approval(randomUUID())]) {
      await request(b, '/api/guest', { action, version }, 403)
    }
    await request(b, '/api/guest', { action:{...asRiya, guestId:secondId}, version, wedding:weddingId }, 403)
    await request(b, '/api/host', { action:{type:'invite',guestId:'riya'}, version, wedding:weddingId }, 401)
    await request(b, '/api/host?id=' + weddingId, undefined, 401)
    assert.equal((await readHost()).version, version)
    assert.equal(isolated(await readGuest(a), 'riya').guest.rsvp, 'attending')
  })

  it('allows one concurrent edit and rejects the other without a lost update', async () => {
    const { version } = await readHost()
    const replies = await Promise.all([4_900_000, 5_100_000].map(limit =>
      writeHost({ type:'settings', patch:{ limit } }, version, null)))
    assert.deepEqual(replies.map(r => r.status).sort(), [200,409])
    const current = await readHost()
    assert.equal(current.version, version + 1)
    assert.equal(current.wedding.limit, replies.find(x => x.status === 200).data.wedding.limit)
    await writeHost({type:'settings',patch:{limit:5_000_000}}, version, 409)
    await writeHost({type:'settings',patch:{limit:5_000_000}}, current.version)
  })

  it('keeps proposals private and preserves published destinations and spending on rejection', async () => {
    const before = await readHost()
    const original = isolated(await readGuest(a), 'riya')
    const { data: draft } = await writeHost(plan, before.version)
    rejectedId = draft.result.proposalId
    assert.ok(rejectedId && draft.wedding.proposals[0].hallId === 'amber')
    assert.ok(JSON.stringify(isolated(await readGuest(a), 'riya')) === JSON.stringify(original))
    const { data: rejected } = await writeHost({ type:'reject', proposalId:rejectedId }, draft.version)
    assert.equal(rejected.wedding.committed, before.wedding.committed)
    assert.ok(JSON.stringify(isolated(await readGuest(a), 'riya')) === JSON.stringify(original))
    await writeHost(approval(rejectedId), rejected.version, 422)
  })

  it('withdraws Amber between draft and approval and rejects stale versions safely', async () => {
    const { data: draft } = await writeHost(plan, (await readHost()).version)
    const approve = approval(draft.result.proposalId)
    const hall = draft.wedding.halls.find(h => h.id === 'amber')
    const { data: changed } = await writeHost({ type:'hall', hall:{...hall,available:false} }, draft.version)
    await writeHost(approve, draft.version, 409)
    await writeHost(approve, changed.version, 422)
    const { wedding, version } = await readHost()
    assert.equal(wedding.committed, 294_000_000)
    assert.equal(reception(wedding).hallId, 'lawn')
    assert.equal(reception(isolated(await readGuest(a), 'riya')).hallId, 'lawn')
    assert.ok(!wedding.reservations.some(r => r.hallId === 'amber'))
    await writeHost({ type:'hall', hall }, version)
  })

  it('commits once, supports lost-response replay and publishes the same change to both isolated sessions', async () => {
    const { data: draft } = await writeHost(plan, (await readHost()).version)
    const previous = await readGuest(a)
    const baseline = isolated(previous, 'riya')
    assert.equal((await readGuest(a, '?since=' + previous.version)).unchanged, true)
    const action = approval(draft.result.proposalId)
    const { data: saved } = await writeHost(action, draft.version)
    const { data: replay } = await writeHost(action, draft.version)
    assert.equal(saved.version, replay.version)
    assert.equal(saved.wedding.committed, 297_800_000)
    assert.equal(saved.wedding.budget - saved.wedding.committed, 2_200_000)
    assert.equal(replay.wedding.committed, saved.wedding.committed)
    assert.equal(replay.wedding.history.filter(x => x.reference).length, 1)
    assert.equal(replay.wedding.reservations.filter(r => r.hallId === 'amber').length, 1)
    assert.equal(replay.wedding.reservations.filter(r => r.hallId === 'lawn').length, 0)
    const seats = saved.wedding.assignments.filter(x => x.eventId === 'reception')
    assert.equal(seats.length, 120)
    assert.equal(new Set(seats.map(x => x.seatId)).size, 120)
    await writeHost(approval(rejectedId, action.key), saved.version, 422)
    const riya = isolated(await readGuest(a, '?since=' + previous.version), 'riya')
    const second = isolated(await readGuest(b, '?guestId=riya'), secondId)
    for (const view of [riya, second]) {
      assert.equal(reception(view).hallId, 'amber')
      assert.equal(view.changes[0]?.before, 'Garden Lawn')
      assert.equal(view.changes[0]?.after, 'Amber Hall')
      assert.equal(ceremony(view).hallId, 'lotus')
      assert.equal(view.revision, saved.wedding.revision)
    }
    assert.equal(seat(riya).seatId, 'reception:amber:12:4')
    assert.equal(seat(riya, 'ceremony').seatId, seat(baseline, 'ceremony').seatId)
    assert.ok(JSON.stringify(riya.guest.ride) === JSON.stringify(baseline.guest.ride))
  })

  it('records a delay and decline without making another reservation or overwriting a concurrent response', async () => {
    const before = await readHost()
    const report = { type:'delay', guestId:'riya', minutes:20 }
    const reply = { type:'rsvp', guestId:secondId, rsvp:'declining' }
    const { data: delayed } = await request(a, '/api/guest', { action:report, version:before.version })
    assert.equal(isolated(delayed,'riya').guest.ride.delay, 20)
    await request(b, '/api/guest', { action:reply, version:before.version }, 409)
    const { data: declined } = await request(b, '/api/guest', { action:reply, version:delayed.version })
    assert.equal(isolated(declined,secondId).guest.rsvp, 'declining')
    const { wedding } = await readHost()
    assert.ok(wedding.decisions.some(d => d.guestId === secondId))
    assert.ok(wedding.decisions.some(d => d.guestId === 'riya'))
    assert.ok(JSON.stringify(wedding.reservations) === JSON.stringify(before.wedding.reservations))
    assert.equal(wedding.committed, before.wedding.committed)
  })

  it('keeps provider failures private, forbids guest bookings and commits one backup even when requests race',async()=>{
    const { version,wedding }=await readHost()
    const incident={type:'travelIncident',guestId:'riya',kind:'cab',minutes:45,limit:50000}
    await request(a,'/api/guest',{action:incident,version},403)
    const {data:draft}=await writeHost(incident,version)
    const plan=draft.wedding.travelPlans[0]
    assert.equal(plan.status,'pending')
    const approval={type:'travelApprove',planId:plan.id,optionIds:['cab-0','cab-1'],response:'first',key:randomUUID()}
    const pending=isolated(await readGuest(a),'riya')
    assert.equal(pending.guest.travel[0].status,'cancelled')
    assert.equal(pending.guest.ride.pickup,undefined)
    assert.ok(!JSON.stringify(pending).includes('Kesar Cars'))
    await request(a,'/api/guest',{action:approval,version:draft.version},403)
    const failure={...approval,response:'all',key:randomUUID()}
    const {data:failed}=await writeHost(failure,draft.version)
    assert.equal(failed.wedding.committed,wedding.committed)
    assert.equal(failed.wedding.travelPlans[0].attempts.length,2)
    assert.equal((await writeHost(failure,draft.version)).data.version,failed.version)
    const races=await Promise.all([writeHost(approval,failed.version,null),writeHost(approval,failed.version,null)])
    assert.ok(races.some(r=>r.status===200) && races.every(r=>[200,409].includes(r.status)))
    const {data:replayed}=await writeHost(approval,failed.version)
    assert.equal(replayed.wedding.committed,wedding.committed+30000)
    assert.equal(replayed.wedding.travelPlans[0].attempts.length,4)
    const confirmed=isolated(await readGuest(a),'riya')
    assert.equal(confirmed.guest.ride.plate,'RJ 14 PC 2318')
    assert.ok(!JSON.stringify(confirmed).includes('Kesar Cars'))
    const other=isolated(await readGuest(b,'?guestId=riya&planId='+plan.id),secondId)
    assert.ok(!other.guest.travel && !other.guest.ride)
    assert.ok(!JSON.stringify(other).includes(confirmed.guest.travel[0].reference))
    await writeHost({...approval,optionIds:['cab-1']},replayed.version,422)
  })

  it('revoking a link invalidates existing sessions and fresh exchanges without revoking the other guest', async () => {
    await revoke(secondId)
    await request(b, '/api/guest', undefined, 401)
    await request(b, '/api/guest', { token:tokenB }, 401)
    await request(b, '/api/guest', { action:{type:'rsvp',guestId:secondId,rsvp:'attending'}, version:(await readHost()).version }, 401)
    isolated(await readGuest(a), 'riya')
    tokenB = null
    await revoke('riya')
    await request(a, '/api/guest', undefined, 401)
    await request(a, '/api/guest', { token:tokenA }, 401)
    tokenA = null
  })
})
