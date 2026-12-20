import { env } from 'cloudflare:workers'
import { headers } from 'next/headers'
import { getChatGPTUser } from '@/app/chatgpt-auth'

const lifetime = 6 * 3600
export const isTrial = (id: string) => id.startsWith('demo:')

async function ownerFor(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return 'demo:' + Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function trial(req?: Request) {
  const token = (req?.headers ?? (await headers()))
    .get('cookie')
    ?.match(/(?:^|;\s*)ba_demo=([a-f0-9]{64})(?:;|$)/)?.[1]
  if (!token) return null
  const userId = await ownerFor(token)
  const expires = await env
    .DB!.prepare('SELECT expires FROM demo_passes WHERE owner=? AND expires>?')
    .bind(userId, Date.now())
    .first<number>('expires')
  return expires ? { userId, displayName: 'Avichal', expires } : null
}

// The platform remains the sole source of signed-in organizer identities.
export async function organizer(req?: Request) {
  const user = await getChatGPTUser()
  return user ? { ...user, expires: undefined } : trial(req)
}

export async function reserveDemo(db: D1Database, secure: boolean) {
  const now = Date.now()
  const expired = 'SELECT owner FROM demo_passes WHERE expires <= ? ORDER BY expires LIMIT 12'
  const weddings = 'SELECT id FROM weddings WHERE owner IN (' + expired + ')'
  // Invitation and chat records predate the album's cascading foreign keys.
  // Keep the set of owners identical throughout this transaction.
  await db.batch(
    [
      'DELETE FROM guest_sessions WHERE invitation IN (SELECT id FROM invitations WHERE wedding IN (' +
        weddings +
        '))',
      'DELETE FROM invitations WHERE wedding IN (' + weddings + ')',
      'DELETE FROM studio_threads WHERE user_id IN (' + expired + ')',
      'DELETE FROM weddings WHERE owner IN (' + expired + ')',
      'DELETE FROM demo_passes WHERE owner IN (' + expired + ')',
    ].map((sql) => db.prepare(sql).bind(now)),
  )
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  const owner = await ownerFor(token)
  const result = await db
    .prepare(
      'INSERT INTO demo_passes(owner,expires) SELECT ?,? WHERE (SELECT COUNT(*) FROM demo_passes) < 200',
    )
    .bind(owner, now + lifetime * 1000)
    .run()
  if (!result.meta.changes) return null
  return {
    owner,
    cookie:
      'ba_demo=' +
      token +
      '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
      lifetime +
      (secure ? '; Secure' : ''),
  }
}
