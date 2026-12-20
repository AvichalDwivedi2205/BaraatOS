import { useState } from 'react'
import {
  Search,
  Plus,
  ChevronRight,
  ChevronDown,
  UserPlus,
  CircleCheckBig,
  MessageCircle,
} from 'lucide-react'
import { money } from '@/lib/format'
import { hallName, roomName, stayName, guestSearch } from '@/lib/locations'
import { by, attending, during, clockText, waitingForHost } from '@/lib/studioQueue'
import { useDesk, toolLabel, VenueArt, birds } from './context'
import { rsvpText } from './Organizer'
import { AssignRoom, GuestViews, RoomRegister } from './Lodging'
import { PickerList } from './Sidebar'

export const fullDate = (d) =>
  new Date(d + 'T12:00:00+05:30').toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  })
export function DayBoard() {
  const { list, go, enter, tickets, user } = useDesk()
  const [filter, set] = useState('all')
  const groups = [...new Set(list.map((w) => w.date))].sort()
  return (
    <div className="dayPage">
      <div className="boardHead">
        <h1>All weddings</h1>
        {user.id.startsWith('demo:') ? (
          <button className="mainAction" onClick={() => location.assign('/')}>
            Demo options
          </button>
        ) : (
          <button className="mainAction" onClick={() => go('create')}>
            <Plus size={18} />
            New wedding
          </button>
        )}
      </div>
      <div className="dayTabs">
        {[
          ['all', 'All', list.length],
          ['attention', 'Needs attention', list.filter((x) => waitingForHost(x).length).length],
        ].map(([k, lab, n]) => (
          <button aria-pressed={filter === k} key={k} onClick={() => set(k)}>
            {lab}
            <span>{n}</span>
          </button>
        ))}
      </div>
      {groups.map((date) => {
        const xs = list
          .filter((x) => x.date === date && (filter === 'all' || waitingForHost(x).length))
          .sort((a, b) =>
            (waitingForHost(a)[0]?.due || 'z').localeCompare(waitingForHost(b)[0]?.due || 'z'),
          )
        return xs.length ? (
          <section key={date} className="weddingDay">
            <h2>
              {fullDate(date)}
              <small>{[...new Set(xs.map((x) => x.city))].join(' · ')} · IST</small>
            </h2>
            {xs.map((x) => {
              const tasks = waitingForHost(x),
                a = tasks[0],
                e = during(x)[0],
                live = e?.start <= x.now
              const issue =
                a?.kind === 'trip'
                  ? 'Replace ' + a.g.name.split(' ')[0] + '’s ' + a.p.kind
                  : a?.kind === 'venue'
                    ? a.to
                      ? 'Review ' + a.event.name.toLowerCase() + ' move'
                      : 'Review venue limit'
                    : a?.d?.id?.startsWith('access-')
                      ? 'Check ramp access'
                      : a?.title
              return (
                <article className="weddingRow" key={x.id}>
                  <button
                    className="weddingInfo"
                    onClick={() => enter(x, 'schedule')}
                    aria-label={'Open ' + x.couple + ' schedule'}
                  >
                    <VenueArt x={x} />
                    <span>
                      <strong>{x.couple}</strong>
                      <small>
                        {x.venue} · {attending(x)} guests
                      </small>
                    </span>
                  </button>
                  <button className="dayTime" onClick={() => enter(x, 'schedule')}>
                    <span>{e ? (live ? 'Now' : clockText(e.start)) : 'Finished'}</span>
                    <small>{e?.name || 'No events left'}</small>
                  </button>
                  {a ? (
                    <button
                      className="issue"
                      onClick={() => enter(x, 'pending', '', { focus: x.id + '@' + a.key })}
                    >
                      <span>
                        <i />
                        {issue}
                        {tasks.length > 1 && <b>+{tasks.length - 1}</b>}
                      </span>
                      <small>
                        {a.due
                          ? (a.kind === 'trip' ? 'Pickup at ' : 'By ') + clockText(a.due)
                          : 'Review update'}
                      </small>
                    </button>
                  ) : (
                    <div className="inOrder">
                      <CircleCheckBig size={17} />
                      On track
                    </div>
                  )}
                  <button
                    className="simpleIcon talkButton"
                    aria-label={'Open ' + x.couple + ' chat'}
                    onClick={() => enter(x)}
                  >
                    <MessageCircle size={19} />
                  </button>
                </article>
              )
            })}
          </section>
        ) : null
      })}
      {filter === 'attention' && !tickets.length && (
        <div className="allClear">
          <img className="birds" alt="" src={birds} />
          <h2>Everything’s handled.</h2>
        </div>
      )}
    </div>
  )
}
export function CrossTool() {
  const { page, list, enter, showRooms } = useDesk(),
    [q, type] = useState(''),
    [max, more] = useState(20)
  const guests = page === 'people',
    schedule = page === 'schedule',
    travel = page === 'travel',
    budget = page === 'settings',
    memories = page === 'memories',
    seat = page === 'seats'
  if (guests && showRooms)
    return (
      <div className="dayPage cross peopleView">
        <div className="boardHead">
          <h1>Guests</h1>
          <AssignRoom />
        </div>
        <GuestViews />
        <RoomRegister />
      </div>
    )
  const groups = list
    .flatMap((x) => {
      if (guests || travel)
        return x.guests.filter((g) => !travel || g.ride || g.stay).map((g) => ({ x, g }))
      if (schedule) return during(x).map((e) => ({ x, e }))
      return [{ x }]
    })
    .filter(({ x, g, e }) =>
      (
        x.couple +
        ' ' +
        x.venue +
        ' ' +
        (g ? guestSearch(g) : '') +
        ' ' +
        (e?.name || '') +
        ' ' +
        (x.address || '')
      )
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
    )
    .sort((a, b) =>
      schedule ? a.e.start.localeCompare(b.e.start) : guests ? a.g.name.localeCompare(b.g.name) : 0,
    )
  const total = list.reduce((sum, x) => sum + x.budget, 0)
  const committed = list.reduce((sum, x) => sum + x.committed, 0)
  const row = ({ x, g, e }) => {
    const next = during(x)[0],
      hall = by(x.halls, e?.hallId || next?.hallId),
      count = x.assignments.filter((a) => a.eventId === next?.id).length,
      trip = waitingForHost(x).find((t) => t.g?.id === g?.id && t.kind === 'trip')
    const name = guests || travel ? g.name : schedule ? e.name : budget || seat || memories ? x.couple : x.venue
    const info = guests
      ? [x.couple, roomName(g.stay)].filter(Boolean).join(' · ')
      : travel
        ? x.couple + ' · ' + (stayName(g.stay) || x.venue)
        : schedule
          ? x.couple + ' · ' + x.venue + (e.venuePending ? ' · Venue pending' : ' · ' + hallName(hall))
          : budget
            ? money(x.committed) + ' of ' + money(x.budget) + ' committed'
            : seat
              ? (next?.name || 'No upcoming event') + (hall ? ' · ' + hall.name : '')
              : memories ? x.venue + ' · ' + x.city : x.couple + ' · ' + x.address
    const side = guests
      ? rsvpText[g.rsvp]
      : travel
        ? trip
          ? 'Review ' + trip.p.kind
          : g.ride?.pickup
            ? 'Pickup ' + clockText(g.ride.pickup)
            : 'Hotel stay'
        : schedule
          ? clockText(e.start)
          : budget
            ? money(x.budget - x.committed) + ' left'
            : seat
              ? next?.seated
                ? count + ' of ' + attending(x) + ' seated'
                : 'Open seating'
              : memories ? 'Open album' : x.halls.length + ' spaces'
    const open = () =>
      trip && travel
        ? enter(x, 'pending', '', { focus: x.id + '@' + trip.key })
        : enter(x, guests ? 'edit' : schedule ? 'event' : page, g?.id || e?.id || '', {
            event: e?.id || next?.id,
          })
    return (
      <button
        key={x.id + (g?.id || e?.id || '')}
        onClick={open}
        className={'toolRow ' + (travel && trip ? 'alertRow' : '')}
      >
        <VenueArt x={x} />
        <span className="toolName">
          {name}
          <small>{info}</small>
        </span>
        <span className="toolFact">{side}</span>
        <ChevronRight size={17} />
      </button>
    )
  }
  return (
    <div className={'dayPage cross ' + page + 'View'}>
      <div className="boardHead">
        <h1>{toolLabel(page)}</h1>
        {guests && <NewGuestChoice />}
      </div>
      {guests && <GuestViews />}
      {budget && (
        <dl className="portfolioBudget">
          <div>
            <dt>Total budget</dt>
            <dd>{money(total)}</dd>
          </div>
          <div>
            <dt>Committed</dt>
            <dd>{money(committed)}</dd>
          </div>
          <div>
            <dt>Available</dt>
            <dd>{money(total - committed)}</dd>
          </div>
        </dl>
      )}
      {(guests || travel) && (
        <label className="finderField">
          <Search size={18} />
          <input
            aria-label="Filter guests"
            value={q}
            onChange={(e) => {
              type(e.target.value)
              more(20)
            }}
            placeholder="Guest, couple, venue or room"
          />
        </label>
      )}
      <div className="crossMeta">
        {guests
          ? groups.length + ' guests'
          : schedule
            ? groups.length + ' upcoming events · IST'
            : travel
              ? groups.length + ' guests with travel plans'
              : budget
                ? 'Each wedding has its own spending limit'
                : seat
                  ? 'Next event at each wedding'
                  : groups.length + ' venues'}
        <span>All weddings</span>
      </div>
      {groups.slice(0, max).map(row)}
      {!groups.length && <p className="nothing">No matches.</p>}
      {groups.length > max && (
        <button className="plainAction" onClick={() => more(max + 20)}>
          Show more <ChevronDown size={15} />
        </button>
      )}
    </div>
  )
}
export function NewGuestChoice() {
  const { menu, setMenu, enter } = useDesk()
  return (
    <div className="attach guestChoice" data-popup>
      <button className="mainAction" onClick={() => setMenu(menu === 'newGuest' ? '' : 'newGuest')}>
        <UserPlus size={17} />
        Add guest
      </button>
      {menu === 'newGuest' && <PickerList one choose={(x) => enter(x, 'edit', 'new')} />}
    </div>
  )
}
