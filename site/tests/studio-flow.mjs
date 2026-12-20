// Exercise the actual built Worker on loopback with fresh identities. This test
// never contacts a deployed server and cannot reset the user's own weddings.
import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const baseURL = 'http://127.0.0.1:5250'
const browser = await chromium.launch({ channel: 'chrome' })
const invited = randomUUID()
const profile = (id) =>
  browser.newContext({
    baseURL,
    viewport: { width: 1340, height: 852 },
    reducedMotion: 'reduce',
    extraHTTPHeaders: {
      'oai-authenticated-user-id': id,
      'oai-authenticated-user-email': id + '@example.invalid',
    },
  })
const host = await profile(randomUUID()),
  reviewer = await profile(invited)
const guest = await browser.newContext({
  baseURL,
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
})
const a = await host.newPage(),
  b = await guest.newPage()
const problems = []
for (const p of [a, b]) {
  p.on('pageerror', (e) => problems.push(e.message))
  p.setDefaultTimeout(7000)
}
const btn = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' }).first()
const show = (p, name) => p.getByText(name).first().waitFor()
const read = async (ctx = host) => (await ctx.request.get('/api/host?portfolio=1')).json()
const screen = async (name, w = 'mira', more = '') => {
  await a.goto('/organizer?screen=' + name + '&wedding=' + w + more)
  await a.locator('aside').waitFor({ state: 'attached' })
}
const widths = async (p) => {
  const size = p.viewportSize()
  for (const width of [320, 375, 390, 768, 1024, 1366]) {
    await p.setViewportSize({ width, height: 844 })
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(60)
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'horizontal overflow at ' + width + ' on ' + new URL(p.url()).pathname,
    )
  }
  await p.setViewportSize(size)
}
try {
  await a.goto('/organizer')
  await btn(a, 'Explore sample weddings').click()
  await show(a, 'Sunday 20 December')
  await widths(a)
  const initial = await read()
  assert.equal(initial.list.length, 4)
  const mira = initial.list.find((w) => w.code === 'mira')
  const others = (data) => data.list.filter((w) => w.id !== mira.id)
  await a.keyboard.press('Control+k')
  const search = a.getByLabel('Search all weddings')
  await search.fill('Riya Shah')
  await a
    .getByRole('button', { name: /Riya Shah/ })
    .first()
    .click()
  await show(a, /Riya Shah/)
  await screen('people', 'all', '&view=rooms')
  await a.getByLabel('Search rooms').fill('204')
  await show(a, /Haveli Kesar/)
  await screen('settings')
  await a.getByLabel('Organizer ID', { exact: true }).fill(invited)
  await btn(a, 'Assign organizer').click()
  await show(a, invited)
  assert.deepEqual(
    (await read(reviewer)).list.map((x) => x.id),
    [mira.id],
  )
  await btn(a, 'Remove').click()
  await btn(a, 'Confirm removal').click()
  await a.getByText(invited, { exact: true }).waitFor({ state: 'hidden' })
  assert.equal((await read(reviewer)).list.length, 0)
  await screen('home')
  const box = a.getByLabel('Wedding chat')
  await box.fill('Question for Mira')
  await a.waitForTimeout(800)
  await a.reload()
  await box.waitFor()
  assert.equal(await box.inputValue(), 'Question for Mira')
  await screen('home', 'isha')
  assert.equal(await box.inputValue(), '')
  await screen('home', 'all')
  await box.fill('Show my schedule')
  await btn(a, 'Send message').click()
  const hostAgenda = a.getByRole('region', { name: 'Explore schedule' })
  await hostAgenda.getByRole('button', { name: 'Next event' }).click()
  const [title, couple] = (await hostAgenda.locator('[aria-live] > div').innerText()).split(' · ')
  assert.ok(title && couple)
  await hostAgenda.getByRole('button', { name: 'Open event' }).click()
  await a.locator('input').filter({ visible: true }).first().waitFor()
  assert.ok(await a.getByText(couple, { exact: true }).first().isVisible())
  await show(a, title)
  console.log('PASS portfolio schedule opens the matching wedding and event')
  console.log('PASS gallery, search, rooms, membership and private drafts')
  await screen('pass', 'mira', '&guest=riya')
  await btn(a, 'Create private link').click()
  const href = await a.getByLabel('Private invitation link').inputValue()
  assert(href.startsWith(baseURL + '/guest#'))
  await b.goto(href)
  await btn(b, 'View my day').click()
  assert.equal(b.url(), baseURL + '/guest')
  await show(b, /Your cab was cancelled/)
  await widths(b)
  assert.equal((await guest.request.get('/api/host')).status(), 401)
  await screen('pending')
  await show(a, /cab was cancelled/)
  await widths(a)
  await btn(a, 'Review pickup').click()
  await btn(a, /Approve · ₹350/).click()
  await show(b, /4:15 pm/)
  await btn(b, 'Ask BaraatOS').click()
  await btn(b, 'Do I go to my hotel first?').click()
  await show(b, /Gate 2 at 4:15 pm.*Kesar Bagh by 4:45 pm.*Room 204/)
  await btn(b, 'Close').click()
  await btn(a, 'Review move').click()
  await btn(a, /Approve · ₹38,000/).click()
  await show(b, /Amber Hall/)
  await btn(b, 'Ask BaraatOS').click()
  await b.getByRole('textbox', { name: 'Ask BaraatOS' }).fill('Show my schedule')
  await btn(b, 'Send question').click()
  const guestAgenda = b.getByRole('region', { name: 'Explore schedule' })
  await guestAgenda.getByRole('button', { name: 'Next event' }).click()
  await guestAgenda
    .getByText(/Amber Hall/)
    .first()
    .waitFor()
  await widths(b)
  await guestAgenda.getByRole('button', { name: 'View directions' }).click()
  await btn(b, '3D hall').click()
  await b.locator('canvas').first().waitFor()
  const current = await read()
  assert.deepEqual(others(current), others(initial))
  const w = current.list.find((x) => x.id === mira.id)
  assert.equal(w.budget - w.committed, 2165000)
  assert.ok(
    w.assignments.some((s) => s.guestId === 'riya' && s.hallId === 'amber' && s.table === 12 && s.seat === 4),
  )
  console.log('PASS independent guest exchange, cancellation, approvals, assistant, budget and route')
  await screen('weddings', 'all')
  await btn(a, 'New wedding').click()
  const set = (name, text) => a.locator('input[name="' + name + '"]').fill(text)
  await set('couple', 'Anjali & Rohit')
  await set('city', 'Jaipur')
  await a.locator('input[type=date]').first().fill('2030-05-02')
  await set('budget', '1200000')
  await set('eventName', 'Reception')
  await btn(a, 'Create wedding').click()
  await show(a, 'Anjali & Rohit')
  assert.equal((await read()).list.length, 5)
  assert.deepEqual(problems, [])
  console.log('PASS wedding creation and six responsive breakpoints')
} catch (e) {
  console.error(
    (await a.locator('body').innerText())
      .replaceAll('\n', ' / ')
      .slice(-420)
      .replace(/#[a-f0-9]{64}/g, '#…'),
  )
  throw e
} finally {
  await browser.close()
}
