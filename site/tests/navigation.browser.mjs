// Run inside site with "node tests/navigation.browser.mjs". Use Playwright's
// Chromium and WebKit browsers, or set CHROME_CHANNEL=chrome for local Chrome.
// The HTML, QR images and bundle all stay in memory. No server or account is needed.
import { strict as assert } from 'node:assert'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'
import { build } from 'esbuild'
import qr from 'qrcode'

const root = fileURLToPath(new URL('../', import.meta.url))
const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from 'react'
      import {createRoot} from 'react-dom/client'
      import Navigation from './components/Navigation'
      import {sampleWedding} from './server/fixtures'
      const sample=sampleWedding()
      const hall=sample.halls.find(h=>h.id==='amber')
      const {table,seat}=sample.guests.find(g=>g.id==='riya').preference
      const assignment={guestId:'riya',seatId:'reception:amber:12:4',eventId:'reception',hallId:hall.id,table,seat,locked:false,revision:2}
      createRoot(document.getElementById('root')).render(
        <Navigation halls={sample.halls} hall={hall} assignment={assignment} mode="seat"/>
      )
    `,
    loader: 'tsx',
    resolveDir: root,
  },
  jsx: 'automatic',
  bundle: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  write: false,
  outfile: 'navigation.js',
})

async function verify(browser, width, webgl) {
  const p = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: 'reduce' })
  p.setDefaultTimeout(10000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route('**/*', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><style>body{margin:auto;padding:20px;max-width:1080px;background:#faf7f0;--serif:Georgia;--sans:Arial}</style><div id="root"></div>',
    }),
  )
  await p.goto('https://navigation.invalid/')
  if (!webgl)
    await p.evaluate(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, attr) {
        return type.startsWith('webgl') ? null : original.call(this, type, attr)
      }
    })
  await p.addStyleTag({ content: outputFiles.find((f) => f.path.endsWith('.css')).text })
  await p.addScriptTag({ content: outputFiles.find((f) => f.path.endsWith('.js')).text })
  const button = (name) => p.getByRole('button', { name, exact: true })
  const fields = p.getByRole('combobox')
  const check = async () => {
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
    const tiny = await p.evaluate(() =>
      Array.from(document.querySelectorAll('button,select'))
        .filter((b) => {
          const r = b.getBoundingClientRect()
          return r.width < 43.98 || r.height < 43.98
        })
        .map((b) => b.innerText),
    )
    assert.deepEqual(tiny, [])
  }
  const guide = p.getByRole('region', { name: 'Walking directions' })
  const before = await guide.innerText()
  if (webgl) {
    await button('Zoom in').waitFor()
    await check()
    const canvas = p.locator('canvas')
    await canvas.focus()
    await canvas.press('ArrowRight')
    await canvas.press('+')
    await button('Top-down').click()
    await button('Reset view').click()
    await button('My seat').click()
    await button('2D plan').click()
  } else await p.getByText(/3D unavailable/).waitFor()
  await check()
  const start = await guide.innerText()
  assert.equal(start, before)
  await p.getByLabel('Hall entrance').selectOption('east')
  const end = await guide.innerText()
  assert.notEqual(start, end)
  assert.ok(start.includes('Table 12 · Seat 4') && end.includes('Table 12 · Seat 4'))
  await button('Venue map').click()
  await check()
  await p.getByRole('checkbox').check()
  assert.match(await guide.innerText(), /ramp/)
  const file = async (data) =>
    p
      .locator('input[type=file]')
      .setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: await qr.toBuffer(data) })
  await file('https://not-allowed.invalid')
  await p.getByText(/doesn’t match/).waitFor()
  await file('east-amber')
  await p.getByText(/Start set to Amber Hall/).waitFor()
  assert.equal(await fields.first().inputValue(), 'east-amber')
  await button('Find my seat').click()
  assert.equal(await p.getByLabel('Hall entrance').inputValue(), 'east')
  await check()
  assert.deepEqual(errors, [])
  await p.close()
  console.log(browser.browserType().name(), width, webgl ? 'WebGL' : '2D fallback', 'passed')
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(
    engine === chromium && process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {},
  )
  try {
    const sizes =
      engine === chromium
        ? [
            [360, false],
            [390, true],
            [1440, true],
          ]
        : [
            [360, false],
            [390, true],
          ]
    for (const [width, webgl] of sizes) await verify(browser, width, webgl)
  } finally {
    await browser.close()
  }
}
