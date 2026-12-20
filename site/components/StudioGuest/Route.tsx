import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { day } from '@/lib/format'
import { floorName, localAddress } from '@/lib/locations'
import type { GuestView } from '@/lib/types'
import Navigation from '@/components/Navigation'
import { MapLink, Panel, rsvpText } from './Parts'
import { clockText, type Go, type itinerary } from './itinerary'
import TableCard, { tableFor } from './Table'
import styles from './guest.module.css'

type CommonProps = { w: GuestView; trip: ReturnType<typeof itinerary>; go: Go }

export function Schedule({ w, trip, go, room, ask }: CommonProps & { room: ReactNode; ask: ReactNode }) {
  const multi = w.date !== w.endDate
  return (
    <>
      <div className="guestIntro">
        <div>
          <span className="label">{multi ? w.city : day(w.date)} &nbsp; · &nbsp; Times in IST</span>
          <h1>Your schedule</h1>
        </div>
      </div>
      {ask}
      <div className="two">
        <div className="stack">
          {w.events.map((e) => {
            const hall = !e.venuePending && trip.hall(e.hallId)
            return (
              <Panel key={e.id} cls="eventBlock">
                <div className="rowHead">
                  <span className="label">
                    {multi && day(e.start) + ' · '}
                    {clockText(e.start)} – {clockText(e.end)}
                  </span>
                  {trip.changes.some((change) => change.eventId === e.id) && (
                    <span className="label">Venue updated</span>
                  )}
                </div>
                <h2>{e.name}</h2>
                <p>
                  {hall ? (
                    <>
                      {w.venue} · {hall.name}
                      <br />
                      {[floorName(hall.floor), hall.entrance].filter(Boolean).join(' · ')}
                    </>
                  ) : (
                    'Location pending'
                  )}
                </p>
                <button className="btn secondary" onClick={() => go('venue', e.id)}>
                  View location &amp; seat
                </button>
              </Panel>
            )
          })}
          {!w.events.length && <p>No events assigned.</p>}
        </div>
        <div className="stack">
          {room}
          <Panel title="Your reply">
            <button className="line" onClick={() => go('rsvp')}>
              <span>{rsvpText[w.guest.rsvp]}</span>
              <ChevronRight size={17} />
            </button>
          </Panel>
        </div>
      </div>
    </>
  )
}

type TableProps = { onShare?: (id: string, share: boolean) => void; saving?: boolean; preview?: boolean }

export function Route({
  w,
  trip,
  go,
  eventId,
  onShare,
  saving,
  preview,
}: CommonProps & TableProps & { eventId?: string }) {
  const chosen =
    w.events.find((e) => e.id === eventId) ||
    w.events.find((e) => e.id === 'reception') ||
    w.events.find((e) => e.end > w.now && e.seated) ||
    w.events[0]
  if (!chosen)
    return (
      <Panel title="No assigned events">
        <button className="btn" onClick={() => go('today')}>
          Today
        </button>
      </Panel>
    )
  const hall = !chosen.venuePending && trip.hall(chosen.hallId)
  const seat =
    w.guest.rsvp === 'attending' && hall
      ? w.assignments.find((a) => a.eventId === chosen.id && a.hallId === hall.id)
      : undefined
  const move = trip.changes.find((c) => c.eventId === chosen.id)
  const table = seat && hall ? tableFor(w, chosen.id) : undefined
  const toMap = () => {
    const map = document.querySelector<HTMLElement>('.mapArea')
    map?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    map?.querySelector<HTMLElement>('button, select')?.focus({ preventScroll: true })
  }
  return (
    <>
      <div className="tabs">
        {w.events.map((e) => (
          <button key={e.id} aria-pressed={e.id === chosen.id} onClick={() => go('venue', e.id)}>
            {e.name}
            <small>{clockText(e.start)}</small>
          </button>
        ))}
      </div>
      <div className={'routeTitle ' + styles.destination} aria-live="polite">
        <div>
          <span className="label">
            {chosen.name} · {clockText(chosen.start)} IST
          </span>
          <h1>{hall ? hall.name : 'Location pending'}</h1>
          {hall && <p>{[w.venue, floorName(hall.floor), hall.entrance].filter(Boolean).join(' · ')}</p>}
        </div>
        {seat && (
          <div className="seatBadge">
            <span>
              Table <b>{seat.table}</b>
            </span>
            <span>
              Seat <b>{seat.seat}</b>
            </span>
          </div>
        )}
      </div>
      {!hall ? (
        <p>Your host will confirm new directions.</p>
      ) : (
        <>
          {move && (
            <div className="notice">
              The {chosen.name.toLowerCase()} moved from {move.before}. Follow the updated route below.
            </div>
          )}
          {!seat && (
            <p className="space">
              {w.guest.rsvp !== 'attending'
                ? 'RSVP to confirm your place.'
                : chosen.seated
                  ? 'Seat assignment pending.'
                  : 'Open seating.'}
            </p>
          )}
          {table && seat?.table === table.table && seat.seat === table.seat && (
            <TableCard
              w={w}
              event={chosen}
              hall={hall}
              table={table}
              onShare={onShare && ((value) => onShare(chosen.id, value))}
              saving={saving}
              preview={preview}
              onMap={toMap}
            />
          )}
          <div className="mapArea">
            <Navigation
              key={[chosen.id, hall.id, seat?.seatId].join(':')}
              halls={w.halls}
              hall={hall}
              assignment={seat}
              mode="overview"
              stepFree={w.guest.stepFree}
            />
          </div>
          <div className="contact">
            <span>{localAddress(w.address, w.city)}</span>
            <MapLink address={[w.venue, localAddress(w.address, w.city)].filter(Boolean).join(', ')} />
          </div>
        </>
      )}
    </>
  )
}
