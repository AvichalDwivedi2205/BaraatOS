'use client'
import { useState, useEffect } from 'react'
import { ArrowRight, ChevronRight, Plus, Search, Trash2 } from 'lucide-react'
import type { Act, Action, Guest, Hall, Wedding, RSVP, WeddingEvent, Assignment } from '@/lib/types'
import { money, local, day, time, paise } from '@/lib/format'
import { property } from '@/lib/geometry'
import Navigation from './Navigation'
import { Invite } from './Host'
type Props = {
  section: string
  w: Wedding
  act: Act
  busy: boolean
  initial: string
  review: (id: string) => void
  travel: (id: string) => void
}
const val = (f: FormData, k: string) => String(f.get(k) || '').trim()
const dt = (start: string) => day(start) + ' · ' + time(start)
const options = (w: Wedding) =>
  w.halls.map((h) => (
    <option key={h.id} value={h.id}>
      {h.name}
    </option>
  ))
const matches = (g: Guest, q: string) => g.name.toLowerCase().includes(q.trim().toLowerCase())
function Finder({ q, find }: { q: string; find: (s: string) => void }) {
  return (
    <label className="search">
      <Search size={18} />
      <input
        type="search"
        aria-label="Search guests"
        placeholder="Search guests"
        value={q}
        onChange={(e) => find(e.target.value)}
      />
    </label>
  )
}
export function QR({ w }: { w: Wedding }) {
  const [id, pick] = useState('welcome'),
    [png, set] = useState('')
  const map = property(w.halls)
  useEffect(() => {
    let live = true
    import('qrcode')
      .then((q) => q.default.toDataURL(id, { width: 300, margin: 3 }))
      .then((src) => {
        if (live) set(src)
      })
    return () => {
      live = false
    }
  }, [id])
  return (
    <details open>
      <summary>Landmark QR codes</summary>
      <p className="hint">
        Place this sign at the selected landmark. The code contains only its public ID.
      </p>
      <label>
        Landmark
        <select value={id} onChange={(e) => pick(e.target.value)}>
          {map.landmarks.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {png && (
        <a className="qr" href={png} download={'baraat-' + id + '.png'}>
          <img width="160" height="160" src={png} alt={'QR code for ' + id} />
          Save QR code
        </a>
      )}
    </details>
  )
}
export default function Manage({ section, w, act, busy, initial, review, travel }: Props) {
  const [item, select] = useState(initial),
    [q, find] = useState(''),
    [error, fail] = useState('')
  const [eid, choose] = useState(w.events.find((e) => e.id === 'reception')?.id || w.events[0].id)
  const ev = w.events.find((e) => e.id === eid)!,
    hall = w.halls.find((h) => h.id === ev.hallId)!
  const g = w.guests.find((x) => x.id === item)
  const isSeat = section === 'Seating',
    isRide = section === 'Transport',
    isHall = section === 'Halls',
    isEvent = section === 'Schedule'
  const guests = w.guests
    .filter((x) => matches(x, q) && (!isSeat || x.eventIds.includes(eid)))
    .sort((a, b) => (isRide ? Number(!!b.ride) - Number(!!a.ride) : 0) || a.name.localeCompare(b.name))
  const save = async (a: Action) => {
    fail('')
    try {
      const r = await act(a)
      if (r.proposalId) review(r.proposalId)
      else select('')
    } catch (e) {
      fail((e as Error).message)
    }
  }
  function plan(hallId?: string) {
    void save({
      type: 'plan',
      eventId: eid,
      indoor: false,
      hallId,
      limit: w.limit,
      guided: true,
      reason: isSeat ? 'Generate seating proposal' : 'Hall reservation request',
    })
  }
  const back = () => {
    select('')
    fail('')
  }
  return (
    <div className="records" key={item}>
      {!item && !isHall && !isSeat && (
        <p className="record-summary">
          {isEvent
            ? w.events.length + ' events · All times IST'
            : isRide
              ? w.guests.filter((x) => x.ride?.pickup).length +
                ' pickups arranged · ' +
                w.guests.length +
                ' guests'
              : w.guests.length +
                ' guests · ' +
                w.guests.filter((x) => x.rsvp === 'attending').length +
                ' attending'}
        </p>
      )}
      {isRide && !!w.guests.length && (
        <button className="btn secondary" onClick={() => travel(g?.id || '')}>
          Travel bookings <ArrowRight size={17} />
        </button>
      )}
      {item && (
        <button className="link-btn" onClick={back}>
          ← All {section.toLowerCase()}
        </button>
      )}
      {!item && (isHall || isSeat) && (
        <div className="fields">
          <label>
            Event
            <select value={eid} onChange={(e) => choose(e.target.value)}>
              {w.events.map((x) => (
                <option value={x.id} key={x.id}>
                  {x.name} · {time(x.start)}
                </option>
              ))}
            </select>
          </label>
          {isSeat ? (
            <>
              <p className="hint">
                {hall.name} ·{' '}
                {ev.seated
                  ? w.assignments.filter((a) => a.eventId === eid).length + ' assigned'
                  : 'Open seating'}
              </p>
              {ev.seated && (
                <button className="btn" disabled={busy} onClick={() => plan(ev.hallId)}>
                  Generate seating proposal <ArrowRight size={17} />
                </button>
              )}
            </>
          ) : (
            <>
              <button className="btn secondary" disabled={busy} onClick={() => plan()}>
                Compare all venues <ArrowRight size={16} />
              </button>
              <QR w={w} />
            </>
          )}
        </div>
      )}
      {!item ? (
        <div className="list">
          {!isHall && !isEvent && <Finder q={q} find={find} />}
          {!(isSeat || isRide) && (
            <button className="row add" onClick={() => select('new')}>
              <Plus />
              Add {isEvent ? 'event' : isHall ? 'hall' : 'guest'}
            </button>
          )}
          {isHall ? (
            w.halls.map((h) => (
              <button className="row" key={h.id} onClick={() => select(h.id)}>
                <div>
                  {h.name}
                  {h.id === ev.hallId ? (ev.venuePending ? ' · Cancelled' : ' · Current') : ''}
                  <small>
                    {h.indoor ? 'Indoor' : 'Outdoor'} · {h.capacity} places · {h.accessible} step-free
                  </small>
                  <small>
                    {!h.available
                      ? 'Unavailable'
                      : h.slots?.length
                        ? h.slots
                            .map(
                              (s) =>
                                time(s.start) + '–' + time(s.end) + (s.available ? '' : ' unavailable'),
                            )
                            .join(', ')
                        : 'Available all day'}
                  </small>
                </div>
                <span className="record-amount">{money(h.cost)}</span>
                <ChevronRight />
              </button>
            ))
          ) : isEvent ? (
            [...w.events]
              .sort((a, b) => a.start.localeCompare(b.start))
              .map((e) => (
                <button className="row" key={e.id} onClick={() => select(e.id)}>
                  <time className="record-time" dateTime={e.start}>
                    {time(e.start)}
                  </time>
                  <div>
                    {e.name}
                    <small>
                      {day(e.start)} ·{' '}
                      {e.venuePending ? 'Awaiting a hall' : w.halls.find((h) => h.id === e.hallId)?.name}
                    </small>
                  </div>
                  <ChevronRight />
                </button>
              ))
          ) : guests.length ? (
            guests.map((x) => {
              const a = w.assignments.find((a) => a.eventId === eid && a.guestId === x.id)
              return (
                <button key={x.id} className="row" onClick={() => select(x.id)}>
                  <div>
                    {x.name}
                    {isRide ? (
                      <small>
                        {x.ride?.pickup
                          ? [time(x.ride.pickup), x.ride.point, x.ride.plate].filter(Boolean).join(' · ')
                          : 'No ride assigned'}
                      </small>
                    ) : (
                      (x.stepFree || x.warm || a?.locked) && (
                        <small>
                          {[x.stepFree && 'Step-free', x.warm && 'Warm seating', a?.locked && 'Locked']
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      )
                    )}
                  </div>
                  {!isRide && (
                    <span className="row-fact">
                      {isSeat
                        ? a
                          ? 'Table ' + a.table + ' · Seat ' + a.seat
                          : ev.seated
                            ? 'Unassigned'
                            : 'Open seating'
                        : {
                            attending: 'Attending',
                            declining: 'Declined',
                            pending: 'Awaiting reply',
                            unsure: 'Unsure',
                          }[x.rsvp]}
                    </span>
                  )}
                  <ChevronRight />
                </button>
              )
            })
          ) : (
            <p className="hint">
              {q
                ? 'No matching guests.'
                : isSeat
                  ? 'Invite a guest to this event to start seating.'
                  : 'No guests yet. Add someone in Guests.'}
            </p>
          )}
        </div>
      ) : isSeat && g ? (
        <Chair w={w} g={g} ev={ev} hall={hall} save={save} busy={busy} />
      ) : isHall ? (
        <HallEdit
          w={w}
          h={w.halls.find((h) => h.id === item)}
          ev={ev}
          save={save}
          busy={busy}
          plan={plan}
        />
      ) : isEvent ? (
        <EventEdit w={w} ev={w.events.find((e) => e.id === item)} save={save} busy={busy} />
      ) : (
        <>
          {g && !isRide && <Invite id={g.id} w={w} act={act} busy={busy} />}
          <GuestEdit w={w} g={g} ride={isRide} save={save} busy={busy} />
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  )
}
type Editor = { w: Wedding; busy: boolean; save: (a: Action) => void }
export function StayFields({ stay: s, required = false }: { stay?: Guest['stay']; required?: boolean }) {
  return (
    <div className="fields">
      <label>
        Hotel
        <input
          name="hotel"
          required={required}
          onInput={(e) => e.currentTarget.setCustomValidity('')}
          defaultValue={s?.hotel}
        />
      </label>
      <div className="pair">
        <label>
          Room number
          <input name="room" maxLength={32} placeholder="e.g. 204" defaultValue={s?.room} />
        </label>
        <label>
          Hotel floor
          <input name="floor" maxLength={40} placeholder="e.g. 2 or Ground" defaultValue={s?.floor} />
        </label>
      </div>
      <label>
        Address
        <input name="address" defaultValue={s?.address} />
      </label>
      <label>
        Check-in · IST
        <input type="datetime-local" name="checkIn" defaultValue={local(s?.checkIn)} />
      </label>
      <label>
        Leave for venue · IST
        <input type="datetime-local" name="departure" defaultValue={local(s?.departure)} />
      </label>
    </div>
  )
}
export function GuestEdit({ w, g, ride, save, busy }: Editor & { g?: Guest; ride: boolean }) {
  const [pref, choose] = useState(g?.preference?.hallId || '')
  const [excluded, setExcluded] = useState(g?.excludedSeats || [])
  const r = g?.ride,
    s = g?.stay
  return (
    <form
      className="fields"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget),
          v = (k: string) => val(f, k)
        if (!v('hotel') && ['room', 'floor', 'address', 'checkIn', 'departure'].some((k) => v(k))) {
          const field = e.currentTarget.elements.namedItem('hotel') as HTMLInputElement
          field.closest('details')!.open = true
          field.setCustomValidity('Add the hotel name for this stay.')
          field.reportValidity()
          return
        }
        const trip = {
          train: v('train'),
          station: v('station'),
          arrival: v('arrival'),
          point: v('point'),
          pickup: v('pickup'),
          plate: v('plate'),
          driver: v('driver'),
          contact: v('contact'),
        }
        const guest: Guest = {
          id: g?.id || '',
          name: v('name'),
          family: v('family'),
          rsvp: v('rsvp') as RSVP,
          eventIds: f.getAll('events').map(String),
          stepFree: f.has('stepFree'),
          warm: f.has('warm'),
          excludedSeats: excluded,
          ride: Object.values(trip).some(Boolean) ? { ...trip, delay: r?.delay } : undefined,
          stay: v('hotel')
            ? {
                hotel: v('hotel'),
                checkIn: v('checkIn'),
                departure: v('departure'),
                room: v('room'),
                floor: v('floor'),
                address: v('address'),
              }
            : undefined,
          preference: pref
            ? { hallId: pref, table: Number(v('table')), seat: Number(v('seat')) }
            : undefined,
        }
        save({ type: 'guest', guest })
      }}
    >
      <h3>{ride ? g?.name || 'Pickup details' : 'Guest record'}</h3>
      <div className="pair">
        <label>
          Name
          <input name="name" required defaultValue={g?.name} />
        </label>
        <label>
          Family group
          <input name="family" defaultValue={g?.family} />
        </label>
      </div>
      <label>
        RSVP
        <select key={g?.rsvp} name="rsvp" defaultValue={g?.rsvp || 'pending'}>
          <option value="pending">Awaiting reply</option>
          <option value="attending">Attending</option>
          <option value="unsure">Unsure</option>
          <option value="declining">Declining</option>
        </select>
      </label>
      <fieldset>
        <legend>Invited events</legend>
        {w.events.map((x) => (
          <label key={x.id} className="tick">
            <input
              type="checkbox"
              name="events"
              value={x.id}
              defaultChecked={g ? g.eventIds.includes(x.id) : true}
            />
            {x.name}
          </label>
        ))}
      </fieldset>
      <details open={ride}>
        <summary>Pickup and driver</summary>
        <div className="fields">
          <div className="pair">
            <label>
              Train
              <input name="train" defaultValue={r?.train} />
            </label>
            <label>
              Station
              <input name="station" defaultValue={r?.station} />
            </label>
          </div>
          <label>
            Arrival · IST
            <input name="arrival" type="datetime-local" defaultValue={local(r?.arrival)} />
          </label>
          <label>
            Pickup · IST
            <input name="pickup" type="datetime-local" defaultValue={local(r?.pickup)} />
          </label>
          <div className="pair">
            <label>
              Pickup point
              <input name="point" defaultValue={r?.point} />
            </label>
            <label>
              Vehicle plate
              <input name="plate" defaultValue={r?.plate} />
            </label>
          </div>
          <div className="pair">
            <label>
              Driver
              <input name="driver" defaultValue={r?.driver} />
            </label>
            <label>
              Driver phone
              <input name="contact" type="tel" defaultValue={r?.contact} />
            </label>
          </div>
          {!!r?.delay && <p>Reported delay · {r.delay} min</p>}
        </div>
      </details>
      <details>
        <summary>Hotel stay</summary>
        <StayFields stay={s} />
      </details>
      <details>
        <summary>Seating preferences</summary>
        <div className="fields">
          <label className="tick">
            <input type="checkbox" name="stepFree" defaultChecked={g?.stepFree} />
            Step-free access required
          </label>
          <label className="tick">
            <input type="checkbox" name="warm" defaultChecked={g?.warm} />
            Prefer warmer seating
          </label>
          <label>
            Preferred hall
            <select value={pref} onChange={(e) => choose(e.target.value)}>
              <option value="">No preference</option>
              {options(w)}
            </select>
          </label>
          {pref && (
            <div className="pair">
              <label>
                Table
                <input
                  type="number"
                  name="table"
                  min={1}
                  max={w.halls.find((h) => h.id === pref)?.tables}
                  required
                  defaultValue={g?.preference?.table || 1}
                />
              </label>
              <label>
                Seat
                <input
                  type="number"
                  name="seat"
                  min={1}
                  max={8}
                  required
                  defaultValue={g?.preference?.seat || 1}
                />
              </label>
            </div>
          )}
          <ExcludedSeats w={w} values={excluded} change={setExcluded} />
        </div>
      </details>
      <button className="btn save" disabled={busy}>
        {ride ? 'Save transport' : 'Save guest'}
      </button>
    </form>
  )
}
function ExcludedSeats({
  w,
  values,
  change,
}: {
  w: Wedding
  values: string[]
  change: (values: string[]) => void
}) {
  const [eventId, setEvent] = useState(w.events[0].id)
  const [hallId, setHall] = useState(w.events[0].hallId)
  const [table, setTable] = useState(1)
  const [seat, setSeat] = useState(1)
  const hall = w.halls.find((x) => x.id === hallId)!
  const id = [eventId, hallId, table, seat].join(':')
  const capacity = Math.min(8, hall.capacity - (table - 1) * 8)
  function chooseHall(value: string) {
    setHall(value)
    setTable(1)
    setSeat(1)
  }
  return (
    <details>
      <summary>Excluded seats · {values.length}</summary>
      <div className="fields space">
        {values.map((value) => {
          const [eid, hid, t, n] = value.split(':')
          return (
            <div key={value} className="memberLine">
              <span>
                {w.events.find((e) => e.id === eid)?.name} · {w.halls.find((h) => h.id === hid)?.name} · T
                {t} / S{n}
              </span>
              <button
                type="button"
                className="txt"
                onClick={() => change(values.filter((v) => v !== value))}
              >
                Remove
              </button>
            </div>
          )
        })}
        <div className="pair">
          <label>
            Event
            <select
              value={eventId}
              onChange={(e) => {
                setEvent(e.target.value)
                chooseHall(w.events.find((x) => x.id === e.target.value)!.hallId)
              }}
            >
              {w.events.map((e) => (
                <option value={e.id} key={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Hall
            <select value={hallId} onChange={(e) => chooseHall(e.target.value)}>
              {options(w)}
            </select>
          </label>
        </div>
        <div className="pair">
          <label>
            Table to exclude from
            <select
              value={table}
              onChange={(e) => {
                setTable(+e.target.value)
                setSeat(1)
              }}
            >
              {Array.from({ length: hall.tables }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <label>
            Seat to exclude
            <select value={seat} onChange={(e) => setSeat(+e.target.value)}>
              {Array.from({ length: capacity }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
        </div>
        <button
          className="btn secondary"
          type="button"
          disabled={values.includes(id)}
          onClick={() => change([...values, id])}
        >
          Exclude seat
        </button>
      </div>
    </details>
  )
}

export function Chair({ w, g, ev, hall, save, busy }: Editor & { g: Guest; ev: WeddingEvent; hall: Hall }) {
  const a = w.assignments.find((x) => x.eventId === ev.id && x.guestId === g.id)
  const [table, t] = useState(a?.table || 1),
    [seat, s] = useState(a?.seat || 1),
    [locked, lock] = useState(!!a?.locked)
  const other = w.assignments.find(
    (x) => x.eventId === ev.id && x.table === table && x.seat === seat && x.guestId !== g.id,
  )
  const swap = w.guests.find((x) => x.id === other?.guestId)
  const current: Assignment = {
    table,
    seat,
    guestId: g.id,
    locked,
    hallId: hall.id,
    eventId: ev.id,
    revision: w.revision,
    seatId: [ev.id, hall.id, table, seat].join(':'),
  }
  return (
    <div className="fields">
      <h3>Seat assignment</h3>
      <p className="hint">
        {ev.name} · {hall.name} · {g.rsvp}
      </p>
      {!ev.seated ? (
        <p>Open seating for this event.</p>
      ) : (
        <>
          <div className="pair">
            <label>
              Table
              <select disabled={a?.locked} value={table} onChange={(e) => t(+e.target.value)}>
                {Array.from({ length: hall.tables }, (_, i) => (
                  <option key={i}>{i + 1}</option>
                ))}
              </select>
            </label>
            <label>
              Seat
              <select disabled={a?.locked} value={seat} onChange={(e) => s(+e.target.value)}>
                {Array.from({ length: 8 }, (_, i) => (
                  <option key={i}>{i + 1}</option>
                ))}
              </select>
            </label>
          </div>
          {swap && (
            <p className="warning">
              {a
                ? 'Swap with ' +
                  swap.name +
                  '? They will move to Table ' +
                  a.table +
                  ', Seat ' +
                  a.seat +
                  '.'
                : swap.name + ' is seated here. Choose a free seat.'}
            </p>
          )}
          <label className="tick">
            <input type="checkbox" checked={locked} onChange={(e) => lock(e.target.checked)} />
            Lock this physical seat
          </label>
          <button
            className="btn"
            disabled={busy || !!(swap && !a)}
            onClick={() =>
              save({
                type: 'seat',
                eventId: ev.id,
                guestId: g.id,
                table,
                seat,
                locked,
                swapGuestId: swap?.id,
              })
            }
          >
            {a?.locked && !locked ? 'Release lock' : swap ? 'Confirm seat swap' : 'Save assignment'}
          </button>
          <Navigation
            hall={hall}
            assignment={current}
            mode="preview"
            stepFree={g.stepFree}
            halls={w.halls}
          />
        </>
      )}
    </div>
  )
}
export function EventEdit({ w, ev, save, busy }: Editor & { ev?: WeddingEvent }) {
  return (
    <form
      className="fields"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        save({
          type: 'event',
          event: {
            id: ev?.id || '',
            name: val(f, 'name'),
            start: val(f, 'start'),
            end: val(f, 'end'),
            seated: f.has('seated'),
            hallId: ev?.hallId || val(f, 'hallId'),
          },
        })
      }}
    >
      <label>
        Event name
        <input required name="name" defaultValue={ev?.name} />
      </label>
      <label>
        Start · IST
        <input
          type="datetime-local"
          required
          name="start"
          defaultValue={ev ? local(ev.start) : w.date + 'T17:00'}
        />
      </label>
      <label>
        End · IST
        <input
          type="datetime-local"
          required
          name="end"
          defaultValue={ev ? local(ev.end) : w.date + 'T18:00'}
        />
      </label>
      <label>
        Hall
        <select disabled={!!ev} name="hallId" defaultValue={ev?.hallId}>
          {options(w)}
        </select>
      </label>
      {ev && <p className="hint">To change a confirmed location, request a reservation in Halls.</p>}
      <label className="tick">
        <input name="seated" type="checkbox" defaultChecked={ev?.seated ?? true} />
        Assigned seating
      </label>
      <button className="btn" disabled={busy}>
        Save event
      </button>
    </form>
  )
}
export function HallEdit({
  w,
  h,
  ev,
  save,
  busy,
  plan,
}: Editor & { h?: Hall; ev: WeddingEvent; plan: (id: string) => void }) {
  const [slots, edit] = useState(h?.slots || [])
  const [withdraw, setWithdraw] = useState(false)
  const booked = w.reservations.find((x) => x.eventId === ev.id && x.hallId === h?.id)
  return (
    <div className="fields">
      {h && (
        <>
          <h3>Reservation</h3>
          <p className="hint">
            {ev.name} · {dt(ev.start)} IST
            <br />
            {h.indoor ? 'Indoor' : 'Outdoor'} · {h.capacity} places · {h.accessible} step-free
          </p>
          {booked && (
            <p className="warning">Simulated reservation · {booked.reference.replace(/^SANDBOX-/, '')}</p>
          )}
          {booked && !withdraw && (
            <button className="link-btn" onClick={() => setWithdraw(true)}>
              Report hall cancellation
            </button>
          )}
          {booked && withdraw && (
            <div className="fields">
              <p>
                Remove the {ev.name.toLowerCase()} reservation at {h.name}? Guests will stop seeing
                directions until you approve another hall.
              </p>
              <div className="inline">
                <button
                  disabled={busy}
                  className="btn"
                  onClick={() => save({ type: 'hallIncident', hallId: h.id, eventId: ev.id })}
                >
                  Confirm cancellation
                </button>
                <button className="link-btn" disabled={busy} onClick={() => setWithdraw(false)}>
                  Keep reservation
                </button>
              </div>
            </div>
          )}
          {!booked && (
            <button className="btn" disabled={busy} onClick={() => plan(h.id)}>
              Request a reservation
            </button>
          )}
          <Navigation hall={h} halls={w.halls} mode="preview" />
        </>
      )}
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          save({
            type: 'hall',
            hall: {
              id: h?.id || '',
              name: val(f, 'name'),
              tables: +val(f, 'tables'),
              capacity: +val(f, 'capacity'),
              accessible: +val(f, 'accessible'),
              cost: paise(f.get('cost')),
              indoor: f.has('indoor'),
              available: f.has('available'),
              entrance: val(f, 'entrance'),
              floor: val(f, 'floor'),
              slots: slots.length ? slots : undefined,
            },
          })
        }}
      >
        <label>
          Hall name
          <input required name="name" defaultValue={h?.name} />
        </label>
        <div className="pair">
          <label>
            Tables of eight
            <input name="tables" type="number" min={1} max={20} required defaultValue={h?.tables || 16} />
          </label>
          <label>
            Usable capacity
            <input
              name="capacity"
              type="number"
              required
              min={1}
              max={160}
              defaultValue={h?.capacity || 128}
            />
          </label>
        </div>
        <div className="pair">
          <label>
            Step-free places
            <input name="accessible" type="number" min={0} required defaultValue={h?.accessible ?? 8} />
          </label>
          <label>
            Quote (₹)
            <input
              name="cost"
              type="number"
              min={0}
              required
              step=".01"
              defaultValue={h ? h.cost / 100 : 0}
            />
          </label>
        </div>
        <div className="pair">
          <label>
            Venue floor
            <input name="floor" maxLength={40} defaultValue={h?.floor} placeholder="e.g. Ground" />
          </label>
          <label>
            Entrance
            <select name="entrance" defaultValue={h?.entrance}>
              <option>West entrance</option>
              <option>East entrance</option>
            </select>
          </label>
        </div>
        <div className="inline">
          <label className="tick">
            <input type="checkbox" name="indoor" defaultChecked={h?.indoor ?? true} />
            Indoor
          </label>
          <label className="tick">
            <input type="checkbox" name="available" defaultChecked={h?.available ?? true} />
            Available
          </label>
        </div>
        <h3>Time slots</h3>
        {slots.length === 0 && <p className="hint">All day, subject to availability.</p>}
        {slots.map((slot, i) => (
          <fieldset key={i} className="fields">
            {(['start', 'end'] as const).map((k) => (
              <label key={k}>
                {k === 'start' ? 'From' : 'Until'} · IST
                <input
                  type="datetime-local"
                  required
                  value={local(slot[k])}
                  onChange={(e) => {
                    if (e.target.value)
                      edit(
                        slots.map((p, j) =>
                          i === j ? { ...p, [k]: new Date(e.target.value + '+05:30').toISOString() } : p,
                        ),
                      )
                  }}
                />
              </label>
            ))}
            <div className="inline">
              <label className="tick">
                <input
                  type="checkbox"
                  checked={slot.available}
                  onChange={(e) =>
                    edit(slots.map((x, j) => (j === i ? { ...x, available: e.target.checked } : x)))
                  }
                />
                Slot available
              </label>
              <button
                type="button"
                className="icon-btn"
                aria-label="Remove slot"
                onClick={() => edit(slots.filter((_, j) => i !== j))}
              >
                <Trash2 size={17} />
              </button>
            </div>
          </fieldset>
        ))}
        <button
          type="button"
          className="btn secondary"
          onClick={() => edit([...slots, { start: ev.start, end: ev.end, available: true }])}
        >
          Add slot
        </button>
        <button className="btn save" disabled={busy}>
          Save hall
        </button>
      </form>
    </div>
  )
}
