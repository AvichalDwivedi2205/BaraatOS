export type PhotoDetails = { event: string; caption: string; bride: boolean; groom: boolean }
export type Photo = PhotoDetails & {
  id: string
  created: number
  status: 'pending' | 'published' | 'processing' | 'failed'
  cover: boolean
  liked: boolean
  likes: number
  tagged: boolean
  names: string[]
  mine: boolean
  sample?: number
}
export type Album = {
  instant?: boolean
  photos: Photo[]
  events: { id: string; name: string; start: string }[]
  couple: string
  date: string
  city: string
  guest?: string
  roles?: { bride: string; groom: string }
}
export const filters = {
  all: 'All photos',
  me: 'Photos of me',
  mine: 'My uploads',
  bride: 'Bride',
  groom: 'Groom',
  couple: 'Together',
  liked: 'Favourites',
  pending: 'Review',
}
export type Filter = keyof typeof filters
export const orders = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  popular: 'Most liked',
  event: 'Event order',
  name: 'Name A–Z',
}
export type Order = keyof typeof orders
export function group(p: Photo, filter: Filter) {
  switch (filter) {
    case 'me':
      return p.tagged
    case 'mine':
      return p.mine
    case 'bride':
      return p.bride
    case 'groom':
      return p.groom
    case 'couple':
      return p.bride && p.groom
    case 'liked':
      return p.liked
    case 'pending':
      return p.status !== 'published'
    default:
      return true
  }
}
export function namesFor(album: Album, p: Photo) {
  return Array.from(
    new Set([
      ...(p.bride ? [album.roles?.bride || 'Bride'] : []),
      ...(p.groom ? [album.roles?.groom || 'Groom'] : []),
      ...p.names,
    ]),
  )
}
const fold = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en-IN')
    .trim()
const collator = new Intl.Collator('en-IN', { sensitivity: 'base', numeric: true })
export function selectPhotos(album: Album, filter: Filter, event: string, query: string, order: Order) {
  const events = new Map(album.events.map((e, i) => [e.id, { ...e, i }]))
  const words = fold(query).split(/\s+/).filter(Boolean)
  const firstName = (p: Photo) => namesFor(album, p).sort(collator.compare)[0]
  return album.photos
    .filter((p) => {
      if (!group(p, filter) || (event && p.event !== event)) return false
      const search = fold(
        [
          p.caption,
          events.get(p.event)?.name,
          p.bride ? 'bride' : '',
          p.groom ? 'groom' : '',
          ...namesFor(album, p),
        ].join(' '),
      )
      return words.every((word) => search.includes(word))
    })
    .sort((a, b) => {
      if (order === 'name') {
        const left = firstName(a),
          right = firstName(b)
        const c = left && right ? collator.compare(left, right) : Number(!left) - Number(!right)
        if (c) return c
      }
      const primary =
        order === 'popular'
          ? b.likes - a.likes
          : order === 'event'
            ? (events.get(a.event)?.i ?? 999) - (events.get(b.event)?.i ?? 999)
            : 0
      const delta = order === 'oldest' || order === 'event' ? a.created - b.created : b.created - a.created
      return primary || delta || a.id.localeCompare(b.id)
    })
}
