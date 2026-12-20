import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({
  baseURL: 'http://127.0.0.1:5250',
  viewport: { width: 1366, height: 930 },
  extraHTTPHeaders: {
    'oai-authenticated-user-id': randomUUID(),
    'oai-authenticated-user-email': 'local@example.invalid',
  },
})
const a = await ctx.newPage()
a.setDefaultTimeout(6000)
const button = (name) => a.getByRole('button', { name }).first()
const show = (text) => a.getByText(text).first().waitFor()
async function open(scene) {
  const response = await ctx.request.post('/api/host', {
    headers: { 'x-baraat': '1' },
    data: { action: { type: 'rehearse', scene } },
  })
  assert.equal(response.status(), 200)
  const { wedding } = await response.json()
  await a.goto('/organizer?screen=travel&wedding=mira&item=riya')
  await a.getByLabel('Guest', { exact: true }).first().waitFor()
  return wedding
}
try {
  const w = await open('travel')
  await button('Compare rides').click()
  await a.getByLabel('Try alternatives if declined').check()
  await a.getByText('Booking details', { exact: true }).first().click()
  await a.getByLabel('Provider response').selectOption('first')
  await button(/Approve Kesar Cars/).click()
  await show(/RJ 14 PC 2318/)
  const result = await (await ctx.request.get('/api/host?id=' + w.id)).json()
  assert.equal(result.wedding.committed - w.committed, 30000)
  assert.deepEqual(
    result.wedding.travelPlans[0].attempts.map((x) => x.status),
    ['failed', 'confirmed'],
  )
  console.log('PASS approved fallback, single charge')
  for (const [kind, limit] of [
    ['Train', '500'],
    ['Hotel', '9000'],
  ]) {
    const fresh = await open('quiet')
    await a.getByText(kind, { exact: true }).first().click()
    await a.getByLabel('Spending cap (₹)').fill(limit)
    if (kind === 'Train') await a.getByLabel('Travelling from').fill('Durgapura')
    const updated = a.waitForResponse((r) => r.url().endsWith('/api/host') && r.request().method() === 'POST')
    await button('Find a replacement').click()
    const { wedding: next } = await (await updated).json()
    const plan = next.travelPlans[0]
    assert.equal(plan.kind, kind.toLowerCase())
    assert.equal(next.committed, fresh.committed)
    assert.equal(plan.options.length, 3)
    assert.equal(plan.status, 'pending')
    await button(/^Approve /).click()
    await show(/BR-[A-Z0-9]+/)
    const { wedding: done } = await (await ctx.request.get('/api/host?id=' + fresh.id)).json()
    assert.equal(done.travelPlans[0].status, 'committed')
    assert.ok(done.committed > fresh.committed)
    console.log('PASS', kind, 'comparison and approval')
  }
} catch (e) {
  console.error((await a.locator('body').innerText()).split('\n').slice(-24).join(' / '))
  throw e
} finally {
  await browser.close()
}
