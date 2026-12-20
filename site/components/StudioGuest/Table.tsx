import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Accessibility, ArrowRight, ArrowUp, Footprints, Map as MapIcon, UserRound } from 'lucide-react'
import type { GuestView, Hall, PrivateTable, WeddingEvent } from '@/lib/types'
import { directions, floorGraph, metres, primaryDoor, reachable, seatKey, shortestPath } from '@/lib/geometry'
import styles from './table.module.css'

type Place = PrivateTable['places'][number]

/** The guest's own approved table for an event, if seating has been approved. */
export function tableFor(w: GuestView, eventId: string) {
  return w.guest.rsvp === 'attending' ? w.tables?.find((t) => t.eventId === eventId) : undefined
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

function who(place: Place, table: PrivateTable) {
  if (place.seat === table.seat) return 'You'
  return place.name || 'No name shown'
}

const turn = (degrees: number) => ((degrees % 360) + 360) % 360

// Seats are numbered clockwise, with seat 1 nearest the stage. The plan is
// drawn from the guest's own chair (at the bottom, facing the table), so the
// guest on their left is drawn on the left.
const angleOf = (seat: number, own: number) => turn((seat - own) * 45 + 180)
function position(seat: number, own: number) {
  const angle = (angleOf(seat, own) * Math.PI) / 180
  return { x: 50 + 38 * Math.sin(angle), y: 50 - 38 * Math.cos(angle) }
}
const stageWords = [
  'across the table from you',
  'ahead, to your right',
  'to your right',
  'behind you, to your right',
  'behind you',
  'behind you, to your left',
  'to your left',
  'ahead, to your left',
]

function sideOf(seat: number, table: PrivateTable) {
  if (seat === table.seat) return 'Your seat'
  if (seat === table.left) return 'On your left'
  if (seat === table.right) return 'On your right'
  return ''
}

function Neighbour({ label, seat, table }: { label: string; seat: number; table: PrivateTable }) {
  const place = table.places.find((p) => p.seat === seat)
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {place ? (
          <>
            <span data-private={!place.name || undefined}>{who(place, table)}</span>
            <small>Seat {place.seat}</small>
          </>
        ) : (
          <span data-private>No one seated on this side</span>
        )}
      </dd>
    </div>
  )
}

export function Neighbours({ table }: { table: PrivateTable }) {
  return (
    <dl className={styles.neighbours}>
      <Neighbour label="On your left" seat={table.left} table={table} />
      <Neighbour label="On your right" seat={table.right} table={table} />
    </dl>
  )
}

function Ring({ table }: { table: PrivateTable }) {
  const seats = [...table.places].sort((a, b) => a.seat - b.seat)
  const [focus, setFocus] = useState(table.seat)
  const [picked, pick] = useState<number>()
  const refs = useRef<Record<number, HTMLButtonElement | null>>({})
  const id = useId()
  const stage = angleOf(1, table.seat)
  const stageText = 'The stage is ' + stageWords[Math.round(stage / 45) % 8] + '.'
  function move(event: KeyboardEvent, seat: number) {
    if (event.key === 'Escape' && picked) {
      event.stopPropagation()
      pick(undefined)
      return
    }
    const i = seats.findIndex((p) => p.seat === seat)
    // From the guest's chair, Left walks clockwise toward the guest on their left.
    const step = ({ ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 } as Record<string, number>)[event.key]
    let next: number | undefined
    if (step) next = seats[(i + step + seats.length) % seats.length].seat
    if (event.key === 'Home') next = table.seat
    if (event.key === 'End') next = seats[seats.length - 1].seat
    if (next === undefined) return
    event.preventDefault()
    setFocus(next)
    pick(next)
    refs.current[next]?.focus()
  }
  const chosen = seats.find((p) => p.seat === picked)
  return (
    <figure className={styles.ringWrap}>
      <div
        className={styles.ring}
        role="group"
        aria-label={'Table ' + table.table + ', drawn from your seat'}
        aria-describedby={id + 'keys'}
      >
        <div className={styles.top} aria-hidden="true">
          <span className={styles.toStage} style={{ transform: 'rotate(' + stage + 'deg)' }}>
            <span>
              <ArrowUp size={12} />
              Stage
            </span>
          </span>
          <small>Table</small>
          <b>{table.table}</b>
        </div>
        {seats.map((p) => {
          const { x, y } = position(p.seat, table.seat)
          const you = p.seat === table.seat
          const side = sideOf(p.seat, table)
          return (
            <button
              key={p.seat}
              ref={(el) => {
                refs.current[p.seat] = el
              }}
              type="button"
              className={styles.seat}
              data-you={you || undefined}
              data-named={(!you && !!p.name) || undefined}
              data-near={(side && !you) || undefined}
              aria-pressed={picked === p.seat}
              tabIndex={p.seat === focus ? 0 : -1}
              style={{ left: x + '%', top: y + '%' }}
              aria-label={['Seat ' + p.seat, side, you ? '' : who(p, table)].filter(Boolean).join(', ')}
              onFocus={() => setFocus(p.seat)}
              onClick={() => pick(picked === p.seat ? undefined : p.seat)}
              onKeyDown={(e) => move(e, p.seat)}
            >
              <span aria-hidden="true">{you ? 'You' : p.name ? initials(p.name) : p.seat}</span>
            </button>
          )
        })}
      </div>
      <figcaption className={styles.caption}>
        <span id={id + 'keys'} className={styles.sr}>
          {stageText} Arrow keys move around the table. Home returns to your seat.
        </span>
        <span aria-live="polite" className={styles.picked}>
          {chosen ? (
            <>
              <strong>Seat {chosen.seat}</strong>
              {[sideOf(chosen.seat, table), chosen.seat === table.seat ? '' : who(chosen, table)]
                .filter(Boolean)
                .map((part) => ' · ' + part)}
            </>
          ) : (
            'Select a seat to see who sits there.'
          )}
        </span>
        <span aria-hidden="true" className={styles.stageText}>
          {stageText}
        </span>
      </figcaption>
    </figure>
  )
}

function Directions({
  hall,
  table,
  stepFree,
  onMap,
}: {
  hall: Hall
  table: PrivateTable
  stepFree: boolean
  onMap?: () => void
}) {
  const door = primaryDoor(hall)
  const route = reachable(hall, table.table, table.seat, stepFree)
    ? shortestPath(floorGraph(hall), door, seatKey(table.table, table.seat), stepFree)
    : null
  const place = 'Table ' + table.table + ' · Seat ' + table.seat
  return (
    <section className={styles.directions} aria-label="Directions to your seat">
      <div className={styles.directionsHead}>
        <h3>Getting to your seat</h3>
        {route && (
          <span>
            {stepFree ? <Accessibility size={15} aria-hidden="true" /> : <Footprints size={15} aria-hidden="true" />}
            {metres(route.distance)} · {route.stairs ? 'Steps' : 'Step-free'}
          </span>
        )}
      </div>
      {route ? (
        <>
          <p className={styles.from}>
            {door === 'west' ? 'West entrance' : 'East entrance'} <ArrowRight size={13} aria-label="to" /> {place}
          </p>
          <ol>
            {directions(route, true, place).map((step, i) => (
              <li key={i}>
                <span aria-hidden="true">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p>Ask the staffed welcome desk for an escort to your seat.</p>
      )}
      {onMap && (
        <button type="button" className="txt" onClick={onMap}>
          <MapIcon size={17} aria-hidden="true" />
          Open the venue map
        </button>
      )}
    </section>
  )
}

function Consent({
  table,
  shared,
  onShare,
  saving,
  preview,
}: {
  table: PrivateTable
  shared: boolean
  onShare?: (share: boolean) => void
  saving?: boolean
  preview?: boolean
}) {
  const id = useId()
  const locked = !onShare || saving || preview
  return (
    <div className={styles.consent} data-on={shared || undefined}>
      <div>
        <span id={id + 'label'} className={styles.consentLabel}>
          <UserRound size={16} aria-hidden="true" />
          Show my name to my table
        </span>
        <p id={id + 'hint'}>
          {preview
            ? 'Guests choose this on their own invitation.'
            : (shared
                ? 'Guests at Table ' + table.table + ' see your name at Seat ' + table.seat + '.'
                : 'Others at Table ' + table.table + ' see “No name shown” at your seat.') +
              ' Only your table sees names, never contact details.'}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={shared}
        aria-labelledby={id + 'label'}
        aria-describedby={id + 'hint'}
        aria-disabled={locked || undefined}
        className={styles.switch}
        onClick={() => !locked && onShare?.(!shared)}
      >
        <span aria-hidden="true" />
      </button>
    </div>
  )
}

export default function TableCard({
  w,
  event,
  hall,
  table,
  onShare,
  saving,
  preview,
  onMap,
}: {
  w: GuestView
  event: WeddingEvent
  hall: Hall
  table: PrivateTable
  onShare?: (share: boolean) => void
  saving?: boolean
  preview?: boolean
  onMap?: () => void
}) {
  const id = useId()
  return (
    <section className={'panel ' + styles.card} aria-labelledby={id}>
      <div className={styles.head}>
        <span className="label">Your table · {event.name}</span>
        <h2 id={id}>
          Table {table.table}, Seat {table.seat}
        </h2>
        <p>{hall.name} · Only your table sees this plan</p>
      </div>
      <div className={styles.body}>
        <Ring key={table.table + ':' + table.seat + ':' + hall.id} table={table} />
        <div className={styles.side}>
          <Neighbours table={table} />
          <Consent table={table} shared={!!w.guest.sharedEvents?.includes(event.id)} onShare={onShare} saving={saving} preview={preview} />
          <Directions hall={hall} table={table} stepFree={w.guest.stepFree} onMap={onMap} />
        </div>
      </div>
    </section>
  )
}
