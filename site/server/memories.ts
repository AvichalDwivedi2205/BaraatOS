import { env } from 'cloudflare:workers'
import { z } from 'zod'
import { getChatGPTUser } from '@/app/chatgpt-auth'
import type { Album, Photo } from '../lib/memories'
import { authorized, accessArgs, unpack, type Row } from './portfolio'
import { invitationSession } from './store'
import { develop, maxUpload } from './photoCodec'
import { photoStore, type AlbumConfig } from './photoStore'

const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
}
const json = (data: unknown, status = 200) => Response.json(data, { headers, status })
const error = (message: string, status = 422) => json({ error: message }, status)
const denied = () => error('This invitation or album is no longer available.', 403)
const missing = () => error('This photo is unavailable.', 404)
const details = z
  .object({
    event: z.string().min(1).max(160),
    caption: z
      .string()
      .trim()
      .max(120)
      .refine((s) => !/[\u0000-\u001f]/.test(s)),
    bride: z.boolean(),
    groom: z.boolean(),
  })
  .strict()
const displayName = z
  .string()
  .trim()
  .max(60)
  .regex(/^[\p{L}\p{M} .’'-]*$/u)
const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sharing'), instant: z.boolean() }).strict(),
  z.object({ type: z.literal('couple'), bride: displayName, groom: displayName }).strict(),
  z.object({ type: z.enum(['approve', 'cover', 'delete']), id: z.string() }).strict(),
  z.object({ type: z.enum(['like', 'tag']), id: z.string(), on: z.boolean() }).strict(),
  z.object({ type: z.literal('edit'), id: z.string(), details }).strict(),
])
type Entry = {
  id: string
  owner: string
  event: string
  caption: string
  bride: number
  groom: number
  created: number
  cover: number
  status: Photo['status'] | 'removed'
  storage: 's3' | 'local' | 'sample'
}
type Mark = { photo: string; actor: string; tag: string | null; liked: number }
const db = () => env.DB!
const prepare = (sql: string, ...params: unknown[]) =>
  db()
    .prepare(sql)
    .bind(...params)
// A guest must opt in at upload time and the host must still allow it at publication.
// Changes to the album policy never publish an existing private submission.
const instantForWedding = 'EXISTS (SELECT 1 FROM album_sharing WHERE wedding=? AND instant=1)'
const publishPhoto = `UPDATE album_photos SET status=CASE
  WHEN owner LIKE 'h:%' OR (instant=1 AND ${instantForWedding}) THEN 'published'
  ELSE 'pending' END WHERE wedding=? AND id=? AND status='processing' AND `

const example = [
  ['Golden hour', 1, 1, 'ceremony'],
  ['Mira at the jharokha', 1, 0, 'ceremony'],
  ['Arjun arrives', 0, 1, 'ceremony'],
  ['Jasmine and mehndi', 1, 0, 'ceremony'],
  ['Under the marigolds', 1, 1, 'ceremony'],
  ['The girls are here', 0, 0, 'ceremony'],
  ['One more dance', 1, 1, 'reception'],
  ['Dinner under the lights', 0, 0, 'reception'],
  ['A shower of petals', 0, 1, 'ceremony'],
] as const

// The public example files contain only fictional people. Never use this path for uploads.
async function seed(wedding: string) {
  if (
    await prepare("SELECT 1 FROM album_photos WHERE wedding=? AND storage='sample' LIMIT 1", wedding).first()
  )
    return
  const values = example.map((_, i) => "(?,?,?,?,?,?,?,?,'published','sample'," + (i === 0 ? 1 : 0) + ')')
  const params = example.flatMap(([caption, bride, groom, event], i) => [
    wedding,
    'sample-' + (i + 1),
    i === 7 ? 'g:riya' : 'sample',
    event,
    caption,
    bride,
    groom,
    Date.UTC(2026, 11, 20, 0) + [122, 100, 70, 42, 132, 85, 310, 280, 80][i] * 60000,
  ])
  await db().batch([
    prepare(
      'INSERT OR IGNORE INTO album_photos (wedding,id,owner,event,caption,bride,groom,created,status,storage,cover) VALUES ' +
        values.join(','),
      ...params,
    ),
    prepare(
      "INSERT OR IGNORE INTO album_marks (wedding,photo,actor,tag) VALUES (?,'sample-6','g:riya','Riya Shah')",
      wedding,
    ),
  ])
}

async function access(req: Request, scope: 'host' | 'guest') {
  const params = new URL(req.url).searchParams
  if (scope === 'guest') {
    if (!params.has('invitationKey') || params.has('wedding')) return
    const auth = await invitationSession(req)
    if (!auth) return
    const { row, session } = auth
    const w = unpack(row),
      guest = w.guests.find((g) => g.id === row.guest)
    if (!guest || guest.rsvp === 'declining') return
    return {
      w,
      guest,
      actor: 'g:' + guest.id,
      guard: `EXISTS(SELECT 1 FROM weddings w JOIN invitations i ON i.wedding=w.id JOIN guest_sessions s ON s.invitation=i.id WHERE w.id=? AND w.version=? AND s.id=? AND i.revoked=0 AND min(s.expires,i.expires)>?)`,
      bind: () => [row.id, row.version, session, Date.now()],
    }
  }
  const user = await getChatGPTUser()
  const id = params.get('wedding')
  if (!id || !user) return
  const row = await prepare(
    'SELECT * FROM weddings WHERE id=? AND ' + authorized,
    id,
    ...accessArgs(user.userId),
  ).first<Row>()
  if (!row) return
  const w = unpack(row)
  const preview = params.get('preview')
  const guest = preview ? w.guests.find((g) => g.id === preview) : undefined
  if (preview && (!guest || guest.rsvp === 'declining' || req.method !== 'GET')) return
  return {
    w,
    guest,
    actor: 'h:' + user.userId,
    guard: 'EXISTS(SELECT 1 FROM weddings WHERE id=? AND version=? AND ' + authorized + ')',
    bind: () => [row.id, row.version, ...accessArgs(user.userId)],
  }
}

async function body(req: Request, limit: number) {
  const reader = req.body?.getReader()
  if (!reader || Number(req.headers.get('content-length')) > limit) return null
  const chunks: Uint8Array[] = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

export async function memories(req: Request, scope: 'host' | 'guest') {
  try {
    if (
      req.headers.get('sec-fetch-site') === 'cross-site' ||
      (req.method === 'POST' && req.headers.get('x-baraat') !== '1')
    )
      return denied()
    const a = await access(req, scope)
    if (!a) return denied()
    const { w, actor, guest, guard, bind } = a,
      host = scope === 'host' && !guest
    const events = w.events
      .filter((e) => !guest || guest.eventIds.includes(e.id))
      .sort((a, b) => a.start.localeCompare(b.start))
    const inScope = (id: string) => events.some((e) => e.id === id)
    const params = new URL(req.url).searchParams
    const visible = (p: Entry) =>
      inScope(p.event) &&
      p.status !== 'removed' &&
      (host || (scope === 'guest' && p.owner === actor) || p.status === 'published')
    const find = (id: string) =>
      prepare('SELECT * FROM album_photos WHERE wedding=? AND id=?', w.id, id).first<Entry>()
    const stillAllowed = async () => !!(await prepare('SELECT 1 WHERE ' + guard, ...bind()).first())
    const store = () => photoStore(env as AlbumConfig, w.id)
    if (req.method === 'GET') {
      const id = params.get('id')
      if (id) {
        const p = await find(id)
        if (!p || !visible(p) || p.storage === 'sample' || !['pending', 'published'].includes(p.status))
          return missing()
        const variant = params.get('size') === 'full' ? 'full' : 'thumb'
        let data: ArrayBuffer | null = null
        if (p.storage === 's3') {
          const r = await store()?.send(id, variant, 'GET')
          if (r?.ok) data = await r.arrayBuffer()
        } else {
          const bytes = await prepare(
            'SELECT data FROM album_images WHERE wedding=? AND photo=? AND variant=?',
            w.id,
            id,
            variant,
          ).first<number[] | ArrayBuffer>('data')
          if (bytes) data = Array.isArray(bytes) ? new Uint8Array(bytes).buffer : bytes
        }
        if (!data || !(await stillAllowed())) return missing()
        const latest = await find(id)
        if (!latest || !visible(latest)) return missing()
        return new Response(data, { headers: { ...headers, 'Content-Type': 'image/jpeg' } })
      }
      const demo = w.demo && w.code === 'mira'
      if (demo) await seed(w.id)
      const rows = (
        await prepare(
          "SELECT * FROM album_photos WHERE wedding=? AND status!='removed' ORDER BY created DESC",
          w.id,
        ).all<Entry>()
      ).results.filter(visible)
      for (const p of rows.filter((p) => p.status === 'processing').slice(0, 4)) {
        const r = await store()?.send(p.id, 'thumb', 'GET')
        if (r) await r.body?.cancel()
        if (!r?.ok && Date.now() - p.created < 300000) continue
        const changed = r?.ok
          ? await prepare(publishPhoto + guard + ' RETURNING status', w.id, w.id, p.id, ...bind()).first<
              Entry['status']
            >('status')
          : await prepare(
              "UPDATE album_photos SET status='failed' WHERE wedding=? AND id=? AND status='processing' AND " +
                guard +
                ' RETURNING status',
              w.id,
              p.id,
              ...bind(),
            ).first<Entry['status']>('status')
        if (changed) p.status = changed
      }
      const marks = (await prepare('SELECT * FROM album_marks WHERE wedding=?', w.id).all<Mark>()).results
      const guests = new Map(w.guests.map((g) => ['g:' + g.id, g]))
      const photos: Photo[] = rows.map((p) => {
        const m = marks.filter((x) => x.photo === p.id)
        const names = m
          .flatMap((x) => {
            const g = guests.get(x.actor)
            return x.tag && g?.name === x.tag && g.rsvp !== 'declining' && g.eventIds.includes(p.event)
              ? [x.tag]
              : []
          })
          .sort((a, b) => a.localeCompare(b))
        return {
          id: p.id,
          event: p.event,
          caption: p.caption,
          bride: !!p.bride,
          groom: !!p.groom,
          created: p.created,
          status: p.status as Photo['status'],
          cover: !!p.cover,
          liked: m.some((x) => x.actor === actor && x.liked),
          likes: m.filter((x) => x.liked).length,
          tagged: !!guest && m.some((x) => x.actor === actor && x.tag === guest.name),
          names,
          mine: p.owner === actor,
          sample: p.storage === 'sample' ? Number(p.id.slice(7)) : undefined,
        }
      })
      const roles = await prepare('SELECT bride,groom FROM album_couple WHERE wedding=?', w.id).first<
        NonNullable<Album['roles']>
      >()
      const album: Album = {
        instant: !!(await prepare('SELECT ' + instantForWedding + ' AS enabled', w.id).first<number>(
          'enabled',
        )),
        photos,
        events: events.map(({ id, name, start }) => ({ id, name, start })),
        couple: w.couple,
        city: w.city,
        date: w.date,
        guest: guest?.name,
        roles: roles ?? (demo ? { bride: 'Mira', groom: 'Arjun' } : undefined),
      }
      return (await stillAllowed()) ? json(album) : denied()
    }
    const mime = req.headers.get('content-type')?.split(';')[0]
    if (mime === 'image/jpeg') {
      let metadata
      try {
        metadata = details.parse(JSON.parse(decodeURIComponent(req.headers.get('x-photo') || '')))
      } catch {
        return error('Check the event and caption.')
      }
      if (!inScope(metadata.event)) return denied()
      const bytes = await body(req, maxUpload)
      if (!bytes || bytes[0] !== 255 || bytes[1] !== 216) return error('Choose a smaller, valid photograph.')
      const s3 = store(),
        id = s3?.slot || crypto.randomUUID()
      const instant = Number(!host && req.headers.get('x-photo-sharing') === 'instant')
      const limit = host ? 120 : 20
      const inserted = await prepare(
        `INSERT OR IGNORE INTO album_photos (wedding,id,owner,event,caption,bride,groom,created,status,storage,instant)
    SELECT ?,?,?,?,?,?,?,?,'processing',?,? WHERE ${guard}
    AND (?=0 OR ${instantForWedding})
    AND (SELECT COUNT(*) FROM album_photos WHERE wedding=? AND storage!='sample')<120
    AND (SELECT COUNT(*) FROM album_photos WHERE wedding=? AND owner=? AND storage!='sample')<?`,
        w.id,
        id,
        actor,
        metadata.event,
        metadata.caption,
        +metadata.bride,
        +metadata.groom,
        Date.now(),
        s3 ? 's3' : 'local',
        instant,
        ...bind(),
        instant,
        w.id,
        w.id,
        w.id,
        actor,
        limit,
      ).run()
      if (!inserted.meta.changes)
        return error('Upload limit reached or sharing settings changed. Refresh the album.', 409)
      const remove = () =>
        prepare("DELETE FROM album_photos WHERE wedding=? AND id=? AND status='processing'", w.id, id).run()
      if (s3) {
        try {
          const uploaded = await s3.send(id, 'source', 'PUT', bytes)
          if (!uploaded.ok) throw Error()
          return json({ id, status: 'processing' }, 202)
        } catch {
          await remove()
          return error('Storage is unavailable. Please retry.', 503)
        }
      }
      let images
      try {
        images = develop(bytes)
      } catch {
        await remove()
        return error('The photo could not be read. Choose a different photo.')
      }
      let status: string
      try {
        const results = await db().batch([
          ...(['thumb', 'full'] as const).map((k) =>
            prepare('INSERT INTO album_images VALUES(?,?,?,?)', w.id, id, k, images[k].buffer),
          ),
          prepare(publishPhoto + guard + ' RETURNING status', w.id, w.id, id, ...bind()),
        ])
        const published = results[2].results[0] as { status: string } | undefined
        if (!published) {
          await remove()
          return denied()
        }
        status = published.status
      } catch {
        await remove()
        return error('Could not save this photo. Try a smaller image.', 503)
      }
      return json({ id, status }, 201)
    }
    if (mime !== 'application/json') return error('Choose a photograph.', 415)
    let input
    try {
      input = action.parse(JSON.parse(new TextDecoder().decode((await body(req, 4096)) || new Uint8Array())))
    } catch {
      return error('Invalid album request.')
    }
    if (input.type === 'sharing') {
      if (!host) return denied()
      const saved = await prepare(
        'INSERT INTO album_sharing(wedding,instant) SELECT ?,? WHERE ' +
          guard +
          ' ON CONFLICT(wedding) DO UPDATE SET instant=excluded.instant',
        w.id,
        +input.instant,
        ...bind(),
      ).run()
      return saved.meta.changes ? json({ ok: true }) : denied()
    }
    if (input.type === 'couple') {
      if (!host) return denied()
      const saved = await prepare(
        'INSERT INTO album_couple(wedding,bride,groom) SELECT ?,?,? WHERE ' +
          guard +
          ' ON CONFLICT(wedding) DO UPDATE SET bride=excluded.bride,groom=excluded.groom',
        w.id,
        input.bride,
        input.groom,
        ...bind(),
      ).run()
      return saved.meta.changes ? json({ ok: true }) : denied()
    }
    const p = await find(input.id)
    if (!p || !visible(p)) return missing()
    const same = 'wedding=? AND id=? AND status=? AND event=? AND ' + guard
    const args = [w.id, p.id, p.status, p.event, ...bind()]
    const ok = (change: D1Result) =>
      change.meta.changes ? json({ ok: true }) : error('Photo changed. Refresh and try again.', 409)
    if (input.type === 'like' || input.type === 'tag') {
      if (p.status !== 'published' || (input.type === 'tag' && !guest)) return denied()
      if (input.type === 'tag' && input.on && !/^[\p{L}\p{M} .’'-]{1,60}$/u.test(guest!.name))
        return error('Ask your host to check your display name.')
      const column = input.type === 'like' ? 'liked' : 'tag'
      const value = input.type === 'like' ? +input.on : input.on ? guest!.name : null
      return ok(
        await prepare(
          `INSERT INTO album_marks (wedding,photo,actor,${column})
    SELECT wedding,id,?,? FROM album_photos WHERE ${same}
    ON CONFLICT(wedding,photo,actor) DO UPDATE SET ${column}=excluded.${column}`,
          actor,
          value,
          ...args,
        ).run(),
      )
    }
    if (input.type === 'delete') {
      if (!host && p.owner !== actor) return denied()
      if (p.storage === 's3') {
        const s3 = store()
        if (!s3 || s3.slot) return error('Ask the rehearsal operator to remove this temporary upload.', 409)
        if (p.status === 'processing')
          return error('Wait for processing to finish before removing this photo.', 409)
        // Hide both images before deleting either object. A failed delete stays
        // visible to the owner and organizer as a retryable, unpublished tile.
        const hidden = await prepare(
          "UPDATE album_photos SET status='failed',cover=0 WHERE " + same,
          ...args,
        ).run()
        if (!hidden.meta.changes) return ok(hidden)
        args[2] = 'failed'
        for (const key of ['thumb', 'full', 'source'] as const) {
          if (!(await s3.send(p.id, key, 'DELETE')).ok) return error('Removal incomplete. Try again.', 503)
        }
      }
      if (p.storage === 'sample')
        return ok(
          await prepare("UPDATE album_photos SET status='removed',cover=0 WHERE " + same, ...args).run(),
        )
      return ok(await prepare('DELETE FROM album_photos WHERE ' + same, ...args).run())
    }
    if (!host) return denied()
    if (input.type === 'approve' && p.status === 'pending')
      return ok(await prepare("UPDATE album_photos SET status='published' WHERE " + same, ...args).run())
    if (input.type === 'edit' && ['pending', 'published'].includes(p.status)) {
      const d = input.details
      if (!inScope(d.event) || d.event !== p.event)
        return error('Photos cannot be moved between event audiences.')
      return ok(
        await prepare(
          'UPDATE album_photos SET caption=?,bride=?,groom=? WHERE ' + same,
          d.caption,
          +d.bride,
          +d.groom,
          ...args,
        ).run(),
      )
    }
    if (input.type === 'cover' && p.status === 'published') {
      return ok(
        await prepare(
          'UPDATE album_photos SET cover=(id=?) WHERE wedding=? AND EXISTS(SELECT 1 FROM album_photos WHERE ' +
            same +
            ')',
          p.id,
          w.id,
          ...args,
        ).run(),
      )
    }
    return error('This change is unavailable.')
  } catch {
    return error('The album is temporarily unavailable. Try again.', 503)
  }
}
