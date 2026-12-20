import { useState, type ReactNode } from 'react'
import { day } from '@/lib/format'
import { hallName } from '@/lib/locations'
import type { Action, GuestView, RSVP } from '@/lib/types'
import { VenueArt } from './Invitation'
import { Panel } from './Parts'
import { clockText, type Go, type itinerary } from './itinerary'

type Props = {
  w: GuestView
  trip: ReturnType<typeof itinerary>
  busy: boolean
  offline: boolean
  go: Go
  preview?: string
  save: (action: Extract<Action, { type: 'rsvp' | 'delay' }>) => void
}

export function Reply({ w, trip, busy, offline, save, preview }: Props) {
  const [reply, setReply] = useState<RSVP>(w.guest.rsvp)
  const choices = [
    ['attending', 'Yes, I’ll be there'],
    ['unsure', 'Not sure yet'],
    ['declining', 'I can’t attend'],
  ] as const
  return (
    <div className="two guestResponse">
      <Panel>
        <span className="label">{day(w.date)}</span>
        <h1>Can you join us?</h1>
        <p>One reply covers your invited events at {w.venue}.</p>
        {w.events.map((e) => (
          <div className="line" key={e.id}>
            <span>
              {e.name}
              <small>{e.venuePending ? 'Venue pending' : hallName(trip.hall(e.hallId))}</small>
            </span>
            <span className="end">
              {w.date !== w.endDate && day(e.start) + ' · '}
              {clockText(e.start)}
            </span>
          </div>
        ))}
        <form
          className="fields"
          onSubmit={(e) => {
            e.preventDefault()
            if (reply !== 'pending') save({ type: 'rsvp', guestId: w.guest.id, rsvp: reply })
          }}
        >
          {choices.map(([value, label]) => (
            <label className="choice" key={value}>
              <input
                type="radio"
                value={value}
                name="reply"
                checked={reply === value}
                required
                disabled={busy}
                onChange={() => setReply(value)}
              />
              {label}
            </label>
          ))}
          {preview && !w.demo && <small>Saving updates the RSVP for {w.guest.name}.</small>}
          <button className="btn" disabled={busy || offline}>
            {busy ? 'Saving…' : 'Save reply'}
          </button>
        </form>
      </Panel>
      <VenueArt x={w} cls="responseArt" />
    </div>
  )
}

export function Delay({ w, trip, go, save, busy, offline, agenda, preview }: Props & { agenda: ReactNode }) {
  const [delay, setDelay] = useState(String(trip.ride?.delay || 15))
  return (
    <div className="two">
      <Panel>
        <span className="label">{trip.ride?.train || 'Arrival'}</span>
        <h1>Running late?</h1>
        <p>
          Let {w.host} know how far behind you are.{' '}
          {trip.ride?.pickup && !trip.waiting
            ? 'Your current pickup stays in place until a replacement is confirmed.'
            : 'Your host will see the updated delay.'}
        </p>
        <form
          className="fields"
          onSubmit={(e) => {
            e.preventDefault()
            save({ type: 'delay', guestId: w.guest.id, minutes: Number(delay) })
          }}
        >
          <div className="inline">
            {[15, 30, 45, 60].map((t) => (
              <button
                type="button"
                key={t}
                disabled={busy}
                aria-pressed={Number(delay) === t}
                className={'btn ' + (Number(delay) === t ? '' : 'secondary')}
                onClick={() => setDelay(String(t))}
              >
                {t} min
              </button>
            ))}
          </div>
          <label>
            Total delay in minutes
            <input
              value={delay}
              inputMode="numeric"
              type="number"
              min={1}
              max={1440}
              required
              disabled={busy}
              onChange={(e) => setDelay(e.target.value)}
            />
          </label>
          {preview && !w.demo && <small>This will report a delay for {w.guest.name}.</small>}
          <button className="btn" disabled={busy || offline}>
            {busy ? 'Reporting…' : 'Report delay'}
          </button>
        </form>
        <button className="btn secondary" disabled={busy} onClick={() => go('today')}>
          Cancel
        </button>
      </Panel>
      {agenda}
    </div>
  )
}
