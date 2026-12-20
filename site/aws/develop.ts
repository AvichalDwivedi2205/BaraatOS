import { AwsClient } from 'aws4fetch'
import { develop, maxUpload } from '../server/photoCodec'
import { keys, objectUrl } from '../server/photoStore'

type Event = {
  source: string
  'detail-type': string
  account: string
  detail?: { bucket?: { name: string }; object?: { key: string; size: number; etag: string } }
}
export async function handler(event: Event) {
  const {
    AWS_ACCESS_KEY_ID: accessKeyId,
    AWS_SECRET_ACCESS_KEY: secretAccessKey,
    AWS_SESSION_TOKEN: sessionToken,
    AWS_REGION: region,
    ALBUM_BUCKET: bucket,
    ACCOUNT,
    WEDDING,
  } = process.env
  const obj = event.detail?.object
  const match =
    typeof obj?.key === 'string' && /^incoming\/(wedding-[0-9a-f-]{36})\/([0-9a-f-]{36})\.jpg$/.exec(obj.key)
  if (
    !bucket ||
    !region ||
    !accessKeyId ||
    !secretAccessKey ||
    !ACCOUNT ||
    event.account !== ACCOUNT ||
    event.source !== 'aws.s3' ||
    event['detail-type'] !== 'Object Created' ||
    event.detail?.bucket?.name !== bucket ||
    !match ||
    !obj ||
    match[1] !== WEDDING ||
    !Number.isSafeInteger(obj.size) ||
    obj.size < 1 ||
    obj.size > maxUpload ||
    !/^[a-f0-9]{32}$/.test(obj.etag)
  )
    return
  const id = match[2],
    path = keys(match[1], id)
  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    sessionToken,
    region,
    service: 's3',
    retries: 1,
  })
  const url = (key: string) => objectUrl(bucket, region, key)
  const log = (outcome: string) => console.log(JSON.stringify({ photo: id, outcome }))
  try {
    const response = await client.fetch(url(path.source), { headers: { 'if-match': '"' + obj.etag + '"' } })
    if (response.status === 404 || response.status === 412) return log('superseded')
    if (!response.ok || Number(response.headers.get('content-length')) !== obj.size) throw Error()
    let images
    try {
      images = develop(new Uint8Array(await response.arrayBuffer()))
    } catch {
      if (!(await client.fetch(url(path.source), { method: 'DELETE' })).ok) throw Error()
      return log('invalid')
    }
    // The thumbnail is the readiness marker and is always written last.
    for (const variant of ['full', 'thumb'] as const) {
      const put = await client.fetch(url(path[variant]), {
        method: 'PUT',
        body: images[variant],
        headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store' },
      })
      if (!put.ok) throw Error()
    }
    if (!(await client.fetch(url(path.source), { method: 'DELETE' })).ok) throw Error()
    log('ready')
  } catch {
    log('failed')
    throw Error('Image processing unavailable')
  }
}
