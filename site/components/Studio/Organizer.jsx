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
import { guides, useDesk, indoorPlan, disruption, VenueArt } from './context'
import { Clock, Label, Title, Panel, Line, Btn, Couple, MenuList, Summary, SeatMap } from './Elements'
import { AssignRoom, GuestViews, RoomRegister, StayEditor } from './Lodging'
import { Organizers, InviteAccess } from './Access'

export const rsvpText = {
  attending: 'Attending',
  declining: 'Declined',
  pending: 'Awaiting reply',
  unsure: 'Not sure yet',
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
