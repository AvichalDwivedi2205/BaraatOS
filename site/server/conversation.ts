import { env } from 'cloudflare:workers'
import { z } from 'zod'
import { getChatGPTUser } from '@/app/chatgpt-auth'
import { project } from '../lib/guest-view'
import { accessArgs, authorized, unpack, type Row } from './portfolio'
import { askOrganizer } from './organizer-chat'
import { answerGuest } from './concierge'
import { assistantResponse } from './assistant-stream'

const string = z.string().max(400)
const question = string.trim().min(1)
const topic = z.string().regex(/^(?:Wedding|Guests|Travel|Seating|Schedule|Budget|case:[\w-]{1,160})$/)
const previous = z.object({
  owner: string.optional(),
  subject: string.optional(),
  ask: string.optional(),
  pendingAsk: string.optional(),
})
const row = previous.extend({
  ask: string,
  text: z.string().max(64000),
  at: string.optional(),
  versions: z.record(string, z.number().int().nonnegative()).optional(),
  decisions: z
    .array(z.object({ uid: string, title: string, couple: string, due: string.nullish() }))
    .optional(),
  newTicket: z.object({ key: string, id: string.optional() }).optional(),
  choices: z.array(string).optional(),
  choose: z.boolean().optional(),
  action: string.optional(),
  link: string.optional(),
  key: string.optional(),
  id: string.optional(),
  forEvent: string.optional(),
  dependsOn: string.optional(),
  prompt: string.optional(),
  mode: string.optional(),
  impactId: string.optional(),
  view: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('impact'), impactId: string.min(1) }),
      z.object({ kind: z.literal('pending') }),
      z.object({ kind: z.literal('budget') }),
      z.object({ kind: z.literal('schedule'), eventId: string.optional() }),
    ])
    .optional(),
  tools: z
    .array(z.object({ name: string, label: string, status: z.enum(['done', 'error']) }))
    .max(12)
    .optional(),
})
const room = z.object({
  draft: z.string().max(8000).optional(),
  messages: z.array(row).optional(),
  archived: z.array(z.object({ at: string, rows: z.array(row) })).optional(),
})
const body = z.discriminatedUnion('type', [
  z.object({ type: z.literal('save'), wedding: string, weddings: z.array(string).optional(), topic, room }),
  z.object({
    type: z.literal('ask'),
    wedding: string,
    topic,
    text: question,
    previous: previous.nullish(),
  }),
  z.object({
    type: z.literal('guest'),
    wedding: string,
    guestId: string,
    text: question,
    previous: string.nullish(),
  }),
])
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
  })
const invalid = (error: string, status = 422) => json({ error }, status)
function scoped(value: z.infer<typeof room>, ids: Set<string>) {
  const allowed = (r: z.infer<typeof row>) =>
    (!r.owner || ids.has(r.owner)) &&
    (!r.versions || Object.keys(r.versions).every((id) => ids.has(id))) &&
    (!r.choices || r.choices.every((id) => ids.has(id))) &&
    (!r.decisions || r.decisions.every((d) => ids.has(d.uid.split('@')[0])))
  return (
    (!value.messages || value.messages.every(allowed)) &&
    (!value.archived || value.archived.every((a) => a.rows.every(allowed)))
  )
}

export async function conversation(req: Request) {
  try {
    const user = await getChatGPTUser()
    if (!user) return invalid('Sign in to open your conversations.', 401)
    const uid = user.userId
    const read = env.DB!.prepare('SELECT * FROM weddings WHERE ' + authorized + ' ORDER BY rowid')
    const { results: rows } = await read.bind(...accessArgs(uid)).all<Row>()
    const ids = new Set(rows.map((row) => row.id))
    if (req.method === 'GET') {
      const entries = await env
        .DB!.prepare('SELECT scope,topic,data FROM studio_threads WHERE user_id=?')
        .bind(uid)
        .all<{ scope: string; topic: string; data: string }>()
      const rooms: Record<string, Record<string, unknown>> = Object.create(null)
      for (const entry of entries.results) {
        if (entry.scope !== 'all' && !ids.has(entry.scope)) continue
        if (!topic.safeParse(entry.topic).success) continue
        const value = room.safeParse(JSON.parse(entry.data))
        if (value.success && scoped(value.data, ids))
          (rooms[entry.scope] ??= Object.create(null))[entry.topic] = value.data
      }
      return json({ rooms })
    }
    if (
      req.headers.get('sec-fetch-site') === 'cross-site' ||
      !req.headers.get('content-type')?.startsWith('application/json') ||
      req.headers.get('x-baraat') !== '1'
    )
      return invalid('Invalid request.', 403)
    const raw = await req.text()
    if (raw.length > 400000) return invalid('Conversation too long. Start a new chat.', 413)
    const parsed = body.safeParse(JSON.parse(raw))
    if (!parsed.success) return invalid('Check your message and try again.')
    const a = parsed.data
    if (!ids.has(a.wedding) && (a.wedding !== 'all' || a.type === 'guest' || !ids.size))
      return invalid('Wedding unavailable.', 404)
    if (a.type === 'save') {
      // A conversation save never advances the wedding revision or consumes a quote.
      if (!scoped(a.room, ids) || a.weddings?.some((id) => !ids.has(id)))
        return invalid('Your assignments have changed.', 409)
      const scopes = JSON.stringify(a.wedding === 'all' ? [...ids] : [a.wedding])
      const value = JSON.stringify(a.room)
      const result = await env
        .DB!.prepare(
          `INSERT INTO studio_threads(user_id,scope,topic,data)
        SELECT ?,?,?,? WHERE NOT EXISTS (SELECT value FROM json_each(?) EXCEPT
          SELECT id FROM weddings WHERE owner=? OR id IN (SELECT wedding FROM wedding_members WHERE user_id=?))
        ON CONFLICT(user_id,scope,topic) DO UPDATE SET data=excluded.data`,
        )
        .bind(uid, a.wedding, a.topic, value, scopes, uid, uid)
        .run()
      return result.meta.changes ? json({ ok: true }) : invalid('Wedding unavailable.', 404)
    }
    // Capture versions with the records in one snapshot. Subsequent stream
    // checks need only the scoped ids and versions, never another guest list.
    const all = a.wedding === 'all'
    const scopedRows = all ? rows : rows.filter((x) => x.id === a.wedding)
    const list = scopedRows.map(unpack)
    const expected = new Map(scopedRows.map((x) => [x.id, x.version]))
    const query = env
      .DB!.prepare('SELECT id,version FROM weddings WHERE ' + authorized + (all ? '' : ' AND id=?'))
      .bind(...accessArgs(uid), ...(all ? [] : [a.wedding]))
    const current = async () => {
      const { results } = await query.all<Pick<Row, 'id' | 'version'>>()
      if (results.length !== expected.size || results.some((x) => expected.get(x.id) !== x.version))
        return invalid('Your plan changed. Ask again for the latest details.', 409)
    }
    if (a.type === 'guest') {
      const view = project(list[0], a.guestId, 'preview')
      if (!view) return invalid('Invitation unavailable.', 404)
      return await assistantResponse(
        req,
        env,
        (ctx) => answerGuest(view, a.text, a.previous || '', env, ctx),
        current,
      )
    }
    return await assistantResponse(
      req,
      env,
      async (ctx) => ({
        answer: await askOrganizer(list, a.wedding, a.topic, a.text, a.previous || undefined, env, ctx),
      }),
      current,
    )
  } catch (e) {
    if (e instanceof SyntaxError) return invalid('Check your message.')
    return invalid('Conversation unavailable. Please try again.', 503)
  }
}
