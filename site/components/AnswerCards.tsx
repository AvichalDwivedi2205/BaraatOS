'use client'

import { useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CarFront,
  BedDouble,
  TriangleAlert,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import type { Wedding, GuestView, RideImpact } from '@/lib/types'
import { day, money } from '@/lib/format'
import { hallName } from '@/lib/locations'
import { clockText } from '@/lib/studioQueue'
import { itinerary } from './StudioGuest/itinerary'
import styles from './AnswerCards.module.css'

type Reply = {
  question?: string
  answer?: string
  display?: { kind: string; impactId?: string; eventId?: string }
}

// Interactive projections are scoped to this exact, outstanding request. A
// conversation is historical text, never a source of inventory or authority.
export function RideAnswer({
  wedding,
  current,
  impactId: original,
  display,
}: Reply & {
  wedding: Wedding
  current: boolean
  impactId?: string
}) {
  if (!current) return null
  if (display?.kind === 'budget') return <Balance key={wedding.id + wedding.revision} wedding={wedding} />
  const impactId = display?.impactId || original
  if (!impactId) return null
  const plan = wedding.travelPlans?.find((p) => p.id === impactId && p.revision === wedding.revision)
  if (!plan?.impact || !['pending', 'failed'].includes(plan.status)) return null
  const impact = plan.impact
  if (
    !impact.options.length ||
    !wedding.proposals.some(
      (p) => p.id === impact.proposalId && p.revision === wedding.revision && p.status === 'pending',
    )
  )
    return null
  return <Projection key={impact.planId + impact.proposalId} impact={impact} />
}

function Projection({ impact }: { impact: RideImpact }) {
  const [selection, select] = useState(impact.recommendedId)
  const active = impact.options.find((o) => o.optionId === selection) || impact.options[0]
  const good = active.preserves
  return (
    <section className={styles.projection} aria-label="Compare rides and venue">
      <div className={styles.head}>
        <strong>Compare rides</strong>
        <span>Preview only</span>
      </div>
      <div className={styles.options}>
        {impact.options.map((o) => (
          <button
            key={o.optionId}
            type="button"
            aria-pressed={o === active}
            onClick={() => select(o.optionId)}
          >
            <span>{o.provider}</span>
            <b>{money(o.cost)}</b>
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <div className={styles.numbers}>
          <div>
            <span>Arrival</span>
            <strong>{active.arrivalAtVenue ? clockText(active.arrivalAtVenue) : 'Check route'}</strong>
          </div>
          <div>
            <span>After ride</span>
            <strong>{money(active.balance + impact.hallCost)}</strong>
          </div>
          <div>
            <span>{impact.hallName}</span>
            <strong>{money(impact.hallCost)}</strong>
          </div>
        </div>
        <div className={good ? styles.ok : styles.warn}>
          {good ? <Check size={17} /> : <TriangleAlert size={16} />}
          {good
            ? active.balance === 0
              ? 'Exact fit · ₹0 left after both approvals'
              : money(active.balance) + ' left after both approvals'
            : active.reason || 'Move unavailable with this ride'}
        </div>
      </div>
    </section>
  )
}

function Balance({ wedding: w }: { wedding: Wedding }) {
  const [selected, setSelected] = useState('')
  const pending = w.proposals.filter((p) => p.status === 'pending' && p.revision === w.revision && p.hallId)
  const proposal = pending.find((p) => p.id === selected)
  const balance = w.budget - w.committed
  const cost = proposal?.cost ?? 0
  const after = balance - cost
  return (
    <section aria-label="Explore budget" className={styles.projection}>
      <div className={styles.head}>
        <strong>{w.couple}</strong>
        <span>{proposal ? 'Preview only' : 'Current budget'}</span>
      </div>
      <div className={styles.numbers} aria-live="polite">
        <div>
          <span>Available</span>
          <strong>{money(balance)}</strong>
        </div>
        <div>
          <span>Change</span>
          <strong>{money(cost)}</strong>
        </div>
        <div>
          <span>After approval</span>
          <strong>{money(after)}</strong>
        </div>
      </div>
      {!!proposal && balance > 0 && (
        <div className={styles.meter}>
          <i style={{ width: Math.min(100, (100 * cost) / balance) + '%' }} />
        </div>
      )}
      <div className={styles.options}>
        {pending.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={selected === p.id}
            onClick={() => setSelected(selected === p.id ? '' : p.id)}
          >
            <span>
              {selected === p.id ? 'Remove preview' : 'Preview'} ·{' '}
              {w.halls.find((h) => h.id === p.hallId)?.name}
            </span>
            <b>{money(p.cost)}</b>
          </button>
        ))}
      </div>
    </section>
  )
}

export function TripAnswer({
  view,
  display,
  open,
}: Reply & { view: GuestView; open: (eventId?: string) => void }) {
  if (display?.kind === 'schedule' && view.guest.rsvp !== 'declining')
    return <ScheduleAnswer plans={[view]} eventId={display.eventId} guest select={(_, id) => open(id)} />
  if (display?.kind === 'seat' && display.eventId) {
    const event = view.events.find((e) => e.id === display.eventId)
    const seat =
      event &&
      view.assignments.find(
        (s) =>
          s.eventId === event.id &&
          s.hallId === event.hallId &&
          s.guestId === view.guest.id &&
          s.revision === view.revision,
      )
    const hall = event && view.halls.find((h) => h.id === event.hallId)
    if (!seat || !hall || !event || event.venuePending) return null
    return (
      <button
        type="button"
        onClick={() => open(event.id)}
        className={styles.journey}
        aria-label="Open seat directions"
      >
        <span>
          {hall.name} · {clockText(event.start)}
        </span>
        <span>
          Table {seat.table} · Seat {seat.seat}
        </span>
        <span>{hall.entrance} → View route</span>
        <ArrowUpRight size={15} />
      </button>
    )
  }
  if (display?.kind !== 'trip') return null
  const { ride, stay, direct } = itinerary(view)
  if (!direct || !ride?.pickup || !ride.point) return null
  return (
    <button
      type="button"
      onClick={() => open()}
      className={styles.journey}
      aria-label="Open my confirmed itinerary"
    >
      <span>
        <CarFront size={16} />
        {ride.point} · {clockText(ride.pickup)}
      </span>
      {stay?.room && (
        <span>
          <BedDouble size={16} />
          {stay.hotel} · Room {stay.room}
        </span>
      )}
      <ArrowUpRight size={15} />
    </button>
  )
}

// Resolve the same small view description against the organizer's assignments
// or the private invitation. The response cannot supply routes or venue facts.
export function ScheduleAnswer({
  plans,
  eventId,
  guest = false,
  select,
}: {
  plans: (GuestView | Wedding)[]
  eventId?: string
  guest?: boolean
  select: (index: number, id: string) => void
}) {
  const rows = plans
    .flatMap((plan, index) =>
      plan.events
        .filter((e) => e.end > plan.now || (plans.length === 1 && e.id === eventId))
        .map((event) => ({ plan, index, event })),
    )
    .sort((a, b) => a.event.start.localeCompare(b.event.start))
  const [choice, setChoice] = useState<number>()
  const first = eventId && plans.length === 1 ? rows.findIndex((r) => r.event.id === eventId) : 0
  const cursor = choice ?? first
  const row = rows[cursor]
  if (!row) return null
  const { plan, index, event } = row
  const hall = !event.venuePending && plan.halls.find((h) => h.id === event.hallId)
  return (
    <section className={styles.agenda} aria-label="Explore schedule">
      <div className={styles.when}>
        <span>{day(event.start)} · IST</span>
        {rows.length > 1 && (
          <div>
            <button
              type="button"
              aria-label="Previous event"
              disabled={!cursor}
              onClick={() => setChoice(cursor - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <span>
              {cursor + 1} / {rows.length}
            </span>
            <button
              type="button"
              aria-label="Next event"
              disabled={cursor === rows.length - 1}
              onClick={() => setChoice(cursor + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        )}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <strong>
          {clockText(event.start)} – {clockText(event.end)}
        </strong>
        <div>
          {event.name}
          {plans.length > 1 && ' · ' + plan.couple}
        </div>
        <small>{hall ? hallName(hall, true) : 'Venue pending'}</small>
      </div>
      {(!guest || hall) && (
        <button type="button" className={styles.route} onClick={() => select(index, event.id)}>
          {guest ? 'View directions' : 'Open event'} <ArrowUpRight size={15} />
        </button>
      )}
    </section>
  )
}
