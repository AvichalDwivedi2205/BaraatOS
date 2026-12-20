// Isolated rehearsal. Never run this local identity adapter as an internet-facing proxy.
import { createServer, request } from 'node:http'
import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const host = '127.0.0.1',
  port = Number(process.env.STUDIO_PORT || 5249),
  worker = port + 1,
  aiPort = Number(process.env.STUDIO_ASSISTANT_PORT || 8101)
if (![port, worker, aiPort].every((n) => Number.isInteger(n) && n > 1024 && n <= 65535))
  throw Error('Invalid local port.')
const sandbox = port === 5249 ? '.wrangler/studio' : '.wrangler/studio-' + port
const base = 'http://' + host + ':' + worker
const runtime = ['--import', './scripts/sites-env.mjs', './node_modules/wrangler/bin/wrangler.js']
const params = ['--local', '--config', 'dist/server/wrangler.json', '--persist-to', sandbox]
if (!existsSync('dist/server/wrangler.json')) throw Error('Run npm run build before starting the rehearsal.')
const tables = execFileSync(
  process.execPath,
  [
    ...runtime,
    'd1',
    'execute',
    'DB',
    ...params,
    '--json',
    '--command',
    "SELECT name FROM sqlite_master WHERE type='table'",
  ],
  { encoding: 'utf8' },
)
for (const [name, file] of [
  ['weddings', '0000_nifty_hardball'],
  ['studio_threads', '0001_studio'],
  ['album_photos', '0002_memories'],
  ['album_sharing', '0003_album_sharing'],
  ['demo_passes', '0004_demo_passes'],
]) {
  if (!tables.includes('"' + name + '"'))
    execFileSync(process.execPath, [
      ...runtime,
      'd1',
      'execute',
      'DB',
      ...params,
      '--file',
      'drizzle/' + file + '.sql',
    ])
}
const children = []
const vars = process.cwd() + '/' + sandbox + '/.dev.vars.' + process.pid
const live = process.argv.includes('--vertex')
const album = process.env.STUDIO_ALBUM_CONFIG
const secrets = []
if (album) {
  const config = JSON.parse(readFileSync(album, 'utf8'))
  for (const name of [
    'ALBUM_WEDDING',
    'ALBUM_BUCKET',
    'ALBUM_REGION',
    'ALBUM_ACCESS_KEY_ID',
    'ALBUM_SECRET_ACCESS_KEY',
    'ALBUM_SESSION_TOKEN',
    'ALBUM_SIGNED_SLOT',
  ]) {
    const value = config[name]
    if (value == null) continue
    if (typeof value !== 'string' || /['\r\n]/.test(value)) throw Error('Invalid album configuration.')
    secrets.push(name + "='" + value + "'")
  }
  if (!secrets.length) throw Error('Empty album configuration.')
}
function stop() {
  for (const child of children) child.kill()
  if (existsSync(vars)) unlinkSync(vars)
  process.exit()
}
function start(cmd, args, options = {}) {
  const child = spawn(cmd, args, { stdio: 'inherit', ...options })
  children.push(child)
  child.on('exit', stop)
}
if (live) {
  const token = randomBytes(32).toString('hex')
  const project =
    process.env.GOOGLE_CLOUD_PROJECT ||
    execFileSync('gcloud', ['config', 'get-value', 'project'], {
      encoding: 'utf8',
    }).trim()
  secrets.push('ASSISTANT_URL=http://127.0.0.1:' + aiPort, 'ASSISTANT_TOKEN=' + token)
  start(
    '.venv/bin/python',
    ['-m', 'uvicorn', 'app:app', '--host', host, '--port', String(aiPort), '--no-access-log'],
    {
      cwd: '../planner',
      env: {
        ...process.env,
        GOOGLE_CLOUD_PROJECT: project,
        ASSISTANT_TOKEN: token,
        AWS_EC2_METADATA_DISABLED: 'true',
      },
    },
  )
}
if (secrets.length) writeFileSync(vars, secrets.join('\n') + '\n', { mode: 0o600, flag: 'wx' })
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
start(process.execPath, [
  ...runtime,
  'dev',
  ...params,
  '--ip',
  host,
  '--port',
  String(worker),
  '--inspector-port',
  '0',
  '--log-level',
  'error',
  ...(secrets.length ? ['--env-file', vars] : []),
])
const identity = {
  'oai-authenticated-user-id': process.env.STUDIO_LOCAL_PROFILE || 'winter-rehearsal',
  'oai-authenticated-user-email': 'organizer@studio.invalid',
  'oai-authenticated-user-full-name': 'Avichal',
  'oai-authenticated-user-full-name-encoding': 'percent-encoded-utf-8',
}
for (let i = 0; i < 80; i++) {
  const r = await fetch(base + '/api/host?portfolio=1', {
    headers: identity,
  }).catch(() => null)
  if (r?.ok) {
    if (!(await r.json()).list.length) {
      const seed = await fetch(base + '/api/host', {
        method: 'POST',
        headers: {
          ...identity,
          'content-type': 'application/json',
          'x-baraat': '1',
        },
        body: JSON.stringify({ action: { type: 'rehearse', scene: 'rain' } }),
      })
      if (!seed.ok) throw Error('Unable to load the rehearsal ' + seed.status)
    }
    break
  }
  if (i === 79) stop()
  await wait(250)
}
// Mirror the Sites sign-in boundary locally. A fresh invitation window never
// receives organizer credentials. Only an explicit local organizer navigation
// starts a demo session and untrusted identity headers are always discarded.
const ticket = randomBytes(24).toString('hex')
createServer((req, res) => {
  const addr = host + ':' + port
  if (
    req.headers.host !== addr ||
    (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] !== 'navigate') ||
    (req.headers.origin && req.headers.origin !== 'http://' + addr) ||
    !/^\/(?!\/)/.test(req.url)
  ) {
    res
      .writeHead(403, {
        'content-type': 'application/json',
        'cache-control': 'private, no-store',
        'referrer-policy': 'no-referrer',
      })
      .end(JSON.stringify({ error: 'Invalid request.' }))
    return
  }
  const headers = Object.fromEntries(
    Object.entries(req.headers).filter(([k]) => !k.startsWith('oai-') && k !== 'connection'),
  )
  const path = new URL(req.url, 'http://' + addr).pathname
  const cookies = (req.headers.cookie || '').split(';').map((x) => x.trim())
  const signed = cookies.includes('studio_local=' + ticket)
  const guestOnly = cookies.includes('studio_guest_only=1')
  const entering =
    req.method === 'GET' &&
    ['/organizer', '/signin-with-chatgpt'].includes(path) &&
    req.headers['sec-fetch-mode'] === 'navigate' &&
    !guestOnly
  if (path === '/guest' && !signed)
    res.setHeader('Set-Cookie', 'studio_guest_only=1; HttpOnly; SameSite=Lax; Path=/')
  if (entering && !signed)
    res.setHeader('Set-Cookie', 'studio_local=' + ticket + '; HttpOnly; SameSite=Lax; Path=/')
  if (path === '/signin-with-chatgpt') {
    res.writeHead(302, { Location: guestOnly ? '/guest' : '/organizer' }).end()
    return
  }
  if ((signed || entering) && path !== '/guest' && path !== '/api/guest' && !path.startsWith('/api/guest/'))
    Object.assign(headers, identity)
  if (headers.cookie) headers.cookie = cookies.filter((x) => !x.startsWith('studio_')).join('; ')
  const forward = request(
    {
      method: req.method,
      hostname: host,
      port: worker,
      path: req.url,
      headers,
    },
    (r) => {
      res.writeHead(r.statusCode, r.headers)
      r.pipe(res)
    },
  )
  forward.on('error', () => res.writeHead(502).end())
  req.pipe(forward)
}).listen(port, host, () =>
  console.log('Studio ready on http://' + host + ':' + port + '/organizer?screen=weddings&wedding=all'),
)
