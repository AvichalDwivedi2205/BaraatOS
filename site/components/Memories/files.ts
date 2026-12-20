import type { Photo } from '@/lib/memories'

// Strip location data before transmission. The storage processor validates
// and re-encodes independently of this client.
export async function photograph(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024)
    throw Error('Use a JPEG, PNG or WebP photo up to 12 MB.')
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null)
  if (!bitmap) throw Error('This photo could not be read.')
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')
    if (!context || Math.min(canvas.width, canvas.height) < 16) throw Error('Choose a larger photo.')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const q of [0.91, 0.8, 0.68]) {
      const result = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', q))
      if (result && result.size <= 1_500_000) return result
    }
    throw Error('Please try a smaller photo.')
  } finally {
    bitmap.close()
  }
}

export function imageUrl(base: string, p: Photo, full = false) {
  return p.sample
    ? '/studio/memories/' + p.sample + '.jpg'
    : base + '&id=' + encodeURIComponent(p.id) + '&size=' + (full ? 'full' : 'thumb')
}

function save(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export async function download(base: string, photos: Photo[], progress: (s: string) => void) {
  const archive: Record<string, Uint8Array> = {}
  let bytes = 0,
    index = 0
  for (const photo of photos) {
    progress('Preparing ' + ++index + ' of ' + photos.length)
    const response = await fetch(imageUrl(base, photo, true), { cache: 'no-store' })
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/jpeg'))
      throw Error('Photo unavailable. Refresh the album and retry.')
    const blob = await response.blob()
    if (photos.length === 1) {
      save(blob, 'BaraatOS-' + photo.id + '.jpg')
      return
    }
    bytes += blob.size
    if (bytes > 100_000_000) throw Error('Download fewer photos at once by selecting an event.')
    archive[String(index).padStart(3, '0') + '-' + photo.id + '.jpg'] = new Uint8Array(
      await blob.arrayBuffer(),
    )
  }
  const { zipSync } = await import('fflate')
  save(
    new Blob([new Uint8Array(zipSync(archive, { level: 0 }))], { type: 'application/zip' }),
    'BaraatOS-Memories.zip',
  )
}
