import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const url = 'http://127.0.0.1:5249'
const browser = await chromium.launch({ channel: 'chrome' })
const host = await browser.newContext({ baseURL: url })
const guest = await browser.newContext({ baseURL: url, viewport: { width: 390, height: 844 } })
const owner = await browser.newContext({
  baseURL: 'http://127.0.0.1:5250',
  extraHTTPHeaders: {
    'oai-authenticated-user-id': randomUUID(),
    'oai-authenticated-user-email': 'local@studio.invalid',
  },
})
const post = async (data) =>
  (await owner.request.post('/api/host', { data, headers: { 'X-Baraat': '1' } })).json()
try {
  const a = await host.newPage()
  const b = await guest.newPage()
  a.setDefaultTimeout(8000)
  b.setDefaultTimeout(8000)
  assert.equal((await host.request.get('/api/host')).status(), 401)
  await a.goto('/organizer?screen=weddings&wedding=all')
  await a.getByRole('heading', { name: 'All weddings' }).waitFor()
  const initial = await (await host.request.get('/api/host?portfolio=1')).json()
  assert.ok(initial.list.length)
  console.log('PASS local organizer launch with', initial.list.length, 'assigned weddings')
  const { wedding: w, version } = await post({ action: { type: 'rehearse', scene: 'several' } })
  const { result } = await post({ wedding: w.id, version, action: { type: 'invite', guestId: 'riya' } })
  await b.goto(result.invitation)
  await b.getByRole('button', { name: 'View my day' }).click()
  await b
    .getByText(/Your cab was cancelled/)
    .first()
    .waitFor()
  assert.equal((await guest.request.get('/api/host?portfolio=1')).status(), 401)
  assert.equal((await guest.request.get('/api/studio')).status(), 401)
  await b.goto('/organizer')
  await b.waitForURL('**/guest')
  assert.equal((await guest.request.get('/api/host')).status(), 401)
  await post({ wedding: w.id, version, action: { type: 'revoke', guestId: 'riya' } })
  assert.equal((await guest.request.get('/api/guest')).status(), 401)
  console.log('PASS guest-only launch, no organizer access, revoked link')
} finally {
  await browser.close()
}
