import {
  BedDouble,
  CarFront,
  Check,
  ChevronRight,
  Landmark,
  MapPin,
  PartyPopper,
  Pencil,
  TrainFront,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { GuestView } from '@/lib/types'
import { day, local } from '@/lib/format'
import { hallName } from '@/lib/locations'
import { clockText, displayTimes, type Detail, type Go, type Moment, type itinerary } from './itinerary'
import { Contact, Panel, Summary, rsvpText } from './Parts'
import styles from './guest.module.css'

type Trip = ReturnType<typeof itinerary>
function MomentIcon({ row, w, size }: { row: Moment; w: GuestView; size?: number }) {
  if (row.kind === 'event')
    return row.event === w.events[0] ? <Landmark size={size} /> : <PartyPopper size={size} />
  if (row.kind === 'train') return <TrainFront size={size} />
  return row.kind === 'car' ? <CarFront size={size} /> : <BedDouble size={size} />
}

export function Agenda({ w, trip, show, go }: { w: GuestView; trip: Trip; show: (d: Detail) => void; go: Go }) {
  return (
    <Panel
      cls="agendaPanel"
      title="Your day"
      action={
        <button className="txt" onClick={() => go('events')}>
          Schedule
        </button>
      }
    >
      <div className="timeline compact">
        {trip.rows.map((row) => {
          const otherDay = local(row.start).slice(0, 10) !== local(w.now).slice(0, 10)
          return (
            <button
              key={row.kind === 'event' ? 'event-' + row.event.id : row.kind}
              className={'moment ' + row.kind + (row.start < w.now ? ' past' : '')}
              onClick={() => (row.kind === 'event' ? go('venue', row.event.id) : show(row.kind))}
            >
              <time dateTime={row.start}>
                {otherDay && <small>{day(row.start).slice(0, -5)}</small>}
                {clockText(row.start)}
              </time>
              <span className="track">
                <MomentIcon row={row} w={w} size={18} />
              </span>
              <span className="what">
                {row.title}
                <small>{row.desc}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          )
        })}
        {!trip.rows.length && <p>No events assigned yet.</p>}
      </div>
    </Panel>
  )
}

type Props = {
  w: GuestView
  trip: Trip
  go: Go
  notice: (text: string) => void
  show: (detail: Detail) => void
  agenda: ReactNode
  room: ReactNode
  ask: ReactNode
}
export default function Today({ w, trip, go, notice, show, agenda, room, ask }: Props) {
  const { guest: g } = w
  const first = g.name.trim().split(' ')[0]
  const { next, hall, changes, waiting, ride, stay, cab, direct, arrival, missed, trainCancelled } = trip
  const car = next?.kind === 'car'
  const train = next?.kind === 'train'
  const atHotel = next?.kind === 'stay'
  const event = next?.kind === 'event' ? next.event : undefined
  const eta = arrival && clockText(arrival)
  const move = changes[0]
  const moved = move && w.events.find((e) => e.id === move.eventId)
  const direction = trainCancelled
    ? 'Your train was cancelled. Please check with your host before travelling.'
    : missed
      ? 'Your arrival is too close to the pickup. Please check with your host before leaving the station.'
      : 'Your cab was cancelled. Wait for a confirmed pickup before leaving the station.'
  const hero = (
    <section className="nextStep" aria-live="polite" aria-atomic="true">
      <div className="rowHead">
        <span className="label">
          {next && next.start <= w.now ? 'Now' : car ? 'Your pickup' : 'Up next'} &nbsp;·&nbsp; {first}
          {next && local(next.start).slice(0, 10) !== local(w.now).slice(0, 10) && ' · ' + day(next.start)}
        </span>
        {next ? <MomentIcon row={next} w={w} /> : waiting ? <TrainFront /> : <Check />}
      </div>
      {next && (
        <div className="bigTime">
          {clockText(next.start)}
          <sup> IST</sup>
        </div>
      )}
      <h2>
        {car
          ? [ride?.point, ride?.station].filter(Boolean).join(' · ') || 'Meet your driver'
          : next?.title || (waiting ? 'Travel update' : 'You’re all caught up')}
      </h2>
      {car ? (
        <>
          <p>
            Meet {ride?.driver || 'your driver'} for your ride to {direct ? w.venue : stay?.hotel || w.venue}.
          </p>
          <Summary
            items={[
              ['Car', ride?.plate || 'Details pending'],
              ['Driver', ride?.driver || 'To be assigned'],
              ['Train arrival', eta ? eta + (ride?.delay ? ' · ' + ride.delay + ' min late' : '') : undefined],
            ]}
          />
          <div className="inline">
            {ride?.contact && <Contact w={w} driver cls="btn" notice={notice} />}
            <button className={ride?.contact ? 'btn secondary' : 'btn'} onClick={() => go('delay')}>
              Report delay
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            {event && !event.venuePending ? hallName(hall(event.hallId), true) : next?.desc}
            {train && ride?.delay ? ' · ' + ride.delay + ' min late' : ''}
          </p>
          {waiting && (
            <>
              <p className="space">{direction}</p>
              <Contact w={w} cls="btn" notice={notice} />
            </>
          )}
          {event && (
            <button className="btn" onClick={() => go('venue', event.id)}>
              Find my seat
            </button>
          )}
          {train && !waiting && (
            <button className="btn" onClick={() => go('delay')}>
              Report delay
            </button>
          )}
          {atHotel && (
            <button className="btn" onClick={() => show('stay')}>
              Check-in details
            </button>
          )}
        </>
      )}
    </section>
  )
  return (
    <>
      <div className={'guestIntro ' + styles.todayHeading}>
        <div>
          <span className="label">
            {w.city} · {day(w.now)} · {clockText(w.now)} IST
          </span>
          <h1>
            {first}’s <em>day</em>
          </h1>
        </div>
        <button className="txt" onClick={() => go('rsvp')}>
          {rsvpText[g.rsvp]} <Pencil size={15} />
        </button>
      </div>
      {ask}
      {g.rsvp !== 'attending' ? (
        <Panel title="Your invitation">
          <p>{rsvpText[g.rsvp]} · Confirm attendance to see your seat.</p>
          <button className="btn" onClick={() => go('rsvp')}>
            Update RSVP
          </button>
        </Panel>
      ) : (
        <div className="two todayGrid">
          <div className="stack">
            {hero}
            {moved && (
              <button className="notice update" onClick={() => go('venue', moved.id)}>
                <MapPin size={20} />
                <span>
                  {moved.name} moved to {hallName(hall(moved.hallId))} · {clockText(moved.start)}
                  <small>See your new route</small>
                </span>
                <ChevronRight />
              </button>
            )}
            {g.travel
              ?.filter((update) => update.kind !== 'cab' && !(trainCancelled && update.kind === 'train'))
              .map((update) => (
                <details key={update.kind} open={update.status === 'cancelled'}>
                  <summary>{update.title}</summary>
                  <p>{displayTimes(update.detail)}</p>
                </details>
              ))}
            {ride?.arrival && !ride.pickup && !cab && !waiting && <p>There’s no pickup assigned yet.</p>}
          </div>
          <div className="stack">
            {!atHotel && room}
            {agenda}
          </div>
        </div>
      )}
      <div className="contact">
        {!(waiting && g.rsvp === 'attending') && <Contact w={w} notice={notice} />}
        {!car && !trainCancelled && (
          <button className="txt" onClick={() => go('delay')}>
            Report delay
          </button>
        )}
        <button className="txt" onClick={() => go('venue')}>
          <MapPin size={17} />
          {w.venue} · {w.city}
        </button>
      </div>
    </>
  )
}
