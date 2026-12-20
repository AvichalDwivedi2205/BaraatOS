import { useEffect, useRef, type ReactNode } from 'react'
import { ExternalLink, LockKeyhole, MapPin, Phone, X } from 'lucide-react'
import type { GuestView } from '@/lib/types'
import { checkInText, floorName, localAddress } from '@/lib/locations'
import { clockText, displayTimes, type Detail, type Go, type itinerary } from './itinerary'
import styles from './guest.module.css'

export const rsvpText = {
  attending: 'Attending',
  declining: 'Declined',
  pending: 'Awaiting reply',
  unsure: 'Not sure yet',
}

export function Panel({
  children,
  title,
  action,
  cls = '',
}: {
  children: ReactNode
  title?: string
  action?: ReactNode
  cls?: string
}) {
  return (
    <section className={'panel ' + cls}>
      {title && (
        <div className="rowHead">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function Summary({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="summary">
      {items.map(
        ([label, value]) =>
          value && (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ),
      )}
    </dl>
  )
}

export function Access({ error, onClose, retry }: { error?: string; onClose?: () => void; retry?: () => void }) {
  return (
    <div className={'app D guest ' + styles.access}>
      <main role="status">
        {error ? (
          <LockKeyhole />
        ) : (
          <span className={styles.flower} aria-hidden="true">
            ✳
          </span>
        )}
        <h1>{error ? (retry ? 'Connection lost' : 'Invitation closed') : 'BaraatOS'}</h1>
        {error && <p>{error}</p>}
        {onClose && (
          <button className="btn" onClick={onClose}>
            Organizer
          </button>
        )}
        {retry && (
          <button className="btn" onClick={retry}>
            Try again
          </button>
        )}
      </main>
    </div>
  )
}

export function Contact({
  w,
  driver,
  cls = 'txt',
  notice,
}: {
  w: GuestView
  driver?: boolean
  cls?: string
  notice: (text: string) => void
}) {
  const person = driver ? w.guest.ride?.driver || 'Driver' : w.host
  const contact = (driver ? w.guest.ride?.contact : w.contact)?.trim()
  const digits = contact?.replace(/[^\d+]/g, '') || ''
  const email = contact && /^[^@\s]+@[^@\s]+$/.test(contact)
  const href = email ? 'mailto:' + encodeURIComponent(contact) : digits.length >= 6 ? 'tel:' + digits : null
  const content = (
    <>
      <Phone size={17} />
      {driver && !email ? 'Call driver' : 'Contact ' + person}
    </>
  )
  if (!w.demo && href)
    return (
      <a className={cls + ' ' + styles.link} href={href}>
        {content}
      </a>
    )
  return (
    <button
      className={cls}
      onClick={() =>
        notice([person, contact || 'No phone listed', w.demo && 'Demo only'].filter(Boolean).join(' · '))
      }
    >
      {content}
    </button>
  )
}

export function MapLink({ address }: { address: string }) {
  return (
    <a
      className={'txt ' + styles.link}
      target="_blank"
      rel="noreferrer"
      href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)}
    >
      <MapPin size={16} />
      Open map
      <ExternalLink size={14} />
    </a>
  )
}

export function Modal({
  title,
  subtitle,
  onClose,
  cls = '',
  children,
}: {
  title: string
  subtitle?: string
  onClose: () => void
  cls?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el && !el.open) el.showModal()
  }, [])
  return (
    <dialog
      className={'tripPop ' + cls}
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return
        const { top, right, bottom, left } = e.currentTarget.getBoundingClientRect()
        if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) e.currentTarget.close()
      }}
    >
      <div className="rowHead">
        <div>
          {subtitle && <div className="label">{subtitle}</div>}
          <h2>{title}</h2>
        </div>
        <button aria-label="Close" className="round" onClick={() => ref.current?.close()}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function TripDetails({
  detail,
  close,
  w,
  trip,
  go,
}: {
  detail: Detail
  close: () => void
  w: GuestView
  trip: ReturnType<typeof itinerary>
  go: Go
}) {
  const { ride, stay, waiting, train, cab, hotel, arrival, direct } = trip
  const address = detail === 'stay' && stay?.address
  const title = { car: 'Pickup', train: 'Arrival', stay: 'Check-in' }[detail]
  if (
    (detail === 'car' && (waiting || !ride?.pickup)) ||
    (detail === 'train' && !arrival) ||
    (detail === 'stay' && !stay)
  ) {
    return (
      <Modal title={title} onClose={close}>
        <p>Your {title.toLowerCase()} has changed. Check the updated plan before leaving.</p>
        <div className="space">
          <button className="btn" onClick={() => go('today')}>
            View my day
          </button>
        </div>
      </Modal>
    )
  }
  const rows: [string, ReactNode][] =
    detail === 'train'
      ? [
          ['Train', ride?.train],
          ['Station', ride?.station],
          ['Scheduled', ride?.arrival && clockText(ride.arrival)],
          ['Delay', (ride?.delay || 0) + ' min'],
          ['Expected', arrival && ride?.delay ? clockText(arrival) : undefined],
          ['Reference', train?.reference],
        ]
      : detail === 'stay'
        ? [
            ['Hotel', stay?.hotel],
            ['Room', stay?.room || 'Awaiting assignment'],
            ['Floor', floorName(stay?.floor) || 'To confirm'],
            ['Address', stay?.address],
            ['Check-in', waiting ? 'To confirm' : checkInText(w.guest, false)],
            ['Leave for venue', !waiting && stay?.departure && clockText(stay.departure)],
            ['Reference', hotel?.reference],
          ]
        : [
            ['Pickup', ride?.pickup && clockText(ride.pickup)],
            ['Meet at', ride?.point],
            ['Station', ride?.station],
            ['Driver', ride?.driver],
            ['Vehicle', ride?.plate],
            ['Destination', direct ? w.venue : stay?.hotel || w.venue],
            ['Reference', cab?.reference],
          ]
  return (
    <Modal title={title} onClose={close}>
      <Summary items={rows} />
      {detail === 'car' && direct && cab && <p>{displayTimes(cab.detail)}</p>}
      <div className="inline space">
        {detail === 'train' ? (
          <button className="btn" onClick={() => go('delay')}>
            Report a delay
          </button>
        ) : (
          <button className="btn" onClick={close}>
            Done
          </button>
        )}
        {address && <MapLink address={[stay?.hotel, localAddress(address, w.city)].join(', ')} />}
      </div>
    </Modal>
  )
}
