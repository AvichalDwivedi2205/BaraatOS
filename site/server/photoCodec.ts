import { decode, encode } from 'jpeg-js'

export const maxUpload = 1_500_000

// Re-encode only the decoded pixels. In particular, never forward APP1/EXIF,
// camera location, embedded previews, comments or trailing bytes.
export function develop(input: Uint8Array) {
  if (input.byteLength > maxUpload || input[0] !== 255 || input[1] !== 216) throw Error('Invalid JPEG')
  const { width, height, data } = decode(input, {
    useTArray: true,
    maxResolutionInMP: 2.6,
    maxMemoryUsageInMB: 48,
    tolerantDecoding: false,
  })
  if (Math.max(width, height) > 1600 || Math.min(width, height) < 16) throw Error('Invalid dimensions')
  const photo = new Uint8Array(encode({ width, height, data }, 90).data)
  if (photo.byteLength > 1_850_000) throw Error('Image too large')
  const scale = Math.min(1, 480 / Math.max(width, height))
  if (scale === 1) return { full: photo, thumb: photo }
  const w = Math.round(width * scale),
    h = Math.round(height * scale)
  const pixels = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ix = Math.floor(((x + 0.5) * width) / w),
        iy = Math.floor(((y + 0.5) * height) / h)
      const p = 4 * (iy * width + ix),
        q = 4 * (y * w + x)
      for (let c = 0; c < 4; c++) pixels[q + c] = data[p + c]
    }
  return { full: photo, thumb: new Uint8Array(encode({ width: w, height: h, data: pixels }, 83).data) }
}
