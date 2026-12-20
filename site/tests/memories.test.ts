import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { decode, encode } from 'jpeg-js'
import { handler } from '../aws/develop'
import { selectPhotos, type Album, type Filter, type Order, type Photo } from '../lib/memories'
import { develop, maxUpload } from '../server/photoCodec'
import { photoStore, keys, objectUrl } from '../server/photoStore'

function photo(id: string, created: number, extra: Partial<Photo> = {}): Photo {
  return {
    id,
    created,
    caption: '',
    status: 'published',
    bride: false,
    groom: false,
    cover: false,
    liked: false,
    likes: 0,
    mine: false,
    tagged: false,
    event: 'dinner',
    names: [],
    ...extra,
  }
}
const album: Album = {
  couple: 'Test',
  city: 'Jaipur',
  date: '2026-12-20',
  roles: { bride: 'Míra', groom: 'Arjun' },
  events: [
    { id: 'morning', name: 'Haldi', start: '2026-12-20T10:00' },
    { id: 'dinner', name: 'Dinner', start: '2026-12-20T19:00' },
  ],
  photos: [
    photo('a', 2, { names: ['Riya Shah'], tagged: true, caption: 'रात की रोशनी' }),
    photo('b', 1, { likes: 1, bride: true, groom: true, mine: true }),
    photo('c', 3, { event: 'morning', liked: true, likes: 10, bride: true }),
    photo('d', 3),
  ],
}
const ids = (order: Order, filter: Filter = 'all', event = '', query = '') =>
  selectPhotos(album, filter, event, query, order)
    .map((p) => p.id)
    .join('')
test('album order has deterministic ties, event chronology and a last group for unnamed images', () => {
  assert.equal(ids('newest'), 'cdab')
  assert.equal(ids('oldest'), 'bacd')
  assert.equal(ids('popular'), 'cbda')
  assert.equal(ids('event'), 'cbad')
  assert.equal(ids('name'), 'bcad')
  assert.equal(album.photos.map((p) => p.id).join(''), 'abcd')
})
test('caption, event, name, couple and personal filters compose without implying uploader identity', () => {
  assert.equal(ids('newest', 'me'), 'a')
  assert.equal(ids('name', 'mine'), 'b')
  assert.equal(ids('popular', 'liked'), 'c')
  assert.equal(ids('oldest', 'bride', '', 'mira'), 'bc')
  assert.equal(ids('event', 'couple', 'dinner', 'GROOM mira arjun'), 'b')
  assert.equal(ids('name', 'groom', 'morning'), '')
  assert.equal(ids('name', 'all', '', 'shah Ríya रात'), 'a')
  assert.equal(ids('oldest', 'all', '', 'haldi'), 'c')
})

function jpeg(width = 640, height = 320) {
  const image = encode({
    width,
    height,
    data: new Uint8Array(width * height * 4),
    comments: ['private-camera'],
  }).data
  const exif = Buffer.from('Exif\0\0private-coordinate')
  return Buffer.concat([
    image.subarray(0, 2),
    Buffer.from([255, 225, 0, exif.length + 2]),
    exif,
    image.subarray(2),
    Buffer.from('private-tail'),
  ])
}
test('pixel-only image output removes camera data, comments and appended bytes from both sizes', () => {
  const raw = jpeg()
  assert.ok(raw.includes('Exif'))
  const pair = develop(raw)
  for (const [buf, width] of [
    [pair.full, 640],
    [pair.thumb, 480],
  ] as const) {
    const image = decode(buf)
    assert.equal(image.width, width)
    assert.equal(image.height, width / 2)
    assert(!Buffer.from(buf).includes('private-'))
    assert(!Buffer.from(buf).includes('Exif'))
  }
})
test('corrupt, excessive, tiny and extremely wide images are refused', () => {
  for (const raw of [
    Buffer.from('jpeg'),
    Buffer.from([255, 216, 255, 217]),
    Buffer.alloc(maxUpload + 1),
    jpeg(12, 24),
    jpeg(1601, 22),
  ])
    assert.throws(() => develop(raw))
})

const wedding = 'wedding-' + randomUUID(),
  id = randomUUID(),
  bucket = 'album-example',
  region = 'ap-southeast-2'
const cfg = {
  ALBUM_WEDDING: wedding,
  ALBUM_BUCKET: bucket,
  ALBUM_REGION: region,
  ALBUM_ACCESS_KEY_ID: 'fixture',
  ALBUM_SECRET_ACCESS_KEY: randomUUID(),
  ALBUM_SESSION_TOKEN: randomUUID(),
}
test('S3 fails closed on incomplete credentials, untrusted paths, wrong tenant or mismatched single-use capability', async () => {
  assert.equal(photoStore({}, wedding), null)
  assert.throws(() => photoStore({ ...cfg, ALBUM_SESSION_TOKEN: undefined }, wedding))
  assert.throws(() => photoStore(cfg, 'wedding-' + randomUUID()))
  assert.throws(() => keys(wedding, '../other'))
  assert.throws(() => objectUrl('example.com/x', region, 'key'))
  const store = photoStore(
    {
      ALBUM_BUCKET: bucket,
      ALBUM_REGION: region,
      ALBUM_SIGNED_SLOT: JSON.stringify({ wedding, id, full: 'https://example.invalid/file' }),
    },
    wedding,
  )!
  await assert.rejects(store.send(id, 'full', 'GET'))
  await assert.rejects(store.send(randomUUID(), 'source', 'PUT'))
  await assert.rejects(store.send(id, 'source', 'DELETE'))
})
test('session-backed Studio signs only scoped operations, while Lambda checks event origin and writes the thumbnail last', async (t) => {
  const image = jpeg(120, 80),
    record: string[] = [],
    logs: string[] = []
  const account = 'example',
    etag = 'a'.repeat(32)
  const env = {
    AWS_ACCESS_KEY_ID: 'fixture',
    AWS_SECRET_ACCESS_KEY: randomUUID(),
    AWS_REGION: region,
    ALBUM_BUCKET: bucket,
    ACCOUNT: account,
    WEDDING: wedding,
  }
  const old = process.env
  process.env = { ...old, ...env, AWS_SESSION_TOKEN: randomUUID() }
  t.after(() => {
    process.env = old
  })
  t.mock.method(console, 'log', (s: string) => logs.push(s))
  t.mock.method(globalThis, 'fetch', async (input: Request) => {
    const req = new Request(input)
    const url = new URL(req.url)
    assert.equal(url.host, bucket + '.s3.' + region + '.amazonaws.com')
    assert.match(req.headers.get('authorization') || '', /^AWS4-HMAC-SHA256 /)
    record.push(req.method + ' ' + url.pathname)
    if (req.method === 'GET' && url.pathname.includes('incoming')) {
      assert.equal(req.headers.get('if-match'), '"' + etag + '"')
      return new Response(new Uint8Array(image), { headers: { 'content-length': String(image.length) } })
    }
    if (req.method === 'PUT' && url.pathname.includes('ready'))
      assert(!Buffer.from(await req.arrayBuffer()).includes('Exif'))
    return new Response(null)
  })
  const path = keys(wedding, id)
  const store = photoStore(cfg, wedding)!
  await assert.rejects(store.send(id, 'full', 'PUT'))
  await assert.rejects(store.send(id, 'source', 'GET'))
  await store.send(id, 'source', 'PUT', new Uint8Array(image))
  await store.send(id, 'full', 'GET')
  await store.send(id, 'thumb', 'DELETE')
  assert.deepEqual(record.splice(0), ['PUT /' + path.source, 'GET /' + path.full, 'DELETE /' + path.thumb])
  const object = { key: path.source, size: image.length, etag }
  const event = {
    source: 'aws.s3',
    account,
    'detail-type': 'Object Created',
    detail: { bucket: { name: bucket }, object },
  }
  for (const invalid of [
    { ...event, account: 'other' },
    { ...event, source: 'other' },
    { ...event, detail: { ...event.detail, bucket: { name: 'other' } } },
    ...[
      { size: maxUpload + 1 },
      { etag: 'bad' },
      { key: path.thumb },
      { key: keys('wedding-' + randomUUID(), id).source },
    ].map((fields) => ({ ...event, detail: { ...event.detail, object: { ...object, ...fields } } })),
  ])
    await handler(invalid)
  assert.equal(record.length, 0)
  await handler(event)
  assert.deepEqual(record, [
    'GET /' + path.source,
    'PUT /' + path.full,
    'PUT /' + path.thumb,
    'DELETE /' + path.source,
  ])
  assert.deepEqual(logs, [JSON.stringify({ photo: id, outcome: 'ready' })])
})
