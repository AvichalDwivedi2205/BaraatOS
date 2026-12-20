import { env } from 'cloudflare:workers'
import { getChatGPTUser } from '@/app/chatgpt-auth'
import { reserveDemo, trial } from '@/server/demo'
import { insert } from '@/server/portfolio'
import { rehearsal } from '@/server/rehearsal'
import { runPlanner } from '@/server/service'

export const dynamic = 'force-dynamic'
const respond = (data: object, status = 200, cookie?: string) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      ...(cookie ? { 'Set-Cookie': cookie } : {}),
    },
  })

export async function POST(req: Request) {
  if (req.headers.get('x-baraat') !== '1' || req.headers.get('sec-fetch-site') === 'cross-site')
    return respond({ error: 'Open the demo from BaraatOS.' }, 403)
  if (await getChatGPTUser()) return respond({ signedIn: true })
  const db = env.DB!
  const existing = await trial(req)
  if (existing) return respond({ ready: true })
  const pass = await reserveDemo(db, new URL(req.url).protocol === 'https:')
  if (!pass) return respond({ error: 'The demo is full. Sign in to use your own workspace.' }, 429)
  try {
    const examples = await rehearsal('rain', runPlanner)
    await db.batch([
      ...examples.map((w) => insert(db, w, pass.owner)),
      db.prepare('INSERT INTO album_sharing(wedding,instant) VALUES(?,1)').bind(examples[0].id),
    ])
    return respond({ ready: true }, 201, pass.cookie)
  } catch {
    await db.prepare('DELETE FROM demo_passes WHERE owner=?').bind(pass.owner).run()
    return respond({ error: 'Could not load the sample weddings. Please try again.' }, 503)
  }
}
