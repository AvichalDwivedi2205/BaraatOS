// Optional remote run uses only the public demo, two temporary workspaces and fictional data.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const baseURL =
  process.env.BARAATOS_DEMO_URL || 'http://127.0.0.1:' + (Number(process.env.STUDIO_PORT || 5249) + 1)
assert.match(baseURL, /^https:\/\/[a-z0-9.-]+\.chatgpt\.site$|^http:\/\/127\.0\.0\.1:\d+$/)
const browser = await chromium.launch({ channel: 'chrome' })
const start = (width) =>
  browser.newContext({ baseURL, viewport: { width, height: 834 }, serviceWorkers: 'block' })
const org = await start(1380),
  other = await start(390),
  guest = await start(390)
const errors = []
async function page(ctx) {
  const p = await ctx.newPage()
  p.setDefaultTimeout(24000)
  p.on('pageerror', (e) => errors.push(e.name))
  return p
}
const btn = (p, name) => p.getByRole('button', { name, exact: true }).first()
async function api(ctx, path, data, status = 200) {
  const res = await ctx.request.fetch(path, {
    method: data ? 'POST' : 'GET',
    data,
    headers: { 'x-baraat': '1' },
  })
  assert.equal(res.status(), status, path.split('?')[0] + ' HTTP ' + res.status())
  assert.match(res.headers()['cache-control'], /no-store/)
  return res.json()
}
async function snap(p, name) {
  await p.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map((image) => image.decode()))
  })
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (process.env.DEMO_SCREENSHOTS)
    await p.screenshot({ path: process.env.DEMO_SCREENSHOTS + '/' + name + '.png', animations: 'disabled' })
}
try {
  const a = await page(org),
    b = await page(other),
    c = await page(guest)
  await api(org, '/api/host?portfolio=1', null, 401)
  const entry = await a.goto('/')
  assert.equal(entry.status(), 200)
  await btn(a, 'Try as organizer').waitFor()
  await snap(a, 'entry')
  await btn(a, 'Try as organizer').click()
  await a.getByRole('heading', { name: 'All weddings', exact: true }).waitFor()
  await snap(a, 'weddings')
  const portfolio = await api(org, '/api/host?portfolio=1')
  const w = portfolio.list.find((x) => x.code === 'mira')
  assert.equal(portfolio.list.length, 4)
  assert.equal(w.guests.length, 120)
  assert.equal(w.budget - w.committed, 3830000)
  assert.deepEqual(w.arrivalAlert, { minutes: 45, cancelled: true })
  assert.equal(w.travelPlans.filter((x) => x.status === 'pending').length, 1)
  assert.equal(w.proposals.filter((x) => x.status === 'pending').length, 1)
  assert.equal(w.history.filter((x) => x.reference).length, 0)
  assert.equal((await api(org, '/api/host/memories?wedding=' + w.id)).instant, true)
  const post = (action, status = 200) =>
    api(org, '/api/host', { wedding: w.id, version: portfolio.versions[w.id], action }, status)
  await post({ type: 'member', userId: 'other' }, 403)
  await post({ type: 'create' }, 403)
  console.log('PASS organizer demo, 4 weddings, 120 guests, budget, access controls')
  await b.goto('/')
  await btn(b, 'Open Riya’s invitation').waitFor()
  await snap(b, 'mobile')
  await btn(b, 'Open Riya’s invitation').click()
  await btn(b, 'View my day').click()
  await btn(b, 'Memories').click()
  await b.getByRole('region', { name: 'Wedding album' }).waitFor()
  await snap(b, 'memories')
  await api(other, '/api/host?id=' + w.id, null, 404)
  await api(other, '/api/host/memories?wedding=' + w.id, null, 403)
  const invite = (await post({ type: 'invite', guestId: 'riya' })).result.invitation
  await c.goto(invite)
  await btn(c, 'View my day').click()
  await btn(c, 'Memories').click()
  await btn(c, 'Add photos').click()
  const form = c.getByRole('dialog').last()
  const caption = 'Riya at the reception'
  await form.locator('input[type=file]').setInputFiles('public/studio/memories/7.jpg')
  await form.getByLabel('Event').selectOption('reception')
  await form.getByLabel('Caption').fill(caption)
  await btn(form, 'Share photos').click()
  await btn(c, 'Open ' + caption).waitFor()
  const album = '/api/host/memories?wedding=' + w.id
  const photo = (await api(org, album)).photos.find((x) => x.caption === caption)
  assert.equal(photo?.status, 'published')
  const asset = await org.request.get(album + '&size=full&id=' + photo.id)
  assert.equal(asset.status(), 200)
  assert.deepEqual([...(await asset.body()).subarray(0, 2)], [255, 216])
  assert.match(asset.headers()['cache-control'], /no-store/)
  await api(org, album, { type: 'delete', id: photo.id })
  assert(!(await api(org, album)).photos.some((x) => x.id === photo.id))
  console.log('PASS guest photo upload, organizer retrieval and deletion')
  await api(guest, '/api/host?portfolio=1', null, 401)
  await post({ type: 'revoke', guestId: 'riya' })
  await api(guest, '/api/guest', null, 401)
  assert.deepEqual(errors, [])
  console.log('PASS guest link, instant album, denied cross-demo access and invitation revocation')
} finally {
  await browser.close()
}
