// Exercise the built local Worker with an isolated portfolio and invitation cookies.
import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import assert from 'node:assert/strict'

const port = Number(process.env.STUDIO_PORT || 5249)
assert(Number.isInteger(port) && port > 1024 && port < 65535)
const baseURL = 'http://127.0.0.1:' + (port + 1)
const browser = await chromium.launch({ channel: 'chrome' })
const profile = () =>
  browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 1020 },
    extraHTTPHeaders: {
      'oai-authenticated-user-id': randomUUID(),
      'oai-authenticated-user-full-name': 'Avichal',
      'oai-authenticated-user-full-name-encoding': 'percent-encoded-utf-8',
      'oai-authenticated-user-email': 'test@example.invalid',
    },
  })
const guest = () =>
  browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const host = await profile(),
  other = await profile(),
  riya = await guest(),
  mate = await guest(),
  outsider = await guest()
const a = await host.newPage(),
  b = await riya.newPage(),
  c = await mate.newPage()
const errors = []
for (const page of [a, b, c]) {
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.name))
}
async function request(ctx, path, data, status = 200) {
  const r = await ctx.request
    .fetch(path, {
      method: data ? 'POST' : 'GET',
      data: data ?? undefined,
      headers: { 'x-baraat': '1' },
    })
    .catch(() => {
      throw Error('Local API request failed for ' + path.split('?')[0])
    })
  assert.equal(r.status(), status, path.split('?')[0] + ' returned ' + r.status())
  assert.match(r.headers()['cache-control'], /no-store/)
  return r.json()
}
const btn = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first()
const gallery = (page) => page.getByRole('region', { name: 'Wedding album' })
const dialog = (page) => page.getByRole('dialog')
const close = (page) => btn(dialog(page), 'Close photo dialog').click()
const snap = async (page, name) => {
  if (!process.env.ALBUM_QA_DIR) return
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      [...document.querySelectorAll('article img')].map((el) => {
        el.loading = 'eager'
        return el.decode()
      }),
    )
  })
  await page.screenshot({ path: process.env.ALBUM_QA_DIR + '/' + name + '.png', animations: 'disabled' })
}
async function responsive(page) {
  const previous = page.viewportSize()
  for (const width of [320, 360, 390, 480, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    const ok = await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const chips = [...document.querySelectorAll('[aria-label=Collections] button')]
      return (
        document.documentElement.scrollWidth <= innerWidth &&
        chips.length >= 5 &&
        chips.every((el) => el.scrollWidth <= el.clientWidth + 1)
      )
    })
    assert.ok(ok, 'Overflow or overlapping controls at ' + width)
  }
  await page.setViewportSize(previous)
}
try {
  const { wedding: w } = await request(host, '/api/host', { action: { type: 'rehearse', scene: 'rain' } })
  const portfolio = () => request(host, '/api/host?portfolio=1')
  const before = await portfolio(),
    second = before.list.find((x) => x.id !== w.id)
  const post = async (action, id = w.id) =>
    request(host, '/api/host', { wedding: id, version: (await portfolio()).versions[id], action })
  const invite = async (guestId, id) => (await post({ type: 'invite', guestId }, id)).result.invitation
  const open = async (page, guestId) => {
    await page.goto(await invite(guestId))
    await btn(page, 'View my day').click()
    await btn(page, 'Memories').click()
    await gallery(page).waitFor()
    const { view } = await request(page.context(), '/api/guest')
    return '/api/guest/memories?invitationKey=' + view.invitationKey
  }
  const url = await open(b, 'riya'),
    reader = await open(c, 'guest-001')
  const foreign = await invite(second.guests[0].id, second.id)
  await request(outsider, '/api/guest', { token: foreign.split('#')[1] })
  const otherUrl =
    '/api/guest/memories?invitationKey=' + (await request(outsider, '/api/guest')).view.invitationKey
  const admin = '/api/host/memories?wedding=' + w.id
  await request(other, admin, null, 403)
  await request(mate, url, null, 403)
  await request(riya, url + '&wedding=' + second.id, null, 403)
  assert.equal((await request(outsider, otherUrl)).photos.length, 0)
  const version = (await portfolio()).versions[w.id]
  assert.equal(await gallery(b).locator('article').count(), 9)
  await a.goto('/organizer?wedding=mira&screen=memories')
  await gallery(a).waitFor()
  await snap(a, 'desktop')
  await btn(a, 'Edit couple names').click()
  await dialog(a).getByLabel('Bride’s display name').fill('Mira Rao')
  await btn(dialog(a), 'Save names').click()
  await dialog(a).waitFor({ state: 'hidden' })
  await request(mate, reader, { type: 'couple', bride: 'Fake', groom: '' }, 403)
  assert.equal((await request(mate, reader)).roles.bride, 'Mira Rao')
  await a.getByLabel('Filter by name').selectOption({ label: 'Mira Rao' })
  assert.equal(await gallery(a).locator('article').count(), 5)
  await btn(a, 'Clear filters').click()
  await snap(b, 'mobile')
  await responsive(a)
  await responsive(b)
  console.log('PASS album at seven widths, isolated organizer and invite scopes')
  const caption = 'First dance in Amber Hall'
  const photo = (page) => btn(page, 'Open ' + caption)
  await btn(b, 'Add photos').click()
  const form = dialog(b)
  await form.locator('input[type=file]').setInputFiles('public/studio/memories/7.jpg')
  await form.getByLabel('Event').selectOption('reception')
  await form.getByLabel('Caption').fill(caption)
  for (const name of ['Bride', 'Groom']) await form.getByLabel(name).check()
  await snap(b, 'composer')
  await btn(form, 'Send for approval').click()
  await photo(b).waitFor()
  const entry = (await request(riya, url)).photos.find((x) => x.caption === caption)
  assert.equal(entry.status, 'pending')
  const { id } = entry
  const asset = async (ctx, path, code) => {
    const r = await ctx.request.get(path + '&size=full&id=' + id)
    assert.equal(r.status(), code)
    assert.match(r.headers()['cache-control'], /no-store/)
    if (code === 200) assert.deepEqual([...(await r.body()).subarray(0, 2)], [255, 216])
  }
  await asset(riya, url, 200)
  await asset(mate, reader, 404)
  assert(!(await request(mate, reader)).photos.some((x) => x.id === id))
  await request(riya, url, { type: 'approve', id }, 403)
  await request(riya, url, { type: 'tag', id, on: true }, 403)
  await request(host, admin + '&preview=riya', { type: 'approve', id }, 403)
  assert.equal((await request(host, admin)).instant, false)
  const instant = { type: 'sharing', instant: true }
  await request(mate, reader, instant, 403)
  await request(other, admin, instant, 403)
  const directUpload = () =>
    riya.request.post(url, {
      data: file,
      headers: {
        'content-type': 'image/jpeg',
        'x-baraat': '1',
        'x-photo-sharing': 'instant',
        'x-photo': encodeURIComponent(
          JSON.stringify({ event: 'reception', caption: 'Under the stars', bride: false, groom: false }),
        ),
      },
    })
  const file = await readFile('public/studio/memories/5.jpg')
  assert.equal((await directUpload()).status(), 409)
  const switchSharing = a.getByRole('checkbox', { name: /Instant sharing/ })
  await btn(b, 'Add photos').click()
  await switchSharing.click()
  await a.getByText(/New photos go directly/).waitFor()
  assert.equal((await request(host, admin)).instant, true)
  assert.equal((await request(outsider, otherUrl)).instant, false)
  await asset(mate, reader, 404)
  await b.bringToFront()
  const refresh = b.waitForResponse(
    (r) => r.url().includes('/api/guest/memories?') && !r.url().includes('&id='),
  )
  await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  assert.equal((await (await refresh).json()).instant, true)
  await btn(form, 'Send for approval').waitFor()
  await close(b)
  await btn(b, 'Add photos').click()
  await btn(form, 'Share photos').waitFor()
  await close(b)
  const direct = await directUpload()
  assert.equal(direct.status(), 201)
  const shared = await direct.json()
  assert.equal(shared.status, 'published')
  assert((await request(mate, reader)).photos.some((p) => p.id === shared.id))
  assert.equal((await outsider.request.get(otherUrl + '&id=' + shared.id)).status(), 404)
  await switchSharing.click()
  await a.getByText(/Review new guest photos/).waitFor()
  assert.equal((await directUpload()).status(), 409)
  await request(riya, url, { type: 'delete', id: shared.id })
  console.log('PASS instant sharing restricted to host, wedding, new uploads and invited guests')
  await a.reload()
  await btn(a, /photo needs your approval/).click()
  await photo(a).click()
  await dialog(a)
    .locator('img')
    .evaluate((img) => img.decode())
  await btn(dialog(a), 'Approve photo').click()
  await dialog(a).waitFor({ state: 'hidden' })
  await asset(mate, reader, 200)
  await asset(outsider, otherUrl, 404)
  await request(mate, reader, { type: 'delete', id }, 403)
  await request(mate, reader, { type: 'tag', id, on: true, name: 'Someone Else' }, 422)
  console.log('PASS upload, organizer review, private JPEG bytes and cross-wedding denial')
  await btn(c, 'Today').click()
  await btn(c, 'Memories').click()
  await photo(c).click()
  const viewer = dialog(c)
  await viewer.locator('img').evaluate((img) => img.decode())
  await btn(viewer, 'Tag myself').click()
  await btn(viewer, 'Remove my tag').waitFor()
  await btn(viewer, 'Like ' + caption).click()
  await btn(viewer, 'Unlike ' + caption).waitFor()
  const downloaded = c.waitForEvent('download')
  await btn(viewer, 'Download').click()
  assert.match((await downloaded).suggestedFilename(), /\.jpg$/)
  await close(c)
  const collection = (name) => btn(gallery(c), new RegExp('^' + name + '( |$)'))
  const count = () => gallery(c).locator('article').count()
  await collection('Photos of me').click()
  assert.equal(await count(), 1)
  await collection('My uploads').click()
  assert.equal(await count(), 0)
  for (const k of ['Favourites', 'Bride', 'Groom', 'Together', 'All photos']) {
    await collection(k).click()
    await photo(c).waitFor()
  }
  await c.getByLabel('Sort photos').selectOption('popular')
  assert.equal(await gallery(c).locator('article strong').first().innerText(), caption)
  await c.getByLabel('Filter by name').selectOption({ label: 'Aarav Mehta' })
  await c.getByLabel('Filter by event').selectOption('reception')
  assert.equal(await count(), 1)
  await snap(c, 'person')
  await btn(c, 'Clear filters').click()
  await c.getByRole('searchbox').fill('aarav mehta')
  assert.equal(await count(), 1)
  await photo(c).click()
  await btn(viewer, 'Remove my tag').click()
  await btn(viewer, 'Tag myself').waitFor()
  assert.equal(await count(), 0)
  assert.deepEqual((await request(riya, url)).photos.find((p) => p.id === id).names, [])
  console.log(
    'PASS opt-in tagging, withdrawal, exact name and event filters, collections, favourites and download',
  )
  await photo(a).click()
  await btn(dialog(a), 'Set cover').click()
  await dialog(a).waitFor({ state: 'hidden' })
  assert.equal((await request(host, admin)).photos.filter((p) => p.cover)[0].id, id)
  const zipped = a.waitForEvent('download')
  await btn(a, 'Download album').click()
  const result = await zipped
  assert.equal(Object.keys(unzipSync(await readFile(await result.path()))).length, 10)
  assert.equal((await portfolio()).versions[w.id], version)
  await post({
    type: 'guest',
    guest: { ...w.guests.find((g) => g.id === 'guest-001'), eventIds: ['ceremony'] },
  })
  await asset(mate, reader, 404)
  const restricted = await request(mate, reader)
  assert.deepEqual(
    restricted.events.map((e) => e.id),
    ['ceremony'],
  )
  assert(restricted.photos.every((p) => p.event === 'ceremony'))
  const outsideEvent = await mate.request.post(reader, {
    data: await readFile('public/studio/memories/1.jpg'),
    headers: {
      'content-type': 'image/jpeg',
      'x-baraat': '1',
      'x-photo': encodeURIComponent(
        JSON.stringify({ event: 'reception', caption: '', bride: false, groom: false }),
      ),
    },
  })
  assert.equal(outsideEvent.status(), 403)
  await post({ type: 'revoke', guestId: 'guest-001' })
  await asset(mate, reader, 403)
  await request(mate, reader, null, 403)
  await photo(b).click()
  await btn(form, 'Remove').click()
  await btn(form, 'Remove photo').click()
  await form.waitFor({ state: 'hidden' })
  await asset(riya, url, 404)
  await asset(host, admin, 404)
  await btn(a, 'Add photos').click()
  const upload = dialog(a)
  await upload
    .locator('input[type=file]')
    .setInputFiles(['public/studio/memories/4.jpg', 'public/studio/memories/5.jpg'])
  await upload.getByLabel('Caption').fill('A new morning')
  await btn(upload, 'Publish photos').click()
  await upload.waitFor({ state: 'hidden' })
  const batch = (await request(riya, url)).photos.filter((p) => p.caption === 'A new morning')
  assert.equal(batch.length, 2)
  assert(batch.every((p) => p.status === 'published' && !p.mine))
  for (const item of batch) await request(host, admin, { type: 'delete', id: item.id })
  assert.deepEqual(errors, [])
  console.log('PASS ceremony-only invitation, denied reception upload and batch publishing')
  console.log('PASS cover, organizer ZIP, stable planning version, revoked session and owner deletion')
} finally {
  await browser.close()
}
