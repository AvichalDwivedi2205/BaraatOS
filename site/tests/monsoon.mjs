// Each run has a fresh organizer and two independent invitations. Only loopback uses test identities.
import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const port = Number(process.env.STUDIO_PORT || 5249)
assert(Number.isInteger(port) && port > 1024 && port < 65535)
const remote = process.env.BARAATOS_DEMO_URL
if (remote) assert.match(remote, /^https:\/\/[a-z0-9.-]+\.chatgpt\.site$/)
const baseURL = remote || 'http://127.0.0.1:' + (port + 1)
const browser = await chromium.launch({ channel: 'chrome' })
const profile = () =>
  browser.newContext({
    baseURL,
    viewport: { width: 1340, height: 852 },
    extraHTTPHeaders: remote ? undefined : {
      'oai-authenticated-user-id': randomUUID(),
      'oai-authenticated-user-email': 'test@example.invalid',
    },
  })
const host = await profile(),
  stranger = await profile()
const guest = () =>
  browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const riya = await guest(),
  mate = await guest()
const a = await host.newPage(),
  b = await riya.newPage()
const errors = []
for (const page of [a, b]) {
  page.setDefaultTimeout(remote ? 30000 : 9000)
  page.on('pageerror', (e) => errors.push(e.name))
}
async function request(ctx, path, data, status = 200) {
  const r = await ctx.request.fetch(path, {
    method: data ? 'POST' : 'GET',
    data,
    headers: { 'x-baraat': '1' },
  })
  assert.equal(r.status(), status, path.split('?')[0] + ' returned ' + r.status())
  assert.match(r.headers()['cache-control'], /no-store/)
  return r.json()
}
const portfolio = () => request(host, '/api/host?portfolio=1')
const post = async (action, ctx = host, status = 200) => {
  const s = await portfolio()
  const w = s.list.find((x) => x.code === 'mira')
  return request(ctx, '/api/host', { wedding: w.id, version: s.versions[w.id], action }, status)
}
const view = async (ctx) => (await request(ctx, '/api/guest')).view
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first()
const see = (page, text) => page.getByText(text).first().waitFor()
const screen = (page) => a.goto('/organizer?wedding=mira&screen=' + page)
async function responsive(page, checkNotice = false) {
  const previous = page.viewportSize()
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    const ok = await page.evaluate(async (notice) => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((animation) => animation instanceof CSSTransition)
          .map((animation) => animation.finished),
      )
      const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect()
      const banner = rect('.decisionNotice'),
        couple = rect('.decisionIdentity')
      return (
        document.documentElement.scrollWidth <= innerWidth &&
        (!notice || (banner && couple && banner.bottom <= couple.top))
      )
    }, checkNotice)
    assert.ok(ok, 'Overflow or confirmation overlap at ' + width)
  }
  await page.setViewportSize(previous)
}
try {
  if (remote) {
    for (const visitor of [host, stranger]) {
      await request(visitor, '/api/host?portfolio=1', null, 401)
      await request(visitor, '/api/demo', {}, 201)
      assert.match((await request(visitor, '/api/host?portfolio=1')).user.id, /^demo:/)
    }
  }
  const { wedding: w } = await request(host, '/api/host', { action: { type: 'rehearse', scene: 'rain' } })
  const before = await portfolio()
  const others = (s) => s.list.filter((x) => x.id !== w.id)
  const invitation = async (guestId) => (await post({ type: 'invite', guestId })).result.invitation
  await b.goto(await invitation('riya'))
  await button(b, 'View my day').click()
  const preview = {
    type: 'previewSeats',
    eventId: 'reception',
    rules: [],
    text: 'Bring the Shah family close to the stage',
  }
  await post(preview, stranger, 404)
  const alert = {
    type: 'disruption',
    detail: {
      kind: 'train.delay',
      version: 1,
      minutes: 45,
      incidentId: randomUUID(),
      weddingId: w.id,
      observedAt: Math.floor(Date.now() / 1000),
      revision: w.revision,
    },
  }
  await post(alert, stranger, 404)
  await post({ ...alert, detail: { ...alert.detail, weddingId: others(before)[0].id } }, host, 422)
  for (const action of [preview, alert, { type: 'approveSeats' }])
    await request(riya, '/api/guest', { action, version: 1 }, 403)
  assert.deepEqual((await view(riya)).tables, [])
  await post(alert)
  const incidentId = randomUUID()
  await post({
    ...alert,
    detail: { ...alert.detail, kind: 'cab.cancelled', minutes: undefined, incidentId },
  })
  assert.deepEqual((await view(riya)).guest.ride, w.guests.find((g) => g.id === 'riya').ride)
  await screen('pending')
  await see(a, /45 minutes late/)
  await see(a, 'Simulated cab cancellation · Incident ' + incidentId.slice(0, 8))
  assert.ok(!JSON.stringify(await view(riya)).includes(incidentId))
  const box = a.getByLabel('Wedding chat')
  await box.fill('Which cab gets Riya there by five and still leaves enough for Amber Hall?')
  await button(a, 'Send message').click()
  await see(a, /Choose Pink City Rides|Compare cab and venue costs/)
  await button(a, 'Review pickup').click()
  await button(a, /Approve · ₹300/).click()
  await a.locator('.decisionNotice').filter({ hasText: 'Pink City Rides' }).waitFor()
  await responsive(a, true)
  await see(b, /4:20 pm/)
  await button(b, 'Ask BaraatOS').click()
  await b.getByRole('textbox', { name: 'Ask BaraatOS' }).fill('Meri cab kab aayegi?')
  await button(b, 'Send question').click()
  await see(b, /Gate 2.*4:20 pm|4:20 pm.*Gate 2/)
  await button(b, 'Close').click()
  console.log('PASS tenant, alerts, organizer question, confirmation clearance and private pickup')
  await screen('seats&event=reception&view=rules')
  const input = a.getByPlaceholder(/Keep two families/)
  async function ask(text) {
    await input.fill(text)
    const response = a.waitForResponse(
      (r) => r.url().includes('/api/host') && r.request().method() === 'POST',
    )
    await button(a, 'Preview').click()
    const res = await response
    assert.equal(res.status(), 200)
    return (await res.json()).result.seatPreview
  }
  const impossible = await ask('Keep the Bose and Kapur families 100 m apart')
  assert.ok(impossible.conflict)
  await see(a, /These rules can’t all be met/)
  assert.ok(await button(a, 'Approve seating').isDisabled())
  await button(a, /Edit rule 1/).click()
  await a.getByText('8 m', { exact: true }).click()
  await button(a, 'Save rule').click()
  await button(a, 'Preview again').click()
  await see(a, /All required rules met/)
  await button(a, 'Discard changes').click()
  let plan
  for (const text of [
    'Keep the Bose and Kapur families at least 8 m apart',
    'Seat Diya Mehta next to caregiver Neha Mehta',
    preview.text,
  ]) {
    plan = await ask(text)
    assert.ok(!plan.conflict)
  }
  assert.equal(plan.rules.length, 3)
  await see(a, /All required rules met/)
  await responsive(a)
  assert.deepEqual((await view(riya)).tables, [])
  await button(a, 'Approve seating').click()
  await see(a, /Seating approved/)
  await screen('pending')
  await button(a, 'Review move').click()
  await button(a, /Approve · ₹38,000/).click()
  await see(b, /Amber Hall/)
  await button(b, 'My seat').click()
  const ring = b.getByRole('group', { name: /drawn from your seat/ })
  await ring.waitFor()
  await responsive(b)
  await b.getByRole('region', { name: 'Directions to your seat' }).waitFor()
  const after = await portfolio(),
    final = after.list.find((x) => x.id === w.id)
  assert.deepEqual(others(after), others(before))
  const seats = final.assignments.filter((s) => s.eventId === 'reception')
  assert.equal(new Set(seats.map((s) => s.seatId)).size, 120)
  assert.equal(new Set(seats.map((s) => s.guestId)).size, 120)
  assert.ok(seats.every((s) => s.hallId === 'amber' && s.revision === final.revision))
  assert.equal(final.seatRules.reception.length, 3)
  const accessible = final.guests.filter((g) => g.stepFree)
  assert.equal(accessible.length, 4)
  assert.ok(accessible.every((g) => seats.some((s) => s.guestId === g.id && s.table === 1)))
  assert.equal(final.budget - final.committed, 0)
  assert.equal(final.history.filter((x) => x.reference).length, 2)
  const v = await view(riya)
  assert.equal(v.tables.length, 1)
  const table = v.tables[0]
  for (const [side, n] of [
    ['left', table.left],
    ['right', table.right],
  ]) {
    const neighbour = seats.find((s) => s.table === table.table && s.seat === n)
    const person = final.guests.find((g) => g.id === neighbour.guestId)
    assert.ok(person.sharedEvents?.includes('reception'))
    const adjacent = ring.getByRole('button', { name: new RegExp('on your ' + side, 'i') })
    await adjacent.click()
    assert.match(await adjacent.getAttribute('aria-label'), new RegExp(person.name))
    assert.equal(await adjacent.getAttribute('aria-pressed'), 'true')
  }
  const peer = seats.find((s) => s.table === table.table && s.seat === table.left)
  const token = (await invitation(peer.guestId)).split('#')[1]
  await request(mate, '/api/guest', { token })
  const myName = async () => (await view(mate)).tables[0].places.find((s) => s.seat === table.seat).name
  assert.equal(await myName(), undefined)
  const share = b.getByRole('switch', { name: 'Show my name to my table' })
  for (const enabled of [true, false]) {
    const saved = b.waitForResponse((r) => r.url().includes('/api/guest') && r.request().method() === 'POST')
    await share.click()
    assert.ok((await saved).ok())
    assert.equal(await myName(), enabled ? 'Riya Shah' : undefined)
    await b.locator('[role=switch][aria-checked=' + JSON.stringify(String(enabled)) + ']').waitFor()
  }
  const { version } = await request(mate, '/api/guest')
  await request(mate, '/api/guest', {
    version,
    action: { type: 'shareName', eventId: 'reception', share: false },
  })
  await ring.getByRole('button', { name: /on your left, no name shown/i }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS 120 guests, four accessible seats, caregiver and separation, rain approval, private directions and withdrawal',
    { table: table.table, seat: table.seat, left: table.left, right: table.right },
  )
} finally {
  await browser.close()
}
