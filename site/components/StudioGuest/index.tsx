'use client'

import { useEffect, useRef, useState } from 'react'
import { BedDouble, CalendarRange, ChevronRight, Eye, Images, Mail, MapPin, Sparkles, Sun, WifiOff, X } from 'lucide-react'
import type { Act, Action, GuestView } from '@/lib/types'
import { checkInText, roomName } from '@/lib/locations'
import { itinerary, type Detail, type Go, type GuestPage } from './itinerary'
import { Access, Contact, Modal, TripDetails, rsvpText } from './Parts'
import { Delay, Reply } from './Forms'
import Memories from '../Memories'
import Invitation, { Lotus } from './Invitation'
import { Schedule, Route } from './Route'
import Today, { Agenda } from './Today'
import Concierge from './Concierge'
import styles from './guest.module.css'

type Props = {
  w: GuestView
  act: Act
  version: number
  initialPage?: GuestPage
  busy?: boolean
  offline?: boolean
  lastSync?: string
  refresh?: () => void
  preview?: string
  onClose?: () => void
}
const destinations = [
  ['today', 'Today', Sun],
  ['events', 'Schedule', CalendarRange],
  ['venue', 'My seat', MapPin],
  ['memories', 'Memories', Images],
  ['invite', 'Invitation', Mail],
] as const

export default function GuestExperience({
  w,
  act,
  version,
  initialPage,
  offline = false,
  busy = false,
  lastSync,
  refresh,
  preview,
  onClose,
}: Props) {
  const g = w.guest
  const key = 'baraatos:guest:' + w.invitationKey + ':' + g.id + ':invitation-seen'
  const [page, setPage] = useState<GuestPage>(() => {
    if (initialPage) return initialPage
    try {
      return localStorage.getItem(key) ? 'today' : 'invite'
    } catch {
      return 'invite'
    }
  })
  const [eventId, setEvent] = useState<string>()
  const [detail, setDetail] = useState<Detail | 'chat' | 'contact'>()
  const [message, notice] = useState('')
  const [saving, setSaving] = useState(false)
  const main = useRef<HTMLElement>(null)
  const trip = itinerary(w)
  useEffect(() => {
    if (page === 'invite' && !preview) {
      try {
        localStorage.setItem(key, '1')
      } catch {
        /* Private browsing may disable storage. */
      }
    }
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [page, key, preview])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => notice(''), 5100)
    return () => clearTimeout(timer)
  }, [message])
  if (page === 'access') return <Access error="Ask your host for a fresh invitation." onClose={onClose} />

  function close() {
    setDetail(undefined)
  }
  const go: Go = (next, id) => {
    close()
    if (id) setEvent(id)
    setPage(next)
  }
  async function save(action: Extract<Action, { type: 'rsvp' | 'delay' }>) {
    if (busy || saving || offline) return
    setSaving(true)
    try {
      await act(action)
      go('today')
      notice(
        action.type === 'rsvp'
          ? 'Reply saved · ' + rsvpText[action.rsvp]
          : 'Delay reported · ' + action.minutes + ' min',
      )
    } catch (error) {
      notice(error instanceof Error ? error.message : 'Could not save your change. Please try again.')
    } finally {
      setSaving(false)
    }
  }
  async function share(eventId: string, next: boolean) {
    if (busy || saving || offline || preview) return
    setSaving(true)
    try {
      await act({ type: 'shareName', eventId, share: next })
      notice(next ? 'Your table can now see your name.' : 'Your name is hidden from your table.')
    } catch (error) {
      notice(error instanceof Error ? error.message : 'Could not save your choice. Please try again.')
    } finally {
      setSaving(false)
    }
  }
  const forms = { w, trip, busy: busy || saving, offline, go, save, preview }
  const nav = destinations.map(([target, label, Icon]) => (
    <button
      key={target}
      className={'nav ' + (page === target ? 'on' : '')}
      onClick={() => go(target)}
      aria-current={page === target ? 'page' : undefined}
    >
      <Icon size={17} />
      {label}
    </button>
  ))
  const ask = (
    <button
      className={'txt ' + (preview ? styles.ask : styles.headerAsk)}
      onClick={() => setDetail('chat')}
      aria-haspopup="dialog"
    >
      <Sparkles size={17} />
      Ask BaraatOS
    </button>
  )
  const room = trip.stay && (
    <button className="stayKey" onClick={() => setDetail('stay')} aria-haspopup="dialog">
      <BedDouble size={21} />
      <span>
        <strong>{roomName(trip.stay)}</strong>
        <small>
          {trip.stay.hotel} · {trip.waiting ? 'Check-in to confirm' : checkInText(g)}
        </small>
      </span>
      <ChevronRight size={17} />
    </button>
  )
  const agenda = <Agenda w={w} trip={trip} go={go} show={setDetail} />
  const shared = { w, trip, go, room, ask: preview && ask }
  const content =
    page === 'memories' ? (
      <Memories key={w.invitationKey} invitationKey={w.invitationKey} preview={preview} guestId={g.id} offline={offline} />
    ) : page === 'invite' ? (
      <Invitation w={w} go={go} />
    ) : page === 'rsvp' ? (
      <Reply key={g.rsvp} {...forms} />
    ) : page === 'delay' ? (
      <Delay key={trip.ride?.delay} {...forms} agenda={agenda} />
    ) : page === 'events' ? (
      <Schedule {...shared} />
    ) : page === 'venue' ? (
      <Route
        w={offline ? { ...w, tables: [] } : w}
        trip={trip}
        go={go}
        eventId={eventId}
        onShare={offline ? undefined : share}
        saving={busy || saving}
        preview={!!preview}
      />
    ) : (
      <Today {...shared} show={setDetail} agenda={agenda} notice={notice} />
    )
  return (
    <div className={'app D guest page-' + page + ' ' + styles.surface} data-paint={w.paint || 0}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="guestHeader">
        <button className="coupleMark" onClick={() => go('invite')}>
          <Lotus size={32} />
          <span>{w.couple}</span>
        </button>
        <nav aria-label="Your invitation">{nav}</nav>
        {onClose ? (
          <button className="txt" onClick={onClose}>
            <Eye size={17} />
            Organizer
          </button>
        ) : (
          ask
        )}
      </header>
      <nav className="mobileNav" aria-label="Your invitation">
        {nav}
      </nav>
      {offline && (
        <div className={styles.offline} role="status">
          <WifiOff size={17} />
          Offline · {lastSync ? 'Last updated ' + lastSync + ' IST' : 'Your plan may have changed'}
          <button className="txt" onClick={refresh}>
            Retry
          </button>
        </div>
      )}
      <main key={page} ref={main} tabIndex={-1} id="main">
        <div className="guestWrap">
          {content}
          {detail && detail !== 'chat' && detail !== 'contact' && (
            <TripDetails key={w.revision} detail={detail} close={close} w={w} trip={trip} go={go} />
          )}
        </div>
      </main>
      <Concierge
        key={w.revision}
        open={detail === 'chat'}
        version={version}
        w={w}
        preview={preview}
        go={go}
        close={close}
        offline={offline}
        refresh={refresh}
        contact={() => setDetail('contact')}
      />
      {detail === 'contact' && (
        <Modal title={w.host} subtitle="Your host" onClose={close}>
          <p>
            {w.contact || 'No phone listed'}
            {w.demo && ' · Demo only'}
          </p>
          <div className="space">
            {w.demo || !w.contact ? (
              <button className="btn" onClick={close}>
                Done
              </button>
            ) : (
              <Contact w={w} cls="btn" notice={notice} />
            )}
          </div>
        </Modal>
      )}
      {message && (
        <button role="status" className="toast" onClick={() => notice('')}>
          {message}
          <X size={17} />
        </button>
      )}
    </div>
  )
}
