// Run only against the loopback Studio Worker. Each run uses a fresh synthetic
// organizer, its own sample records and ten separate mobile guest cookie jars.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'

const baseURL = 'http://127.0.0.1:5250'
const winter = process.argv.includes('--winter')
const identity = 'trial-' + randomUUID()
async function host(action, wedding, version) {
  const r = await fetch(baseURL + '/api/host', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Baraat': '1',
      'oai-authenticated-user-id': identity,
      'oai-authenticated-user-email': identity + '@studio.invalid',
    },
    body: JSON.stringify({ action, wedding, version }),
  })
  assert.ok(r.ok, 'Organizer request failed for ' + action.type + ' (' + r.status + ')')
  return r.json()
}
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const samples = []
try {
  for (let i = 0; i < 10; i++) {
    const setup = await host({ type: 'rehearse', scene: winter ? 'winter' : 'travel' })
    const { wedding: w, version } = winter
      ? await host(
          { type: 'travelIncident', kind: 'cab', guestId: 'riya', minutes: 45, limit: 50_000 },
          setup.wedding.id,
          setup.version,
        )
      : setup
    if (winter) assert.equal(w.travelPlans[0].impact.recommendedId, 'cab-1')
    const { result } = await host({ type: 'invite', guestId: 'riya' }, w.id, version)
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    })
    try {
      const page = await ctx.newPage()
      const polls = []
      page.on('response', (r) => {
        if (r.request().method() === 'GET' && r.url().includes('/api/guest?') && r.ok())
          polls.push(performance.now())
      })
      await page.goto(result.invitation, { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: 'View my day' }).click({ timeout: 9000 })
      await page.getByText(/your cab was cancelled/i).waitFor({ state: 'visible', timeout: 5000 })
      const time = page
        .locator('main .moment.car time')
        .filter({ hasText: winter ? /4:20\s*pm/i : /4:15\s*pm/i })
      assert.equal(await time.count(), 0)
      // Cover all phases of the 3-second polling interval. No guest tab
      // changes, refreshes, synthetic events or direct guest reads after this.
      await pause(300 * ((i * 7) % 10))
      const started = performance.now()
      const approved = await host(
        {
          type: 'travelApprove',
          planId: w.travelPlans[0].id,
          optionIds: [winter ? 'cab-1' : 'cab-0'],
          key: randomUUID(),
        },
        w.id,
        version,
      )
      const saved = performance.now()
      assert.equal(approved.wedding.committed - w.committed, winter ? 30000 : 35000)
      await time.waitFor({ state: 'visible', timeout: 9000 })
      const seen = performance.now()
      assert.ok(
        polls.some((p) => p >= started),
        'Expected a successful automatic guest poll',
      )
      const sample = {
        trial: i + 1,
        approvalMs: Math.round(saved - started),
        pollToDisplayMs: Math.round(seen - polls.at(-1)),
        confirmedToVisibleMs: Math.round(seen - saved),
        requestToVisibleMs: Math.round(seen - started),
      }
      samples.push(sample)
      console.log(JSON.stringify(sample))
    } finally {
      await ctx.close()
      await host({ type: 'revoke', guestId: 'riya' }, w.id, version + 1)
    }
  }
} finally {
  await browser.close()
}
const times = samples.map((s) => s.confirmedToVisibleMs).sort((a, b) => a - b)
console.log(
  JSON.stringify({
    n: times.length,
    withinFiveSeconds: times.filter((t) => t <= 5000).length,
    minMs: times[0],
    medianMs: (times[4] + times[5]) / 2,
    maxMs: times[9],
    maxRequestToVisibleMs: Math.max(...samples.map((s) => s.requestToVisibleMs)),
  }),
)
assert.equal(times.filter((t) => t <= 5000).length, 10)
