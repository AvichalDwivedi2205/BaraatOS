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
