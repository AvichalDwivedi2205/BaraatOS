import { X } from 'lucide-react'
import { useState, useRef } from 'react'
import {
  Search,
  Plus,
  Check,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Armchair,
  CarFront,
  TrainFront,
  Settings2,
  Mail,
  Ticket,
  CloudRain,
  CloudSnow,
  UserPlus,
  Eye,
  RotateCcw,
  BedDouble,
  QrCode,
} from 'lucide-react'
import { time, day, money, local } from '@/lib/format'
import { floorName, hallName, roomName, guestSearch } from '@/lib/locations'
import { by, clockText } from '@/lib/studioQueue'
import { GuestEdit, Chair, HallEdit, EventEdit, QR } from '@/components/Manage'
import { WeddingForm } from '@/components/WeddingForm'
import Travel from './Travel'
import Memories from '../Memories'
import { guides, useDesk, indoorPlan, disruption, VenueArt } from './context'
import { Clock, Label, Title, Panel, Line, Btn, Couple, MenuList, Summary, SeatMap } from './Elements'
import { AssignRoom, GuestViews, RoomRegister, StayEditor } from './Lodging'
import { Relationships, RuleSummary, ruleTally, tallyText } from './Relationships'
import { savedRules } from './seatRules'
import { Organizers, InviteAccess } from './Access'

export const rsvpText = {
  attending: 'Attending',
  declining: 'Declined',
  pending: 'Awaiting reply',
  unsure: 'Not sure yet',
}
export function Organizer() {
  const {
    page,
    w,
    go,
    showRooms,
    showRules,
    setWho,
    from,
    g,
    ev,
    item,
    act,
    run,
    p,
    tr,
    active,
    busy,
    offline,
    hall,
    event,
    cash,
  } = useDesk()
  const selected = by(w.halls, item) || hall(ev.hallId)
  const editEvent = by(w.events, item) || ev
  const done = () => go('home')
  const save = (a) =>
    run(a, { guest: 'people', event: 'schedule', seat: 'seats', hall: 'halls', hallIncident: 'home' }[a.type])
  const plan = (hallId) =>
    run({
      type: 'plan',
      eventId: ev.id,
      hallId,
      indoor: false,
      limit: w.limit,
      guided: true,
      reason: 'Venue & seating review',
    })
  const side = null
  const two = (contents, right = side, cls = '') => (
    <div className={'two ' + (right ? '' : 'single ') + cls}>
      <div>{contents}</div>
      {right}
    </div>
  )
  const frame = (child, title = guides[page], back = 'home', sub, action) => (
    <>
      <Title title={title} back={back} action={action} sub={sub} />
      {child}
    </>
  )
  const pad = (children, title, back, sub, action) =>
    frame(two(<Panel>{children}</Panel>), title, back, sub, action)
  let body
  switch (page) {
    case 'memories':
      return <Memories key={w.id} wedding={w.id} offline={offline} />
    case 'create':
    case 'settings':
      body = pad(
        <>
          {page === 'settings' && (
            <Summary
              items={[
                ['Budget', money(w.budget)],
                ['Committed', money(w.committed)],
                ['Available', money(cash)],
                ['Per change', money(w.limit)],
              ]}
            />
          )}
          <WeddingForm w={page === 'settings' ? w : undefined} act={act} done={done} busy={busy} />
          {page === 'settings' && <Organizers />}
        </>,
        undefined,
        page === 'settings' ? 'home' : 'weddings',
        null,
        page === 'settings' ? (
          <Btn secondary to="weddings">
            Switch wedding
          </Btn>
        ) : null,
      )
      break
    case 'more':
      body = frame(
        <div className="groups">
          <Panel title="Plan">
            <MenuList keys={['home', 'schedule', 'plan', 'review', 'ask']} />
          </Panel>
          <Panel title="Guests">
            <MenuList keys={['people', 'transport', 'travel', 'pass', 'today']} />
          </Panel>
          <Panel title="Venue">
            <MenuList keys={['halls', 'seats', 'qr', 'history']} />
          </Panel>
          <Panel title="Workspace">
            <MenuList keys={['weddings', 'settings', 'clock', 'index']} />
          </Panel>
        </div>,
      )
      break
    case 'clock':
      body = pad(
        <>
          <p>
            {w.demo
              ? 'Simulate a disruption. No money moves and no one is contacted.'
              : 'The rehearsal clock is available on sample weddings.'}
          </p>
          {w.demo && (
            <>
              <Line
                icon={<CloudRain />}
                main="Rain forecast"
                detail="Compare indoor reception venues"
                onClick={() => run(indoorPlan(w, 'Rain forecast'), 'pending')}
              />
              <Line
                icon={<CloudSnow />}
                main="Cold wave"
                detail="Compare indoor reception venues"
                onClick={() => run(indoorPlan(w, 'Cold wave forecast'), 'pending')}
              />
              {by(w.guests, disruption.guestId)?.ride?.pickup &&
                by(w.guests, disruption.guestId)?.ride?.arrival && (
                  <Line
                    icon={<TrainFront />}
                    main="Train 45 minutes late"
                    detail={
                      'Cancel ' +
                      by(w.guests, disruption.guestId).name.split(' ')[0] +
                      '’s cab and compare replacements'
                    }
                    onClick={() => run(disruption, 'pending')}
                  />
                )}
              <form
                className="fields space"
                onSubmit={(e) => {
                  e.preventDefault()
                  run({ type: 'clock', now: e.currentTarget.elements.stamp.value }, 'home')
                }}
              >
                <label>
                  Local time · IST
                  <input type="datetime-local" name="stamp" defaultValue={local(w.now)} required />
                </label>
                <button className="btn secondary">Set time</button>
              </form>
            </>
          )}
          <Line
            icon={<RotateCcw />}
            main="Sample scenarios"
            detail="Explore or reset sample weddings"
            onClick={() => go('sample')}
          />
        </>,
      )
      break
    case 'plan':
      body = pad(
        <form
          className="fields"
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            run({
              type: 'plan',
              eventId: f.get('event'),
              limit: Math.round(+f.get('cap') * 100),
              indoor: f.has('inside'),
              reason: 'Compare venues',
            })
          }}
        >
          <label>
            Event
            <select name="event" defaultValue={p?.eventId || ev.id}>
              {w.events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {clockText(e.start)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Maximum extra spend (₹)
            <input type="number" required min="0" name="cap" defaultValue={(p?.limit ?? w.limit) / 100} />
          </label>
          <label className="tick">
            <input type="checkbox" name="inside" defaultChecked={p?.indoor ?? true} />
            Indoor halls only
          </label>
          <p>We’ll check the space, timings and guest needs. Nothing changes until you approve.</p>
          <button className="btn">Compare venues</button>
        </form>,
      )
      break
    case 'review':
      body = p ? (
        <Review />
      ) : (
        pad(
          <>
            <p>There’s no current venue proposal. Compare available halls to start a fresh review.</p>
            <Btn to="plan" />
          </>,
        )
      )
      break
    case 'receipt':
    case 'history':
      body = <HistoryPage />
      break
    case 'schedule':
      body = frame(
        two(
          <Panel title={day(w.date)} action={<Clock />}>
            {[...w.events]
              .sort((a, b) => a.start.localeCompare(b.start))
              .map((e) => (
                <Line
                  key={e.id}
                  icon={<time>{clockText(e.start)}</time>}
                  main={e.name}
                  detail={
                    (e.venuePending ? 'Venue pending' : hallName(hall(e.hallId))) +
                    ' · Ends ' +
                    clockText(e.end)
                  }
                  end={e.seated ? 'Assigned seats' : 'Open seating'}
                  onClick={() => {
                    event(e.id)
                    go('event', e.id)
                  }}
                />
              ))}
            <div className="inline space">
              <Btn to="plan" secondary>
                Plan a venue change
              </Btn>
            </div>
          </Panel>,
        ),
        undefined,
        undefined,
        w.venue + ' · Times in IST',
        <Btn to="event" id="new">
          <Plus size={18} />
          Add event
        </Btn>,
      )
      break
    case 'event':
      body = pad(
        <EventEdit w={w} ev={item === 'new' ? undefined : editEvent} save={save} busy={busy} />,
        item === 'new' ? 'Add event' : editEvent.name,
        'schedule',
      )
      break
    case 'people':
      body = frame(
        <>
          <GuestViews />
          {showRooms ? <RoomRegister /> : <Directory />}
        </>,
        undefined,
        'home',
        w.guests.length +
          ' invited · ' +
          w.guests.filter((x) => x.rsvp === 'attending').length +
          ' attending',
        showRooms ? (
          <AssignRoom />
        ) : (
          <Btn to="edit" id="new">
            <UserPlus size={18} />
            Add guest
          </Btn>
        ),
      )
      break
    case 'lodging':
      body = g
        ? frame(
            two(
              <Panel>
                <StayEditor g={g} />
              </Panel>,
              <GuestAside g={g} hideStay />,
            ),
            g.name,
            'people',
            'Hotel stay',
          )
        : pad(<Btn to="people">Add a guest first</Btn>)
      break
    case 'transport':
    case 'edit': {
      const guest = item === 'new' ? undefined : g
      body = frame(
        two(
          <Panel>
            <GuestEdit w={w} g={guest} ride={page === 'transport'} save={save} busy={busy} />
          </Panel>,
          guest ? <GuestAside g={guest} /> : side,
        ),
        !guest ? 'Add guest' : page === 'edit' ? guest.name : 'Pickup & stay',
        'people',
        guest?.family ? guest.family + ' family' : null,
        guest ? (
          <Btn to="pass" id={guest.id} secondary>
            <Mail size={17} />
            Invitation
          </Btn>
        ) : null,
      )
      break
    }
    case 'pass':
      body = g ? (
        <InviteAccess key={g.id}>
          <GuestAside g={g} />
        </InviteAccess>
      ) : (
        pad(<Btn to="people">Add a guest first</Btn>)
      )
      break
    case 'travel':
      body = (
        <Travel
          initialKind={
            from === 'pending' && active?.kind === 'trip' && active.g.id === item ? active.p.kind : undefined
          }
          w={w}
          initial={item || tr?.guestId || g?.id}
          compare={from === 'pending'}
          onGuest={setWho}
          act={act}
          busy={busy}
          offline={offline}
          close={done}
          editGuest={(id, hotel) => go(hotel ? 'lodging' : 'transport', id)}
          simulate={() => go('clock')}
        />
      )
      break
    case 'halls':
      body = frame(
        two(
          <Panel>
            <EventTabs />
            {w.halls.map((h) => (
              <Line
                main={h.name + (h.id === ev.hallId ? (ev.venuePending ? ' · Cancelled' : ' · Current') : '')}
                key={h.id}
                detail={
                  (floorName(h.floor) || (h.indoor ? 'Indoor' : 'Outdoor')) +
                  ' · ' +
                  h.capacity +
                  ' places · ' +
                  h.accessible +
                  ' step-free'
                }
                end={money(h.cost)}
                onClick={() => go('hall', h.id)}
              />
            ))}
            <div className="inline space">
              <Btn click={() => plan()}>Compare all</Btn>
              <Btn secondary to="qr">
                <QrCode size={17} />
                Landmark signs
              </Btn>
            </div>
          </Panel>,
          <Panel cls="venuePreview">
            <VenueArt x={w} cls="venueDetail" />
            <h2>{w.venue}</h2>
            <p>{w.address}</p>
            <Btn secondary to="seats">
              See seating
            </Btn>
          </Panel>,
        ),
        'Venues',
        'home',
        'Quotes for ' + ev.name.toLowerCase(),
        <Btn to="hall" id="new">
          <Plus size={18} />
          Add hall
        </Btn>,
      )
      break
    case 'hall':
      body = pad(
        <HallEdit
          w={w}
          h={item === 'new' ? undefined : selected}
          ev={ev}
          save={save}
          busy={busy}
          plan={plan}
        />,
        item === 'new' ? 'Add hall' : selected.name,
        'halls',
      )
      break
    case 'qr':
      body = pad(<QR w={w} />, 'Landmark signs', 'halls')
      break
    case 'seats':
      body = frame(
        <>
          <EventTabs />
          {ev.seated ? (
            <>
              <SeatViews />
              {showRules ? <Relationships key={w.id + ':' + ev.id} /> : <Directory key={ev.id} seat />}
            </>
          ) : (
            <Panel>
              <p>
                Open seating at {hallName(hall(ev.hallId))}. Choose assigned seating in the event details to
                place guests at tables.
              </p>
            </Panel>
          )}
        </>,
        undefined,
        'home',
        hallName(hall(ev.hallId)) +
          ' · ' +
          w.assignments.filter((a) => a.eventId === ev.id).length +
          ' assigned',
        ev.seated ? (
          showRules ? null : (
            <Btn click={() => plan(ev.hallId)}>Propose seating</Btn>
          )
        ) : (
          <Btn to="event" id={ev.id}>
            Edit open seating
          </Btn>
        ),
      )
      break
    case 'chair':
      body = g
        ? pad(<Chair w={w} g={g} ev={ev} hall={hall(ev.hallId)} save={save} busy={busy} />, g.name, 'seats')
        : pad(<Btn to="people" />)
      break
  }
  return <div className="wrap inner">{body}</div>
}
export function ContextCard() {
  const { w, go, cash, r } = useDesk()
  return (
    <Panel cls="context">
      <VenueArt x={w} cls="venueDetail" />
      <Label>
        {w.city} · {day(w.date)}
      </Label>
      <h2>
        <Couple />
      </h2>
      <Summary
        items={[
          ['Venue', w.venue],
          ['Guests', w.guests.length],
          ['Uncommitted', money(cash)],
        ]}
      />
      <Line main="Wedding settings" icon={<Settings2 size={18} />} onClick={() => go('settings')} />
      {r && <Line main="Guest view" icon={<Eye size={18} />} onClick={() => go('today', r.id)} />}
    </Panel>
  )
}
export function SeatViews() {
  const { w, ev, showRules, setShowRules } = useDesk()
  const count = savedRules(w, ev.id).length
  return (
    <div role="group" aria-label="Seating view" className="guestViews">
      <button aria-pressed={!showRules} onClick={() => setShowRules(false)}>
        Guests &amp; tables
      </button>
      <button aria-pressed={showRules} onClick={() => setShowRules(true)}>
        Relationships{count ? ' · ' + count : ''}
      </button>
    </div>
  )
}
export function EventTabs({ guest = false }) {
  const { w, ev, event, g } = useDesk()
  return (
    <div className="tabs">
      {w.events
        .filter((e) => !guest || g.eventIds.includes(e.id))
        .map((e) => (
          <button key={e.id} aria-pressed={e.id === ev.id} onClick={() => event(e.id)}>
            {e.name}
            <small>{clockText(e.start)}</small>
          </button>
        ))}
    </div>
  )
}
export function Directory({ seat = false }) {
  const { w, ev, hall, g, r, go } = useDesk(),
    [q, type] = useState(''),
    [filter, filt] = useState(''),
    [t, table] = useState(null),
    [part, move] = useState(0)
  const first = useRef(null)
  const alloc = w.assignments.filter((a) => a.eventId === ev.id)
  const list = w.guests
    .filter(
      (a) =>
        (!seat || a.eventIds.includes(ev.id)) &&
        (!t || alloc.some((x) => x.table === t && x.guestId === a.id)) &&
        guestSearch(a).includes(q.trim().toLowerCase()) &&
        (!filter || filter === a.rsvp),
    )
    .sort((a, b) => Number(b === r) - Number(a === r) || a.name.localeCompare(b.name))
  const pageTo = (n) => {
    move(n)
    first.current?.scrollIntoView({ block: 'start' })
  }
  return (
    <div ref={first} className={'two directory ' + (seat ? 'seating' : '')}>
      <Panel>
        <div className="searchline">
          <label>
            <Search size={17} />
            <input
              type="search"
              aria-label="Search guests"
              value={q}
              onChange={(e) => {
                type(e.target.value)
                move(0)
              }}
              placeholder="Search"
            />
          </label>
          <select
            aria-label="RSVP filter"
            value={filter}
            onChange={(e) => {
              filt(e.target.value)
              move(0)
            }}
          >
            <option value="">All replies</option>
            {Object.entries(rsvpText).map(([k, text]) => (
              <option key={k} value={k}>
                {text}
              </option>
            ))}
          </select>
        </div>
        {t && (
          <button
            className="txt"
            onClick={() => {
              table(null)
              move(0)
            }}
          >
            Table {t} · Clear filter <X size={15} />
          </button>
        )}
        {list.length === 0 && (
          <p className="space">
            {w.guests.length ? 'No matches. Try a different name or filter.' : 'Your guest list is empty.'}
          </p>
        )}
        {list.slice(part * 12, part * 12 + 12).map((a) => {
          const seatAt = alloc.find((x) => x.guestId === a.id)
          return (
            <Line
              key={a.id}
              icon={
                <span className="initials">
                  {a.name
                    .split(' ')
                    .map((x) => x[0])
                    .join('')
                    .slice(0, 2)}
                </span>
              }
              main={a.name}
              detail={[
                !seat && roomName(a.stay),
                a.stepFree ? 'Step-free' : null,
                a.warm ? 'Warm seat' : null,
                seatAt?.locked ? 'Seat locked' : null,
                a.ride?.pickup ? 'Pickup ' + time(a.ride.pickup) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              end={
                seat
                  ? seatAt
                    ? 'T' + seatAt.table + ' · Seat ' + seatAt.seat
                    : 'Unassigned'
                  : rsvpText[a.rsvp]
              }
              onClick={() => go(seat ? 'chair' : 'edit', a.id)}
            />
          )
        })}
        {list.length > 12 && (
          <div className="rowHead paging">
            <button className="txt" disabled={!part} onClick={() => pageTo(part - 1)}>
              <ChevronLeft size={16} />
              Previous
            </button>
            <small>
              {part * 12 + 1}–{Math.min(part * 12 + 12, list.length)} of {list.length}
            </small>
            <button className="txt" disabled={part * 12 + 12 >= list.length} onClick={() => pageTo(part + 1)}>
              Next
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </Panel>
      {seat ? (
        <Panel title={hall(ev.hallId).name} cls="context">
          <SeatMap
            hall={hall(ev.hallId)}
            assignments={alloc}
            onTable={(n) => {
              table(n)
              move(0)
            }}
            selected={t}
          />
          <small>Select a table to filter the guest list.</small>
        </Panel>
      ) : list.length ? (
        <GuestAside g={list.find((x) => x.id === g?.id) || list[0]} />
      ) : (
        <ContextCard />
      )}
    </div>
  )
}
export function GuestAside({ g, hideStay = false }) {
  const { w, hall, go, event } = useDesk()
  return (
    <Panel cls="context">
      <Label>{rsvpText[g.rsvp]}</Label>
      <h2>{g.name}</h2>
      {!hideStay && (
        <Line
          icon={<BedDouble size={19} />}
          main={g.stay?.hotel || 'Assign a room'}
          detail={roomName(g.stay)}
          onClick={() => go('lodging', g.id)}
        />
      )}
      {w.events
        .filter((e) => g.eventIds.includes(e.id))
        .map((e) => {
          const a = w.assignments.find((x) => x.eventId === e.id && x.guestId === g.id)
          return (
            <Line
              icon={<Armchair size={19} />}
              key={e.id}
              main={e.name}
              detail={
                e.venuePending
                  ? 'Pending'
                  : hallName(hall(e.hallId)) + (a ? ' · T' + a.table + ' / S' + a.seat : '')
              }
              onClick={() => {
                event(e.id)
                go('chair', g.id)
              }}
            />
          )
        })}
      <Line
        icon={<CarFront size={19} />}
        main="Edit pickup & stay"
        detail={g.ride?.pickup ? time(g.ride.pickup) + ' · ' + g.ride.point : 'No pickup assigned'}
        onClick={() => go('transport', g.id)}
      />
      <Line icon={<Ticket size={19} />} main="Compare bookings" onClick={() => go('travel', g.id)} />
      <Line icon={<Mail size={19} />} main="Invitation access" onClick={() => go('pass', g.id)} />
      <Btn to="today" id={g.id} secondary>
        <Eye size={17} />
        Guest view
      </Btn>
    </Panel>
  )
}
export function Review() {
  const { w, go, p, chosen: e, hall, cash, run, r } = useDesk()
  const old = hall(e.hallId),
    next = p.hallId && hall(p.hallId),
    cheaper = p.suggestedLimit
  const [tab, show] = useState('Impact'),
    [q, type] = useState(''),
    [t, pick] = useState(null)
  const rows = p.assignments
    .map((a) => ({ ...a, name: by(w.guests, a.guestId)?.name }))
    .filter((a) => (!t || a.table === t) && a.name?.toLowerCase().includes(q.toLowerCase()))
    .sort(
      (a, b) =>
        Number(b.guestId === r?.id) - Number(a.guestId === r?.id) || a.table - b.table || a.seat - b.seat,
    )
  const approve = () => run({ type: 'approve', proposalId: p.id, key: crypto.randomUUID() }, 'receipt')
  const tally = next ? ruleTally(w, e.id, next, p.assignments) : null
  const approver = (
    <Panel cls="reviewAside">
      <Label>
        {clockText(e.start)} · {e.name}
      </Label>
      <h2>{next ? money(p.cost) : 'Plan blocked'}</h2>
      {next ? (
        <>
          <p>
            {next.name} for {p.affected} guests.{' '}
            {old.id !== next.id && !e.venuePending ? 'Release ' + old.name + ' on approval.' : ''}
          </p>
          <Summary
            items={[
              ['Change limit', money(p.limit)],
              ['Budget left after', money(cash - p.cost)],
            ]}
          />
          <Btn click={approve}>
            Approve {next.name} · {money(p.cost)}
          </Btn>
        </>
      ) : (
        <>
          <p>{p.warnings.join(' ')}</p>
          {cheaper != null && (
            <Btn
              click={() => {
                show('Impact')
                run({
                  type: 'plan',
                  eventId: e.id,
                  indoor: p.indoor,
                  limit: cheaper,
                  reason: 'Revised limit',
                })
              }}
            >
              Review at {money(cheaper)}
            </Btn>
          )}
          {!cheaper && <Btn to="seats">Check seat locks</Btn>}
        </>
      )}
      <small>Rehearsal only. No charge or message will be sent.</small>
      <div className="inline">
        <button className="txt" onClick={() => go('plan')}>
          Edit limits
        </button>
        <button className="txt" onClick={() => run({ type: 'reject', proposalId: p.id }, 'home')}>
          Reject plan
        </button>
      </div>
    </Panel>
  )
  return (
    <>
      <Title
        title={
          next
            ? next.id === old.id
              ? 'Review seating'
              : 'Move to ' + next.name + '?'
            : 'No hall fits this plan'
        }
        sub={
          p.reason +
          ' · Decide by ' +
          time(p.deadline) +
          ' IST' +
          (next ? ' · ' + money(p.cost) + ' extra' : '')
        }
      />
      <div className="two reviewGrid">
        <Panel cls="reviewBody">
          {next ? (
            <div className="tabs">
              {['Impact', 'Seats', 'Venues', 'Checks'].map((k) => (
                <button aria-pressed={tab === k} key={k} onClick={() => show(k)}>
                  {k}
                </button>
              ))}
            </div>
          ) : (
            <div className="notice">
              <b>{money(p.limit)} limit</b>
              <p>
                {cheaper
                  ? 'The least expensive verified option is ' +
                    money(cheaper) +
                    ', ' +
                    money(cheaper - p.limit) +
                    ' above your cap.'
                  : p.warnings.join(' ')}
              </p>
            </div>
          )}
          {next && tab === 'Impact' && (
            <>
              <div className="compare">
                <div>
                  <Label>Current</Label>
                  <h3>{old.name}</h3>
                  <small>{e.venuePending ? 'Cancelled' : old.entrance}</small>
                </div>
                <div>
                  <Label>Proposed</Label>
                  <h3>{next.name}</h3>
                  <small>{next.entrance}</small>
                </div>
              </div>
              <Summary
                items={[
                  ['Time unchanged', clockText(e.start) + ' – ' + clockText(e.end)],
                  ['Capacity', p.affected + ' of ' + next.capacity + ' seats'],
                  ['Step-free places', next.accessible],
                  ...(tally ? [['Seating rules', tallyText(tally)]] : []),
                  ['Unchanged', 'Other events, rides & stays'],
                ]}
              />
              {r && p.assignments.some((a) => a.guestId === r.id) && (
                <div className="notice">
                  <Label>Guest preview · {r.name}</Label>
                  <h3>
                    {next.name} · Table{' '}
                    {rows.find((a) => a.guestId === r.id)?.table ??
                      p.assignments.find((a) => a.guestId === r.id).table}
                    , Seat {p.assignments.find((a) => a.guestId === r.id).seat}
                  </h3>
                  <p>Guests see this change only after approval.</p>
                </div>
              )}
            </>
          )}
          {next && tab === 'Seats' && (
            <>
              <SeatMap hall={next} assignments={p.assignments} onTable={pick} selected={t} />
              <RuleSummary w={w} eventId={e.id} hall={next} assignments={p.assignments} />
              <label>
                Proposed seats
                <input
                  type="search"
                  placeholder="Search by name"
                  value={q}
                  onChange={(e) => {
                    type(e.target.value)
                    pick(null)
                  }}
                />
              </label>
              {t && (
                <button className="txt" onClick={() => pick(null)}>
                  Table {t} · Clear filter <X size={15} />
                </button>
              )}
              <div className="scrollList">
                {rows.map((a) => (
                  <Line key={a.guestId} main={a.name} end={'Table ' + a.table + ' · Seat ' + a.seat} />
                ))}
                {!rows.length && <p>No matching seats</p>}
              </div>
            </>
          )}
          {(!next || tab === 'Venues') &&
            p.options.map((o) => (
              <Line
                key={o.hallId}
                main={hall(o.hallId).name}
                end={money(o.cost)}
                detail={o.reasons.join(' ') || (p.hallId === o.hallId ? 'Proposed' : 'Available')}
                onClick={
                  !o.reasons.length && o.hallId !== p.hallId
                    ? () => {
                        show('Impact')
                        run({
                          type: 'plan',
                          eventId: e.id,
                          indoor: p.indoor,
                          hallId: o.hallId,
                          limit: p.limit,
                        })
                      }
                    : undefined
                }
              />
            ))}
          {tab === 'Checks' && next && (
            <>
              {p.checks.map((x) => (
                <Line key={x} icon={<Check size={18} />} main={x} />
              ))}
              <details>
                <summary>How this was checked</summary>
                {p.evidence.map((x) => (
                  <p key={x}>{x}</p>
                ))}
              </details>
            </>
          )}
        </Panel>
        {approver}
      </div>
    </>
  )
}
export function HistoryPage() {
  const { w, page, cash, r } = useDesk(),
    last = w.history.find((x) => x.reference)
  return (
    <>
      <Title
        title={page === 'receipt' && last ? 'Change confirmed' : 'History'}
        sub={'Revision ' + w.revision + ' · ' + money(cash) + ' remaining'}
      />
      <div className="two">
        <Panel>
          {w.history.length === 0 && (
            <p>No changes yet. Approved plans and guest updates will appear here.</p>
          )}
          {w.history.map((x) => (
            <article className="log" key={x.id}>
              <Label>
                {time(x.at)} IST &nbsp;·&nbsp; REV {x.revision}
              </Label>
              <h3>{x.title}</h3>
              <p>{x.detail}</p>
              {x.reference && <small>Rehearsal receipt · {x.reference}</small>}
              {x.evidence && (
                <details>
                  <summary>Planning evidence</summary>
                  {x.evidence.map((a, i) => (
                    <p key={i}>{a}</p>
                  ))}
                </details>
              )}
            </article>
          ))}
        </Panel>
        {last && r ? (
          <Panel cls="context">
            <CheckCircle2 />
            <h2>Itinerary updated</h2>
            <p>Review the confirmed schedule from {r.name}’s perspective.</p>
            <Btn to="today" id={r.id}>
              View guest update
            </Btn>
            <Btn secondary to="home">
              Back to today
            </Btn>
          </Panel>
        ) : (
          <ContextCard />
        )}
      </div>
    </>
  )
}
