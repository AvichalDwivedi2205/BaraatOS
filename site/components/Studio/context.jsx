import { useContext, createContext } from 'react'
import {
  Search,
  Menu,
  UsersRound,
  CalendarDays,
  MapPin,
  Armchair,
  Images,
  CarFront,
  TrainFront,
  House,
  Castle,
  Sun,
  BookOpen,
  Clock3,
  History,
  Settings2,
  LayoutGrid,
  SlidersHorizontal,
  Mail,
  Ticket,
  ListFilter,
  BedDouble,
  CalendarRange,
  Home,
  QrCode,
} from 'lucide-react'

export const initial = 'D'
export const names = { D: 'BaraatOS' }
export const guides = {
  home: 'Chat',
  pending: 'Pending',
  archive: 'History',
  sample: 'Sample scenarios',
  schedule: 'Schedule',
  people: 'Guests',
  lodging: 'Hotel stay',
  travel: 'Travel',
  halls: 'Venues',
  seats: 'Seating',
  memories: 'Memories',
  history: 'History',
  more: 'All tools',
  weddings: 'Weddings',
  settings: 'Wedding details',
  welcome: 'Welcome',
  create: 'Create a wedding',
  clock: 'Rehearsal',
  ask: 'Search & plan',
  plan: 'Plan a change',
  review: 'Review change',
  edit: 'Guest details',
  event: 'Event details',
  hall: 'Venue details',
  chair: 'Assign seat',
  pass: 'Invitation access',
  receipt: 'Confirmation',
  invite: 'Invitation',
  today: 'Today',
  events: 'Schedule',
  venue: 'Find my seat',
  delay: 'Report a delay',
  rsvp: 'RSVP',
  access: 'Invitation closed',
  transport: 'Pickup & stay',
  qr: 'Landmark signs',
  index: 'Screen guide',
}
export const guestPages = ['invite', 'today', 'events', 'venue', 'delay', 'rsvp', 'access']
export const icons = {
  home: House,
  schedule: CalendarDays,
  people: UsersRound,
  lodging: BedDouble,
  travel: CarFront,
  halls: Castle,
  seats: Armchair,
  memories: Images,
  history: History,
  more: Menu,
  settings: Settings2,
  plan: SlidersHorizontal,
  clock: Clock3,
  ask: Search,
  invite: Mail,
  today: Sun,
  events: CalendarRange,
  venue: MapPin,
  weddings: BookOpen,
  pass: Ticket,
  welcome: Home,
  qr: QrCode,
  transport: TrainFront,
  review: ListFilter,
  index: LayoutGrid,
}
export const ctx = createContext(null)
export const useDesk = () => useContext(ctx)
export const indoorPlan = (w, reason) => ({
  type: 'plan',
  eventId: w.events.find((e) => e.id === 'reception')?.id || w.events[0].id,
  indoor: true,
  limit: w.limit,
  guided: true,
  reason,
})
export const disruption = {
  type: 'travelIncident',
  guestId: 'riya',
  kind: 'cab',
  minutes: 45,
  limit: 50000,
}
export const toolsList = ['people', 'halls', 'schedule', 'travel', 'seats', 'memories', 'settings']
export const toolLabel = (k) => ({ settings: 'Budget', travel: 'Travel & stays' })[k] || guides[k]
export const weddingKey = (x) => x.code || x.id
export const firstGuest = (x) => x.guests.find((g) => g.id === 'riya') || x.guests[0]
export const readLocal = (name, fallback) => {
  try {
    return JSON.parse(sessionStorage.getItem(name)) ?? fallback
  } catch {
    return fallback
  }
}
export function VenueArt({ x, cls = '' }) {
  const n = x.paint || 0
  return (
    <span aria-hidden="true" className={'venueArt ' + cls}>
      <i
        style={{
          backgroundImage: 'url("/studio/places.webp")',
          backgroundPosition: (n % 2 ? '99.8%' : '0.2%') + ' ' + (n < 2 ? '0.2%' : '99.8%'),
        }}
      />
    </span>
  )
}
export const birds = '/studio/parakeets.webp'
