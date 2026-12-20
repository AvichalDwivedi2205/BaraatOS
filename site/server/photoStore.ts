import { AwsClient } from 'aws4fetch'

export type AlbumConfig = {
  ALBUM_WEDDING?: string
  ALBUM_BUCKET?: string
  ALBUM_REGION?: string
  ALBUM_ACCESS_KEY_ID?: string
  ALBUM_SECRET_ACCESS_KEY?: string
  ALBUM_SESSION_TOKEN?: string
  ALBUM_SIGNED_SLOT?: string
}

export function keys(wedding: string, id: string) {
  if (!/^wedding-[a-f0-9-]{36}$/.test(wedding) || !/^[a-f0-9-]{36}$/.test(id))
    throw Error('Invalid photo scope')
  return {
    source: 'incoming/' + wedding + '/' + id + '.jpg',
    full: 'ready/' + wedding + '/' + id + '/full.jpg',
    thumb: 'ready/' + wedding + '/' + id + '/thumb.jpg',
  }
}
export type Variant = keyof ReturnType<typeof keys>
export function objectUrl(bucket: string, region: string, key: string) {
  if (!/^[a-z0-9-]{3,63}$/.test(bucket) || !/^[a-z]{2}-[a-z]+-\d+$/.test(region)) throw Error('Invalid store')
  return 'https://' + bucket + '.s3.' + region + '.amazonaws.com/' + key
}

// Two server-only modes. A scoped IAM session handles normal traffic. A short
// lived, pre-signed capability lets an isolated rehearsal exercise one upload
// without placing any IAM keys on the local machine.
export function photoStore(config: AlbumConfig, wedding: string) {
  const {
    ALBUM_WEDDING: scope,
    ALBUM_BUCKET: bucket,
    ALBUM_REGION: region,
    ALBUM_ACCESS_KEY_ID: accessKeyId,
    ALBUM_SECRET_ACCESS_KEY: secretAccessKey,
    ALBUM_SESSION_TOKEN: sessionToken,
  } = config
  const slot = config.ALBUM_SIGNED_SLOT ? JSON.parse(config.ALBUM_SIGNED_SLOT) : null
  if (!scope && !bucket && !slot && !region && !accessKeyId && !secretAccessKey && !sessionToken) return null
  if (!bucket || !region || (slot ? slot.wedding : scope) !== wedding) throw Error('Unavailable store')
  const client =
    accessKeyId && secretAccessKey && sessionToken && !slot
      ? new AwsClient({ accessKeyId, secretAccessKey, sessionToken, region, service: 's3', retries: 1 })
      : null
  if (!client && !slot) throw Error('Incomplete store')
  async function send(
    id: string,
    variant: Variant,
    method: 'GET' | 'PUT' | 'DELETE',
    body?: Uint8Array<ArrayBuffer>,
  ) {
    if ((variant === 'source' && method === 'GET') || (variant !== 'source' && method === 'PUT'))
      throw Error('Invalid photo operation')
    const url = objectUrl(bucket!, region!, keys(wedding, id)[variant])
    const init = { method, body, redirect: 'manual' as const, signal: AbortSignal.timeout(12000) }
    if (client) return client.fetch(url, init)
    if (slot.id !== id || method === 'DELETE' || (method === 'PUT') !== (variant === 'source'))
      throw Error('Outside upload slot')
    const signed = new URL(slot[variant])
    if (signed.origin + signed.pathname !== url) throw Error('Invalid upload slot')
    return fetch(signed, init)
  }
  return { slot: slot?.id as string | undefined, send }
}
