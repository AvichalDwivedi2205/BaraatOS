'use client'

import { useMemo, useRef, useState, useEffect, type ReactNode, type RefObject } from 'react'
import {
  ArrowRight,
  BedDouble,
  CalendarDays,
  CarTaxiFront,
  Check,
  ExternalLink,
  Hourglass,
  House,
  Luggage,
  MailOpen,
  MapPin,
  Phone,
  RefreshCw,
  Route,
  TrainFront,
  WifiOff,
  X,
  Armchair,
  DoorOpen,
  Accessibility,
  LifeBuoy,
  CircleAlert,
  CircleCheck,
} from 'lucide-react'
import Navigation from './Navigation'
import type { Act, Action, Assignment, GuestView, Hall, RSVP, TravelKind, TravelNotice, WeddingEvent } from '@/lib/types'
import s from './GuestHome.module.css'

type Tab = 'invite' | 'today' | 'schedule' | 'venue'
type Change = GuestView['changes'][number]
type StepKind = 'train' | 'pickup' | 'checkin' | 'event' | 'departure'
type Step = { key: string; kind: StepKind; at: string; end?: string; event?: WeddingEvent; held?: boolean }
/* What the guest's own travel looks like right now, after any recovery. */
type Travel = {
  notices: TravelNotice[] // newest first, one per kind
  arrival?: string // effective train arrival: scheduled + reported delay
  scheduled?: string // the timetable arrival, when a delay moves it
  delay: number
  trainCancelled: boolean
  cabCancelled: boolean
  hotelCancelled: boolean
  cabHeld: boolean // a cab exists but cannot be met as booked
  heldReason: string
  cabTouched: boolean // the cab was changed on its own, so never "still the same"
}

type Props = { view: GuestView; act: Act; busy: boolean; offline: boolean; lastSync: string }

/* ───────────────────────── time, always Asia/Kolkata ───────────────────────── */

const TZ = 'Asia/Kolkata'
const valid = (iso?: string): iso is string => !!iso && !Number.isNaN(Date.parse(iso))
const ms = (iso: string) => Date.parse(iso)
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(new Date(iso))
const hm = (iso?: string) => (valid(iso) ? fmt(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '')
const dayLong = (iso: string) => fmt(iso, { weekday: 'long', day: 'numeric', month: 'long' })
const dayShort = (iso: string) => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short' })
const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso))
const hourOf = (iso: string) => Number(fmt(iso, { hour: '2-digit', hourCycle: 'h23' }))

function relative(at: string, now: string) {
  const d = Math.round((ms(at) - ms(now)) / 60000)
  if (Math.abs(d) < 1) return 'now'
  const a = Math.abs(d)
  const h = Math.floor(a / 60)
  const m = a % 60
  const span = h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`
  return d > 0 ? `in ${span}` : `${span} ago`
}

function dateRange(start: string, end?: string) {
  if (!valid(start)) return start
  const y = fmt(start, { year: 'numeric' })
  if (!valid(end) || dayKey(start) === dayKey(end)) return `${dayLong(start)} ${y}`
  const sameMonth = fmt(start, { month: 'long' }) === fmt(end, { month: 'long' })
  if (sameMonth)
    return `${fmt(start, { weekday: 'long', day: 'numeric' })} – ${dayLong(end)} ${y}`
  return `${dayLong(start)} – ${dayLong(end)} ${y}`
}

function syncLabel(lastSync: string) {
  return valid(lastSync) ? `${hm(lastSync)} IST` : lastSync
}

/* ───────────────────────── small helpers ───────────────────────── */

const store = {
  get(k: string) {
    try { return window.localStorage.getItem(k) } catch { return null }
  },
  set(k: string, v: string) {
    try { window.localStorage.setItem(k, v) } catch { /* private mode */ }
  },
}

const changeKey = (c: Change) => `${c.eventId}|${c.at}|${c.after}`
const seatLabel = (a: Assignment) => `Table ${a.table} · Seat ${a.seat}`
const mapUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
function contactHref(c: string) {
  if (c.includes('@')) return `mailto:${c.trim()}`
  const digits = c.replace(/[^\d+]/g, '')
  return digits.length >= 6 ? `tel:${digits}` : undefined
}
function coupleParts(couple: string) {
  const p = couple.split(/\s*(?:&|\band\b)\s*/i).filter(Boolean)
  return p.length === 2 ? p : [couple]
}
const firstName = (n: string) => n.trim().split(/\s+/)[0] || n

const RSVP_OPTIONS: { value: Exclude<RSVP, 'pending'>; label: string; note: string }[] = [
  { value: 'attending', label: 'Joyfully accept', note: 'I’ll be there' },
  { value: 'unsure', label: 'Not sure yet', note: 'I’ll confirm soon' },
  { value: 'declining', label: 'Regretfully decline', note: 'I can’t make it' },
]
const RSVP_STATUS: Record<RSVP, string> = {
  attending: 'You’re attending',
  unsure: 'You’re not sure yet',
  declining: 'You’ve sent your regrets',
  pending: 'Awaiting your reply',
}
const DELAYS = [10, 20, 30, 45, 60]
const PICKUP_BUFFER_MIN = 10 // a pickup closer than this to the expected arrival cannot be met
const TRAVEL_LABEL: Record<TravelKind, string> = { train: 'Train', cab: 'Cab', hotel: 'Hotel' }
const TRAVEL_ICON: Record<TravelKind, typeof TrainFront> = { train: TrainFront, cab: CarTaxiFront, hotel: BedDouble }
const travelKey = (n: TravelNotice) => `travel|${n.kind}|${n.status}|${n.at}|${n.reference ?? n.detail}`
const plusMin = (iso: string, min: number) => new Date(ms(iso) + min * 60000).toISOString()

function deriveTravel(guest: GuestView['guest']): Travel {
  const latest = new Map<TravelKind, TravelNotice>()
  for (const n of guest.travel ?? []) {
    if (!n || !valid(n.at)) continue
    const prev = latest.get(n.kind)
    if (!prev || ms(n.at) > ms(prev.at)) latest.set(n.kind, n)
  }
  const notices = [...latest.values()].sort((a, b) => ms(b.at) - ms(a.at))
  const { ride } = guest
  const trainCancelled = latest.get('train')?.status === 'cancelled'
  const cabCancelled = latest.get('cab')?.status === 'cancelled'
  const hotelCancelled = latest.get('hotel')?.status === 'cancelled'
  const delay = !trainCancelled && ride?.delay && ride.delay > 0 ? ride.delay : 0
  const scheduled = !trainCancelled && valid(ride?.arrival) ? ride.arrival : undefined
  const arrival = scheduled ? (delay ? plusMin(scheduled, delay) : scheduled) : undefined
  const pickup = !cabCancelled && valid(ride?.pickup) ? ride.pickup : undefined
  const tooTight = !!(pickup && arrival && ms(pickup) - ms(arrival) < PICKUP_BUFFER_MIN * 60000)
  const cabHeld = !!pickup && (trainCancelled || tooTight)
  return {
    notices: cabHeld ? notices.filter(n=>n.kind!=='cab') : notices,
    arrival,
    scheduled: delay ? scheduled : undefined,
    delay,
    trainCancelled,
    cabCancelled,
    hotelCancelled,
    cabHeld,
    heldReason: trainCancelled ? 'Your train was cancelled' : tooTight ? `Your train now arrives around ${hm(arrival)}` : '',
    cabTouched: latest.has('cab') || cabHeld,
  }
}

/* ───────────────────────── ornaments (original, hand-drawn SVG) ───────────────────────── */

function Rule({ className }: { className?: string }) {
  return (
    <svg className={`${s.rule} ${className ?? ''}`} viewBox="0 0 240 14" aria-hidden="true" focusable="false">
      <line x1="0" y1="7" x2="100" y2="7" />
      <circle cx="106" cy="7" r="1.1" className={s.fill} />
      <path d="M120 1.5 L125.5 7 L120 12.5 L114.5 7 Z" />
      <circle cx="120" cy="7" r="1.4" className={s.fill} />
      <circle cx="134" cy="7" r="1.1" className={s.fill} />
      <line x1="140" y1="7" x2="240" y2="7" />
    </svg>
  )
}

function Monogram({ couple }: { couple: string }) {
  const letters = coupleParts(couple).map((p) => p.trim()[0]?.toUpperCase() ?? '')
  return (
    <span className={s.monogram} aria-hidden="true">
      <svg viewBox="0 0 40 46" focusable="false">
        <path d="M3 45 V20 A17 17 0 0 1 37 20 V45" />
        <path d="M7 45 V21 A13 13 0 0 1 33 21 V45" className={s.monoInner} />
      </svg>
      <span className={s.monoLetters}>
        {letters.length === 2 ? (
          <>
            {letters[0]}
            <i>&</i>
            {letters[1]}
          </>
        ) : (
          letters[0]
        )}
      </span>
    </span>
  )
}

function CoupleName({ couple, as = 'h1', id }: { couple: string; as?: 'h1' | 'p'; id?: string }) {
  const parts = coupleParts(couple)
  const T = as
  return (
    <T className={s.coupleName} id={id}>
      {parts.length === 2 ? (
        <>
          <span>{parts[0]}</span>
          <span className={s.amp} aria-label="and">
            &
          </span>
          <span>{parts[1]}</span>
        </>
      ) : (
        couple
      )}
    </T>
  )
}

function MapLink({ query, label }: { query: string; label: string }) {
  return (
    <a className={s.linkBtn} href={mapUrl(query)} target="_blank" rel="noopener noreferrer">
      <MapPin aria-hidden="true" size={18} />
      <span>{label}</span>
      <ExternalLink aria-hidden="true" size={14} className={s.ext} />
      <span className={s.sr}> (opens a map in a new tab)</span>
    </a>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={s.detail}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/* ───────────────────────── root ───────────────────────── */

export default function GuestHome({ view, act, busy, offline, lastSync }: Props) {
  const { guest } = view
  const seenKey = `baraatos:guest:${view.invitationKey}:${guest.id}:invitation-seen`
  const ackKey = `baraatos:guest:${view.invitationKey}:${guest.id}:changes-seen`

  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === 'undefined') return 'invite'
    return store.get(seenKey) ? 'today' : 'invite'
  })
  const [ack, setAck] = useState<string[]>(() => {
    if (typeof window === 'undefined') return []
    try {
      const v = JSON.parse(store.get(ackKey) ?? '[]')
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  })
  const [venueEventId, setVenueEventId] = useState<string | null>(null)
  const [hallOverride, setHallOverride] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const headRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (tab === 'invite') store.set(seenKey, '1')
  }, [tab, seenKey])

  /* derived data */
  const hallById = useMemo(() => new Map(view.halls.map((h) => [h.id, h])), [view.halls])
  const events = useMemo(() => {
    const ids = new Set(guest.eventIds)
    return view.events.filter((e) => ids.has(e.id)).sort((a, b) => ms(a.start) - ms(b.start))
  }, [view.events, guest.eventIds])
  const assignFor = useMemo(() => {
    // Only trust a seat that belongs to this guest and to the event's current hall.
    const m = new Map<string, Assignment>()
    for (const a of view.assignments) {
      const e = events.find((x) => x.id === a.eventId)
      if (a.guestId === guest.id && e && a.hallId === e.hallId) m.set(a.eventId, a)
    }
    return m
  }, [view.assignments, guest.id, events])
  const changes = useMemo(
    () => [...view.changes].filter((c) => events.some((e) => e.id === c.eventId)).sort((a, b) => ms(b.at) - ms(a.at)),
    [view.changes, events],
  )
  const changedIds = useMemo(() => new Set(changes.map((c) => c.eventId)), [changes])
  const unseen = changes.filter((c) => !ack.includes(changeKey(c)))
  const latestUnseen = unseen[0]

  const travel = useMemo(() => deriveTravel(guest), [guest])
  const stay = useMemo(() => {
    if (travel.hotelCancelled || !guest.stay) return undefined
    // Keep the room visible while a missed transfer puts the stop on hold.
    return (travel.cabHeld || travel.cabCancelled || travel.trainCancelled)
      ? { ...guest.stay, checkIn: undefined, departure: undefined } : guest.stay
  }, [travel, guest.stay])

  const steps = useMemo<Step[]>(() => {
    const out: Step[] = []
    const { ride } = guest
    if (travel.arrival) out.push({ key: 'train', kind: 'train', at: travel.arrival })
    if (!travel.cabCancelled && valid(ride?.pickup)) out.push({ key: 'pickup', kind: 'pickup', at: ride.pickup, held: travel.cabHeld })
    if (valid(stay?.checkIn)) out.push({ key: 'checkin', kind: 'checkin', at: stay.checkIn })
    for (const e of events) if (valid(e.start)) out.push({ key: `e-${e.id}`, kind: 'event', at: e.start, end: e.end, event: e })
    if (valid(stay?.departure)) out.push({ key: 'departure', kind: 'departure', at: stay.departure })
    return out.sort((a, b) => ms(a.at) - ms(b.at))
  }, [guest, events, travel, stay])

  const now = view.now
  const isAhead = (st: Step) => ms(valid(st.end) ? st.end : st.at) > ms(now)
  // The train and the cab are one journey: lead with the cab once it can be met.
  // A cab on hold never leads; the train (or the next event) does, with the hold explained.
  const meetCab = steps.some((p) => p.kind === 'pickup' && !p.held && isAhead(p))
  const hero = steps.find((x) => isAhead(x) && !x.held && !(x.kind === 'train' && meetCab))

  const unseenTravel = travel.notices.filter((n) => !ack.includes(travelKey(n)))
  const latestTravel = unseenTravel[0]

  const hallName = (ref: string) => hallById.get(ref)?.name ?? view.halls.find((h) => h.name === ref)?.name ?? ref
  const isHallRef = (ref: string) => hallById.has(ref) || view.halls.some((h) => h.name === ref)
  const eventName = (id: string) => events.find((e) => e.id === id)?.name ?? 'Your event'
  const changeHeadline = (c: Change) => {
    const verb = isHallRef(c.before) && isHallRef(c.after) ? 'moved' : 'changed'
    return `${eventName(c.eventId)} ${verb} from ${hallName(c.before)} to ${hallName(c.after)}`
  }

  const canAct = !busy && !offline && pending === null

  async function run(key: string, action: Action) {
    setPending(key)
    try {
      await act(action)
      return true
    } catch {
      return false // the parent shows the error
    } finally {
      setPending(null)
    }
  }

  function go(next: Tab) {
    setTab(next)
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 })
      const scroller = document.getElementById('guest-main')
      scroller?.scrollTo({top: 0})
      if (next === 'venue' && scroller && scroller.querySelector('[data-target=seat]')) {
        const pin = scroller.querySelector('[data-pin]')
        if (pin) scroller.scrollTo({top: pin.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 6})
      }
      headRef.current?.focus({ preventScroll: true })
    })
  }

  function acknowledge(keys: string[]) {
    const next = Array.from(new Set([...ack, ...keys]))
    setAck(next)
    store.set(ackKey, JSON.stringify(next))
  }

  function openRoute(eventId: string) {
    setVenueEventId(eventId)
    setHallOverride(null)
    acknowledge(changes.filter((c) => c.eventId === eventId).map(changeKey))
    go('venue')
  }

  function openTravel() {
    acknowledge(travel.notices.map(travelKey))
    setTab('today')
    requestAnimationFrame(() => {
      const h = document.getElementById('travel-h')
      h?.scrollIntoView({ block: 'start' })
      h?.focus({ preventScroll: true })
    })
  }

  const shared = {
    view, events, hallById, assignFor, changes, changedIds, steps, hero, now, canAct, pending, offline,
    run, go, openRoute, changeHeadline, hallName, headRef, travel, stay,
  }
  const showVenueRibbon = !!latestUnseen && !(tab === 'venue' && venueEventId === latestUnseen.eventId)
  const TravelIcon = latestTravel ? TRAVEL_ICON[latestTravel.kind] : Route

  return (
    <div className={s.root}>
      <a href="#guest-main" className={s.skip}>Skip to content</a>

      {(offline || busy) && <div className={s.strip} role="status">
        <div className={s.stripInner}>
          {offline ? (
            <span className={s.offline}>
              <WifiOff size={14} aria-hidden="true" /> Offline · showing details from {syncLabel(lastSync)}
            </span>
          ) : (
            <span className={s.stripMeta}>
              All times IST
            </span>
          )}
          {busy && (
            <span className={s.updating}>
              <RefreshCw size={13} aria-hidden="true" className={s.spin} /> Updating
            </span>
          )}
        </div>
      </div>}

      <header className={s.header}>
        <div className={s.headerInner}>
          <button type="button" className={s.brand} onClick={() => go('today')} aria-label={`${view.couple} · go to Today`}>
            <Monogram couple={view.couple} />
            <span className={s.brandText}>
              <span className={s.brandName}>{view.couple}</span>
              <span className={s.brandSub}>{view.city} · IST</span>
            </span>
          </button>
          <button
            type="button"
            className={`${s.inviteBtn} ${tab === 'invite' ? s.inviteOn : ''}`}
            onClick={() => go('invite')}
            aria-current={tab === 'invite' ? 'page' : undefined}
          >
            <MailOpen size={18} aria-hidden="true" />
            <span>Invitation</span>
          </button>
        </div>
      </header>

      {showVenueRibbon && latestUnseen && (
        <div className={s.ribbon}>
          <div className={s.ribbonInner}>
            <Route size={18} aria-hidden="true" className={s.ribbonIcon} />
            <p className={s.ribbonText}>
              <strong>{changeHeadline(latestUnseen)}</strong>
              <span> · {hm(latestUnseen.at)} IST</span>
            </p>
            <button type="button" className={s.ribbonCta} onClick={() => openRoute(latestUnseen.eventId)}>
              Open revised route
            </button>
            <button
              type="button"
              className={s.ribbonClose}
              onClick={() => acknowledge(unseen.map(changeKey))}
              aria-label="Dismiss update"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      {!showVenueRibbon && latestTravel && (
        <div className={s.ribbon}>
          <div className={s.ribbonInner}>
            <TravelIcon size={18} aria-hidden="true" className={s.ribbonIcon} />
            <p className={s.ribbonText}>
              <strong>{latestTravel.title}</strong>
              <span> · {hm(latestTravel.at)} IST</span>
            </p>
            <button type="button" className={s.ribbonCta} onClick={openTravel}>
              View travel update
            </button>
            <button
              type="button"
              className={s.ribbonClose}
              onClick={() => acknowledge(unseenTravel.map(travelKey))}
              aria-label="Dismiss travel update"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      <p className={s.sr} aria-live="polite">
        {latestUnseen ? `Update: ${changeHeadline(latestUnseen)}.` : ''}
        {latestTravel ? ` Travel update: ${latestTravel.title}.${latestTravel.status === 'cancelled' ? ' Cancelled.' : ' Confirmed.'}` : ''}
      </p>

      <main id="guest-main" className={s.main}>
        {tab === 'invite' && <InvitationView {...shared} />}
        {tab === 'today' && <TodayView {...shared} />}
        {tab === 'schedule' && <ScheduleView {...shared} />}
        {tab === 'venue' && (
          <VenueView
            {...shared}
            eventId={venueEventId}
            setEventId={(id) => { setVenueEventId(id); setHallOverride(null) }}
            hallOverride={hallOverride}
            setHallOverride={setHallOverride}
          />
        )}
      </main>

      <nav className={s.tabs} aria-label="Guest sections">
        <div className={s.tabsInner}>
          {([
            ['today', 'Today', House],
            ['schedule', 'Schedule', CalendarDays],
            ['venue', 'Venue', MapPin],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              className={`${s.tab} ${tab === id ? s.tabOn : ''}`}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => { if (id === 'venue') {setVenueEventId(null);setHallOverride(null)} go(id) }}
            >
              <Icon size={21} aria-hidden="true" strokeWidth={tab === id ? 2 : 1.6} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}

type Shared = {
  view: GuestView
  events: WeddingEvent[]
  hallById: Map<string, Hall>
  assignFor: Map<string, Assignment>
  changes: Change[]
  changedIds: Set<string>
  steps: Step[]
  hero?: Step
  now: string
  canAct: boolean
  pending: string | null
  offline: boolean
  run: (key: string, action: Action) => Promise<boolean>
  go: (t: Tab) => void
  openRoute: (eventId: string) => void
  changeHeadline: (c: Change) => string
  hallName: (ref: string) => string
  headRef: RefObject<HTMLHeadingElement | null>
  travel: Travel
  stay?: GuestView['guest']['stay']
}

/* ───────────────────────── Invitation ───────────────────────── */

function InvitationView({ view, events, hallById, canAct, pending, offline, run, go, headRef }: Shared) {
  const { guest } = view
  const [photoFailed, setPhotoFailed] = useState(false)
  const responded = guest.rsvp !== 'pending'

  return (
    <article className={s.invite} aria-labelledby="invite-couple">
      <div className={s.inviteGrid}>
        <figure className={s.archWrap}>
          <div className={s.archFrame}>
            <div className={s.arch}>
              {photoFailed || !view.demo ? (
                <div className={s.archFallback} aria-hidden="true">
                  <Monogram couple={view.couple} />
                  <Rule />
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/wedding.webp"
                  alt={`${view.couple} at an outdoor wedding celebration`}
                  className={s.photo}
                  onError={() => setPhotoFailed(true)}
                  decoding="async"
                />
              )}
            </div>
          </div>
        </figure>

        <div className={s.inviteText}>
          <p className={s.inviteFor}>
            <span>For</span> {guest.name}
          </p>
          <h1 className={s.sr} ref={headRef} tabIndex={-1}>
            Your invitation from {view.couple}
          </h1>
          <p className={s.inviteKicker}>Together with their families</p>
          <CoupleName couple={view.couple} as="p" id="invite-couple" />
          <p className={s.inviteLine}>would love you with them as they marry</p>

          <Rule className={s.inviteRule} />
          <p className={s.inviteDate}>{dateRange(view.date, view.endDate)}</p>
          <p className={s.inviteVenue}>
            {view.venue}
            <span>{view.city}</span>
          </p>
          {view.address && <p className={s.inviteAddress}>{view.address}</p>}

          {events.length > 0 && (
            <section className={s.inviteEvents} aria-labelledby="invite-events">
              <h2 id="invite-events" className={s.smallCaps}>
                {events.length === 1 ? 'Your celebration' : `Your ${events.length} celebrations`}
              </h2>
              <ul>
                {events.map((e) => (
                  <li key={e.id}>
                    <span className={s.ieName}>{e.name}</span>
                    <span className={s.ieMeta}>
                      {valid(e.start) ? <time dateTime={e.start}>{dayShort(e.start)} · {hm(e.start)}</time> : null}
                      {e.venuePending ? <span>Venue to be confirmed</span> : hallById.get(e.hallId) ? <span>{hallById.get(e.hallId)!.name}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <fieldset className={s.rsvp} disabled={!canAct}>
            <legend className={s.rsvpLegend}>
              <span className={s.serifH2}>{responded ? 'Your reply' : 'Kindly reply'}</span>
              <span className={s.rsvpStatus}>
                {responded && <Check size={15} aria-hidden="true" />} {RSVP_STATUS[guest.rsvp]}
              </span>
            </legend>
            <div className={s.rsvpOptions}>
              {RSVP_OPTIONS.map((o) => {
                const on = guest.rsvp === o.value
                const isPending = pending === `rsvp-${o.value}`
                return (
                  <button
                    key={o.value}
                    type="button"
                    className={`${s.rsvpBtn} ${on ? s.rsvpOn : ''}`}
                    aria-pressed={on}
                    onClick={async () => {
                      if (on || await run(`rsvp-${o.value}`, { type: 'rsvp', guestId: guest.id, rsvp: o.value })) go('today')
                    }}
                  >
                    <span className={s.rsvpMark} aria-hidden="true">
                      {on && <Check size={14} strokeWidth={2.5} />}
                    </span>
                    <span className={s.rsvpLabel}>
                      {o.label}
                      <span>{isPending ? 'Sending…' : o.note}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            {offline && <p className={s.hint}>You’re offline. Reconnect to send your reply.</p>}
            {guest.rsvp === 'declining' && (
              <p className={s.hint}>Your hosts will see your reply and review your seat. You can change your answer here any time.</p>
            )}
          </fieldset>

          {responded && (
            <button type="button" className={s.primary} onClick={() => go('today')}>
              Continue to your day <ArrowRight size={18} aria-hidden="true" />
            </button>
          )}
          <p className={s.private}>This link is just for you. Please keep it to yourself.</p>
        </div>
      </div>
    </article>
  )
}

/* ───────────────────────── Today ───────────────────────── */

function TodayView(p: Shared) {
  const { view, steps, hero, now, changes, go, headRef, travel, stay } = p
  const { guest } = view
  const h = valid(now) ? hourOf(now) : 12
  const greeting = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
  const todayKey = valid(now) ? dayKey(now) : ''
  let ahead = steps.filter((x) => x !== hero && ms(valid(x.end) ? x.end : x.at) > ms(now))
  const todayOnly = ahead.filter((x) => dayKey(x.at) === todayKey)
  const aheadLabel = todayOnly.length ? 'Later today' : 'Coming up'
  ahead = (todayOnly.length ? todayOnly : ahead).slice(0, 5)

  return (
    <div className={s.page}>
      <header className={s.pageHead}>
        <p className={s.eyebrow}>{valid(now) ? `${dayLong(now)} · ${hm(now)} IST` : 'Today'}</p>
        <h1 ref={headRef} tabIndex={-1} className={s.h1}>
          {greeting}, {firstName(guest.name)}
        </h1>
      </header>

      {guest.rsvp !== 'attending' && (
        <section className={s.replyCard}>
          <p>
            {guest.rsvp === 'declining'
              ? 'You’ve sent your regrets. Your hosts can see your reply.'
              : guest.rsvp === 'unsure'
                ? 'You told your hosts you’re not sure yet. A final reply helps them keep your seat.'
                : 'Your hosts haven’t had your reply yet. It helps them keep your seat.'}
          </p>
          <button type="button" className={s.secondary} onClick={() => go('invite')}>
            {guest.rsvp === 'declining' ? 'Change reply' : 'Reply now'}
          </button>
        </section>
      )}

      <div className={s.todayGrid}>
        <div className={s.colMain}>
          {hero ? <HeroCard {...p} step={hero} /> : <NothingAhead {...p} />}

          {travel.notices.length > 0 && <TravelUpdates {...p} />}

          {changes.length > 0 && <ChangeNotice {...p} />}

          {ahead.length > 0 && (
            <section className={s.section} aria-labelledby="ahead-h">
              <h2 id="ahead-h" className={s.smallCaps}>{aheadLabel}</h2>
              <ol className={s.line}>
                {ahead.map((x) => (
                  <StepRow key={x.key} {...p} step={x} compact />
                ))}
              </ol>
              <button type="button" className={s.textBtn} onClick={() => go('schedule')}>
                Full schedule <ArrowRight size={16} aria-hidden="true" />
              </button>
            </section>
          )}
        </div>

        <aside className={s.colSide} aria-label="Travel, stay and help">
          {guest.rsvp !== 'declining' && <DelayCard {...p} />}
          {stay && <StayCard {...p} />}
          <HelpCard {...p} />
        </aside>
      </div>
    </div>
  )
}

function NothingAhead({ view, events }: Shared) {
  return (
    <section className={s.heroCard}>
      <p className={s.heroEyebrow}>Nothing else planned</p>
      <p className={s.heroTitle}>
        {events.length ? 'All of your celebrations have finished.' : 'Your hosts haven’t added events for you yet.'}
      </p>
      <p className={s.muted}>
        Thank you for celebrating with {view.couple}.
      </p>
    </section>
  )
}

function HeroCard(p: Shared & { step: Step }) {
  const { step, view, now, hallById, assignFor, openRoute, changedIds, travel, stay } = p
  const { ride } = view.guest
  const rel = relative(step.at, now)
  const ongoing = step.kind === 'event' && ms(step.at) <= ms(now)
  const eyebrow = ongoing ? 'Happening now' : `Next · ${rel}`

  let icon: ReactNode = <CalendarDays aria-hidden="true" />
  let title: ReactNode = ''
  let body: ReactNode = null
  let actions: ReactNode = null

  if (step.kind === 'pickup' || step.kind === 'train') {
    icon = step.kind === 'pickup' ? <CarTaxiFront aria-hidden="true" /> : <TrainFront aria-hidden="true" />
    title =
      step.kind === 'pickup'
        ? `Meet your cab${ride?.point ? ` at ${ride.point}` : ''}`
        : `Your train arrives${ride?.station ? ` at ${ride.station}` : ''}`
    const hasCab = !travel.cabCancelled && valid(ride?.pickup)
    body = (
      <>
        <dl className={s.details}>
          {travel.arrival && (
            <Detail label="Train">
              {ride?.train ? `${ride.train} · ` : ''}
              {travel.delay ? 'now around ' : 'arrives '}
              {hm(travel.arrival)}
              {ride?.station && step.kind === 'pickup' ? ` at ${ride.station}` : ''}
            </Detail>
          )}
          {travel.delay ? (
            <Detail label="Running late">
              {travel.delay} min · due {hm(travel.scheduled)}
            </Detail>
          ) : null}
          {step.kind === 'pickup' && (
            <>
              <Detail label="Driver">{ride?.driver ?? <span className={s.muted}>Details to follow</span>}</Detail>
              {ride?.plate && (
                <Detail label="Cab">
                  <span className={s.plate}>{ride.plate}</span>
                </Detail>
              )}
            </>
          )}
          {step.kind === 'train' && hasCab && travel.cabHeld && (
            <Detail label="Cab">
              <span className={s.held}>On hold</span> · booked for {hm(ride?.pickup)}
              {ride?.point ? ` at ${ride.point}` : ''}
            </Detail>
          )}
        </dl>
        {step.kind === 'train' && travel.cabHeld && (
          <p className={s.notice2}>
            <CircleAlert size={16} aria-hidden="true" /> Don’t go to the pickup yet. {hostName(view)} will confirm a new time with you.
          </p>
        )}
        {step.kind === 'train' && !hasCab && (
          <p className={s.notice2}>
            {travel.cabCancelled
              ? `Your cab was cancelled. ${hostName(view)} will arrange another. The new pickup will appear here.`
              : 'Your cab isn’t assigned yet. Pickup details will appear here once your hosts add them.'}
          </p>
        )}
      </>
    )
    const href = step.kind === 'pickup' && ride?.contact ? contactHref(ride.contact) : undefined
    const hostHref = view.contact ? contactHref(view.contact) : undefined
    const needsHost = step.kind === 'train' && (travel.cabHeld || travel.cabCancelled)
    actions = <> {href ? (
      <a className={s.secondary} href={href}>
        <Phone size={17} aria-hidden="true" /> Call {ride?.driver ? firstName(ride.driver) : 'driver'}
      </a>
    ) : needsHost && hostHref ? (
      <a className={s.secondary} href={hostHref}>
        <Phone size={17} aria-hidden="true" /> Call {view.host ? firstName(view.host) : 'your hosts'}
      </a>
    ) : null}
    <MapLink query={`${view.venue}, ${view.address || view.city}`} label="Directions to property" />
    </>
  } else if (step.kind === 'event' && step.event) {
    const e = step.event
    const hall = hallById.get(e.hallId)
    const a = assignFor.get(e.id)
    icon = <Armchair aria-hidden="true" />
    title = e.venuePending ? e.name+' · Venue to be confirmed' : `${e.name}${hall ? ` · ${hall.name}` : ''}`
    body = (
      <dl className={s.details}>
        <Detail label="Until">{hm(e.end)}</Detail>
        {hall?.entrance && <Detail label="Enter by">{hall.entrance}</Detail>}
        <Detail label="Your seat">{seatState(e, a)}</Detail>
      </dl>
    )
    actions = e.venuePending ? <p>Wait for new directions or contact {view.host} {view.contact}.</p> : (
      <>
        <button type="button" className={s.primary} onClick={() => openRoute(e.id)}>
          <Route size={18} aria-hidden="true" />{' '}
          {changedIds.has(e.id) ? 'Open revised route' : a && e.seated ? 'Route to your seat' : 'View venue'}
        </button>
        <MapLink query={`${view.venue}, ${view.address || view.city}`} label="Directions" />
      </>
    )
  } else if (step.kind === 'checkin' && stay) {
    icon = <BedDouble aria-hidden="true" />
    title = `Check in at ${stay.hotel}`
    body = (
      <dl className={s.details}>
        <Detail label="Room">{stay.room ?? <span className={s.muted}>Shown here once released</span>}</Detail>
        {stay.address && <Detail label="Address">{stay.address}</Detail>}
      </dl>
    )
    actions = <MapLink query={`${stay.hotel}, ${stay.address ?? view.city}`} label="Directions to hotel" />
  } else if (step.kind === 'departure' && stay) {
    icon = <Luggage aria-hidden="true" />
    title = 'Your next departure'
    body = (
      <dl className={s.details}>
        <Detail label="From">{stay.hotel}</Detail>
        <Detail label="Day">{dayLong(step.at)}</Detail>
      </dl>
    )
  }

  return (
    <section className={s.heroCard} aria-labelledby="hero-title">
      <p className={s.heroEyebrow}>
        <span className={s.heroIcon}>{icon}</span>
        {eyebrow}
      </p>
      <p className={s.heroTime}>
        <time dateTime={step.at}>{hm(step.at)}</time>
        <span>IST</span>
      </p>
      <h2 id="hero-title" className={s.heroTitle}>{title}</h2>
      {body}
      {actions && <div className={s.actions}>{actions}</div>}
      {step.kind === 'pickup' && ride?.point && ride.station && (
        <p className={s.tiny}>
          {ride.point} is at {ride.station}, not at the venue. Your cab brings you on from there.
        </p>
      )}
    </section>
  )
}

function seatState(e: WeddingEvent, a?: Assignment) {
  if (!e.seated) return 'Open seating'
  if (a) return seatLabel(a)
  return 'Being arranged by your hosts'
}

function ChangeNotice({ view, changes, steps, now, assignFor, openRoute, changeHeadline, hallById, travel }: Shared) {
  const latest = changes[0]
  const a = assignFor.get(latest.eventId)
  // A cab that was rebooked, cancelled or put on hold has its own story: never list it as "still the same".
  const unchanged = steps.filter(
    (x) =>
      ms(x.at) > ms(now) &&
      ((x.kind === 'pickup' && !x.held && !travel.cabTouched) ||
        (x.kind === 'event' && x.event && !changes.some((c) => c.eventId === x.event!.id))),
  )
  return (
    <section className={s.change} aria-labelledby="change-h">
      <p className={s.changeEyebrow}>
        <Route size={16} aria-hidden="true" /> Plan updated · {hm(latest.at)} IST
      </p>
      <h2 id="change-h" className={s.changeTitle}>{changeHeadline(latest)}</h2>
      {a && <p className={s.changeSeat}>Your seat is now <strong>{seatLabel(a)}</strong></p>}
      <button type="button" className={s.primary} onClick={() => openRoute(latest.eventId)}>
        Open revised route <ArrowRight size={18} aria-hidden="true" />
      </button>
      {unchanged.length > 0 && (
        <div className={s.unchanged}>
          <p className={s.smallCaps}>Still the same</p>
          <ul>
            {unchanged.map((x) => (
              <li key={x.key}>
                <Check size={15} aria-hidden="true" />
                <span>
                  {x.kind === 'pickup'
                    ? `Cab pickup ${hm(x.at)}${view.guest.ride?.point ? ` · ${view.guest.ride.point}` : ''}`
                    : `${x.event!.name} ${hm(x.at)}${hallById.get(x.event!.hallId) ? ` · ${hallById.get(x.event!.hallId)!.name}` : ''}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {changes.length > 1 && (
        <details className={s.earlier}>
          <summary>Earlier updates ({changes.length - 1})</summary>
          <ul>
            {changes.slice(1).map((c) => (
              <li key={changeKey(c)}>
                {changeHeadline(c)} · {hm(c.at)} IST
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function StepRow({ step, view, now, hallById, assignFor, changedIds, hallName, changes, openRoute, compact, travel, stay }: Shared & { step: Step; compact?: boolean }) {
  const { ride } = view.guest
  const past = ms(valid(step.end) ? step.end : step.at) <= ms(now)
  const live = step.kind === 'event' && ms(step.at) <= ms(now) && !past
  const cls = `${s.stepRow} ${step.kind === 'event' ? s.stepEvent : s.stepTravel} ${past ? s.stepPast : ''} ${live ? s.stepLive : ''}`

  if (step.kind === 'event' && step.event) {
    const e = step.event
    const hall = hallById.get(e.hallId)
    const a = assignFor.get(e.id)
    const change = changes.find((c) => c.eventId === e.id)
    return (
      <li className={cls}>
        <span className={s.dot} aria-hidden="true" />
        <p className={s.stepTime}>
          <time dateTime={e.start}>{hm(e.start)}</time>
          {valid(e.end) && !compact && <span>– {hm(e.end)}</span>}
        </p>
        <div className={s.stepBody}>
          <h3 className={s.stepTitle}>
            {e.name}
            {live && <span className={s.liveTag}>Now</span>}
          </h3>
          <p className={s.stepMeta}>
            {hall ? hall.name : 'Venue to be confirmed'}
            {hall && <span> · {hall.indoor ? 'Indoors' : 'Open air'}</span>}
          </p>
          {change && (
            <p className={s.movedTag}>
              <Route size={14} aria-hidden="true" /> Moved · was {hallName(change.before)}
            </p>
          )}
          {!compact && (
            <>
              <dl className={s.detailsInline}>
                {hall?.entrance && (
                  <Detail label="Enter by">
                    <DoorOpen size={14} aria-hidden="true" /> {hall.entrance}
                  </Detail>
                )}
                <Detail label="Seat">
                  <Armchair size={14} aria-hidden="true" /> {seatState(e, a)}
                </Detail>
              </dl>
              {!past && !e.venuePending && (
                <div className={s.actions}>
                  <button type="button" className={changedIds.has(e.id) ? s.primarySm : s.secondarySm} onClick={() => openRoute(e.id)}>
                    <Route size={16} aria-hidden="true" />
                    {changedIds.has(e.id) ? 'Open revised route' : a && e.seated ? 'Route to seat' : 'View venue'}
                  </button>
                  <MapLink query={`${view.venue}, ${view.address || view.city}`} label="Directions" />
                </div>
              )}
            </>
          )}
          {compact && <p className={s.stepSeat}>{seatState(e, a)}</p>}
        </div>
      </li>
    )
  }

  let icon: ReactNode = null
  let title = ''
  let meta = ''
  let flag: ReactNode = null
  if (step.kind === 'train') {
    icon = <TrainFront size={16} aria-hidden="true" />
    title = `Train ${ride?.train ? `${ride.train} ` : ''}arrives`
    meta = [ride?.station, travel.delay ? `due ${hm(travel.scheduled)}` : ''].filter(Boolean).join(' · ')
    if (travel.delay) flag = <p className={s.lateTag}><Hourglass size={14} aria-hidden="true" /> {travel.delay} min late</p>
  } else if (step.kind === 'pickup') {
    icon = <CarTaxiFront size={16} aria-hidden="true" />
    title = `Cab pickup${ride?.point ? ` · ${ride.point}` : ''}`
    meta = step.held
      ? `${travel.heldReason}. ${hostName(view)} will confirm a new pickup.`
      : [ride?.driver, ride?.plate].filter(Boolean).join(' · ') || 'Driver details to follow'
    if (step.held) flag = <p className={s.lateTag}><CircleAlert size={14} aria-hidden="true" /> On hold · don’t go yet</p>
  } else if (step.kind === 'checkin') {
    icon = <BedDouble size={16} aria-hidden="true" />
    title = `Hotel check-in`
    meta = [stay?.hotel, stay?.room ? `Room ${stay.room}` : ''].filter(Boolean).join(' · ')
  } else if (step.kind === 'departure') {
    icon = <Luggage size={16} aria-hidden="true" />
    title = 'Next departure'
    meta = stay?.hotel ? `From ${stay.hotel}` : ''
  }
  return (
    <li className={cls}>
      <span className={s.dot} aria-hidden="true" />
      <p className={`${s.stepTime} ${step.held ? s.stepHeld : ''}`}>
        <time dateTime={step.at}>{hm(step.at)}</time>
      </p>
      <div className={s.stepBody}>
        <h3 className={s.stepTitleSm}>
          <span className={s.stepIcon}>{icon}</span>
          {title}
          {past && <span className={s.sr}> (done)</span>}
        </h3>
        {meta && <p className={s.stepMeta}>{meta}</p>}
        {!past && flag}
      </div>
    </li>
  )
}

function DelayCard({ view, canAct, pending, offline, run, travel }: Shared) {
  const { guest } = view
  const [minutes, setMinutes] = useState<number | null>(null)
  const [sent, setSent] = useState<number | null>(null)
  const current = travel.delay

  return (
    <section className={s.card} aria-labelledby="delay-h">
      <h2 id="delay-h" className={s.cardTitle}>
        <Hourglass size={17} aria-hidden="true" /> Running late?
      </h2>
      {current ? (
        <p className={s.cardText}>
          Your hosts know you’re running about <strong>{current} min</strong> late
          {travel.arrival ? <>, arriving around <strong>{hm(travel.arrival)}</strong></> : null}.
        </p>
      ) : (
        <p className={s.cardText}>Pick roughly how late and we’ll let your hosts know. Nothing is rebooked automatically.</p>
      )}
      <fieldset className={s.chips} disabled={!canAct}>
        <legend className={s.sr}>How late will you be?</legend>
        {DELAYS.map((m) => (
          <button key={m} type="button" className={`${s.chip} ${minutes === m ? s.chipOn : ''}`} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
            {m} min
          </button>
        ))}
      </fieldset>
      <button
        type="button"
        className={s.secondary}
        disabled={!canAct || minutes === null}
        onClick={async () => {
          if (minutes === null) return
          if (await run('delay', { type: 'delay', guestId: guest.id, minutes })) {
            setSent(minutes)
            setMinutes(null)
          }
        }}
      >
        {pending === 'delay' ? 'Sending…' : 'Tell my hosts'}
      </button>
      <p className={s.hint} aria-live="polite">
        {offline ? 'You’re offline. Reconnect to send.' : sent ? `Sent · ${sent} min late.` : ''}
      </p>
    </section>
  )
}

function StayCard({ view, stay: maybe }: Shared) {
  const stay = maybe!
  return (
    <section className={s.card} aria-labelledby="stay-h">
      <h2 id="stay-h" className={s.cardTitle}>
        <BedDouble size={17} aria-hidden="true" /> Your stay
      </h2>
      <p className={s.cardName}>{stay.hotel}</p>
      <dl className={s.details}>
        {stay.address && <Detail label="Address">{stay.address}</Detail>}
        {valid(stay.checkIn) && <Detail label="Check-in">{dayShort(stay.checkIn)} · {hm(stay.checkIn)}</Detail>}
        <Detail label="Room">{stay.room ?? <span className={s.muted}>Shown once released</span>}</Detail>
        {valid(stay.departure) && <Detail label="Departure">{dayShort(stay.departure)} · {hm(stay.departure)}</Detail>}
      </dl>
      <MapLink query={`${stay.hotel}, ${stay.address ?? view.city}`} label="Directions to hotel" />
    </section>
  )
}

function HelpCard({ view }: Shared) {
  const href = view.contact ? contactHref(view.contact) : undefined
  return (
    <section className={`${s.card} ${s.helpCard}`} aria-labelledby="help-h">
      <h2 id="help-h" className={s.cardTitle}>
        <LifeBuoy size={17} aria-hidden="true" /> Need a hand?
      </h2>
      <p className={s.cardText}>
        {view.host ? <><strong>{view.host}</strong> is looking after guests and can help with travel, your room or your seat.</> : 'Your hosts can help with travel, your stay or your seat.'}
      </p>
      {href ? (
        <a className={s.secondary} href={href}>
          <Phone size={17} aria-hidden="true" /> {view.contact}
        </a>
      ) : view.contact ? (
        <p className={s.cardText}>{view.contact}</p>
      ) : null}
    </section>
  )
}

function hostName(view: GuestView, mid = false) {
  return view.host ? firstName(view.host) : mid ? 'your hosts' : 'Your hosts'
}

function TravelUpdates({ view, travel, compact }: Shared & { compact?: boolean }) {
  const hostHref = view.contact ? contactHref(view.contact) : undefined
  const open = travel.notices.some((n) => n.status === 'cancelled') || travel.cabHeld
  const id = compact ? 'travel-s-h' : 'travel-h'
  return (
    <section className={`${s.travel} ${compact ? s.travelCompact : ''}`} aria-labelledby={id}>
      <h2 id={id} className={s.travelHead} tabIndex={-1}>
        <Route size={16} aria-hidden="true" /> Travel updates
      </h2>
      <ul className={s.travelList}>
        {travel.notices.map((n) => {
          const Icon = TRAVEL_ICON[n.kind]
          const cancelled = n.status === 'cancelled'
          return (
            <li key={travelKey(n)} className={`${s.travelItem} ${cancelled ? s.travelCancelled : ''}`}>
              <span className={s.travelIcon} aria-hidden="true">
                <Icon size={18} />
              </span>
              <div className={s.travelBody}>
                <p className={s.travelMeta}>
                  <span className={cancelled ? s.statusCancelled : s.statusConfirmed}>
                    {cancelled ? <CircleAlert size={13} aria-hidden="true" /> : <CircleCheck size={13} aria-hidden="true" />}
                    {TRAVEL_LABEL[n.kind]} {cancelled ? 'cancelled' : 'confirmed'}
                  </span>
                  <time dateTime={n.at}>{hm(n.at)} IST</time>
                </p>
                {!cancelled && <h3 className={s.travelTitle}>{n.title.split(' · ').slice(1).join(' · ') || n.title}</h3>}
                {n.detail && <p className={s.travelDetail}>{n.detail}</p>}
                {n.reference && (
                  <details className={s.reservation}>
                    <summary>Simulated reservation</summary>
                    <p>
                      Booking reference <strong className={s.refCode}>{n.reference}</strong>. Your hosts keep the record of this booking.
                    </p>
                  </details>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {open && (
        <p className={s.travelHelp}>
          {travel.cabHeld
            ? `Please don’t go to the pickup point until you hear from ${hostName(view, true)} with a new time. `
            : `${hostName(view)} will arrange the next step and update this page. `}
          {hostHref ? (
            <>
              Need it sooner? Call <a href={hostHref}>{view.contact}</a>.
            </>
          ) : view.contact ? (
            <>Need it sooner? Contact {view.contact}.</>
          ) : null}
        </p>
      )}
    </section>
  )
}

/* ───────────────────────── Schedule ───────────────────────── */

function ScheduleView(p: Shared) {
  const { steps, events, headRef, view, travel } = p
  const days: { key: string; label: string; items: Step[] }[] = []
  for (const x of steps) {
    const k = dayKey(x.at)
    let d = days.find((y) => y.key === k)
    if (!d) days.push((d = { key: k, label: dayLong(x.at), items: [] }))
    d.items.push(x)
  }
  return (
    <div className={`${s.page} ${s.narrow}`}>
      <header className={s.pageHead}>
        <p className={s.eyebrow}>{events.length === 1 ? 'One celebration' : `${events.length} celebrations`} · {view.city}</p>
        <h1 ref={headRef} tabIndex={-1} className={s.h1}>Your schedule</h1>
      </header>
      {travel.notices.length > 0 && <TravelUpdates {...p} compact />}
      {days.length === 0 && <p className={s.muted}>Your hosts haven’t added any events for you yet.</p>}
      {days.map((d) => (
        <section key={d.key} className={s.day} aria-labelledby={`day-${d.key}`}>
          <h2 id={`day-${d.key}`} className={s.dayTitle}>{d.label}</h2>
          <ol className={s.line}>
            {d.items.map((x) => (
              <StepRow key={x.key} {...p} step={x} />
            ))}
          </ol>
        </section>
      ))}
      {view.guest.ride && (travel.cabCancelled || !view.guest.ride.pickup) && (
        <p className={s.notice2}>
          <CarTaxiFront size={16} aria-hidden="true" />{' '}
          {travel.cabCancelled
            ? `Your cab was cancelled. ${hostName(view)} will arrange another. The new pickup will appear here.`
            : 'Your cab isn’t assigned yet. Pickup details will appear here.'}
        </p>
      )}
    </div>
  )
}

/* ───────────────────────── Venue ───────────────────────── */

function VenueView(
  p: Shared & {
    eventId: string | null
    setEventId: (id: string) => void
    hallOverride: string | null
    setHallOverride: (id: string | null) => void
  },
) {
  const { view, events, hallById, assignFor, changes, hallName, now, headRef, eventId, setEventId, hallOverride, setHallOverride } = p
  const upcoming = events.find((e) => ms(valid(e.end) ? e.end : e.start) > ms(now))
  const selected = events.find((e) => e.id === eventId) ?? upcoming ?? events[0]
  const eventHall = selected ? hallById.get(selected.hallId) : undefined
  const overrideHall = hallOverride ? hallById.get(hallOverride) : undefined
  const hall = selected?.venuePending ? undefined : overrideHall ?? eventHall ?? view.halls[0]
  const a = selected ? assignFor.get(selected.id) : undefined
  const showingEventHall = !overrideHall || overrideHall.id === eventHall?.id
  const onSeatHall = !!a && !!selected?.seated && !!hall && showingEventHall && a.hallId === hall.id
  const change = selected ? changes.find((c) => c.eventId === selected.id) : undefined

  return (
    <div className={`${s.page} ${s.wide}`}>
      <header className={s.pageHead}>
        <p className={s.eyebrow}>{view.city}</p>
        <h1 ref={headRef} tabIndex={-1} className={s.h1}>{view.venue}</h1>
        {view.address && <p className={s.address}>{view.address}</p>}
        <div className={s.actions}>
          <MapLink query={`${view.venue}, ${view.address || view.city}`} label="Directions to the venue" />
        </div>
      </header>

      {events.length > 1 && (
        <div className={s.eventSwitch} role="group" aria-label="Choose an event">
          {events.map((e) => (
            <button
              key={e.id}
              type="button"
              className={`${s.switchBtn} ${selected?.id === e.id ? s.switchOn : ''}`}
              aria-pressed={selected?.id === e.id}
              onClick={() => setEventId(e.id)}
            >
              <span>{e.name}</span>
              <span className={s.switchMeta}>{valid(e.start) ? `${dayShort(e.start)} · ${hm(e.start)}` : ''}</span>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <section data-pin="" className={s.seatPin} aria-live="polite">
          <div>
            <p className={s.smallCaps}>
              {selected.name}
              {eventHall ? ` · ${eventHall.name}` : ''}
            </p>
            <p className={s.seatBig}>{selected.venuePending ? 'Venue to be confirmed' : seatState(selected, a)}</p>
            <p className={s.seatMeta}>
              {eventHall?.entrance && (
                <span>
                  <DoorOpen size={15} aria-hidden="true" /> Enter by {eventHall.entrance}
                </span>
              )}
              {!selected.venuePending && view.guest.stepFree && (
                <span>
                  <Accessibility size={15} aria-hidden="true" /> Step-free route
                </span>
              )}
            </p>
          </div>
          {overrideHall && overrideHall.id !== eventHall?.id && (
            <button type="button" className={s.secondarySm} onClick={() => setHallOverride(null)}>
              Back to {a && selected.seated ? 'your seat' : selected.name}
            </button>
          )}
        </section>
      )}

      {change && (
        <p className={s.revised}>
          <Route size={17} aria-hidden="true" />
          <span>
            <strong>Revised route.</strong> {selected?.name} is now in {hallName(change.after)}, previously {hallName(change.before)}. The route below is current as of {hm(change.at)} IST.
          </span>
        </p>
      )}

      {hall ? (
        <div className={s.navWrap} data-target={eventId ? "seat" : "map"}>
          <Navigation
            hall={hall}
            assignment={onSeatHall ? a : undefined}
            halls={view.halls}
            stepFree={view.guest.stepFree}
            mode={onSeatHall && eventId ? 'seat' : 'overview'}
            onHall={(id) => setHallOverride(id === eventHall?.id ? null : id)}
          />
        </div>
      ) : (
        <p className={s.muted}>{selected?.venuePending?'The previous reservation was cancelled. A new route will appear here when confirmed.':'The venue map isn’t available yet. Your hosts can guide you on arrival.'}</p>
      )}

      <p className={s.tiny}>
        Can’t find your way? {view.host ? `Call ${view.host}` : 'Call your hosts'}
        {view.contact && contactHref(view.contact) ? (
          <>
            {' '}on <a href={contactHref(view.contact)}>{view.contact}</a>
          </>
        ) : null}
        .
      </p>
    </div>
  )
}
