import React, { useState } from 'react'
import { Search, Plus, ChevronRight, BedDouble } from 'lucide-react'
import { checkInText, roomName, guestSearch } from '@/lib/locations'
import { StayFields } from '@/components/Manage'
import { useDesk } from './context'

export function AssignRoom() {
  const { setMenu, all } = useDesk()
  return (
    <button type="button" className={all ? 'mainAction' : 'btn'} onClick={() => setMenu('assignRoom')}>
      <Plus size={17} />
      Assign room
    </button>
  )
}
export function GuestViews() {
  const { showRooms, setShowRooms } = useDesk()
  return (
    <div role="group" aria-label="Guest list view" className="guestViews">
      <button aria-pressed={!showRooms} onClick={() => setShowRooms(false)}>
        All guests
      </button>
      <button aria-pressed={showRooms} onClick={() => setShowRooms(true)}>
        Rooms
      </button>
    </div>
  )
}

export function RoomRegister() {
  const { w, all, list, enter } = useDesk()
  const [query, search] = useState('')
  const needle = query.trim().toLowerCase()
  const stays = (all ? list : [w])
    .flatMap((x) => x.guests.filter((g) => g.stay).map((g) => ({ g, x })))
    .filter(({ g, x }) => (guestSearch(g) + ' ' + x.couple + ' ' + x.venue).toLowerCase().includes(needle))
    .sort(
      (a, b) =>
        a.g.stay.hotel.localeCompare(b.g.stay.hotel) ||
        a.x.couple.localeCompare(b.x.couple) ||
        (a.g.stay.room || '').localeCompare(b.g.stay.room || '', undefined, { numeric: true }),
    )
  return (
    <div className="roomRegister">
      <label className="finderField">
        <Search size={17} />
        <input
          type="search"
          aria-label="Search rooms"
          placeholder="Guest, hotel, room or floor"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {stays.map(({ x, g }, i) => {
        const h = g.stay
        const prev = stays[i - 1]
        return (
          <React.Fragment key={x.id + g.id}>
            {(x.id !== prev?.x.id || h.hotel !== prev?.g.stay.hotel) && (
              <div className="hotelHeading">
                <h2>{h.hotel}</h2>
                {all && <span>{x.couple}</span>}
              </div>
            )}
            <button className="roomRow" onClick={() => enter(x, 'lodging', g.id)}>
              <BedDouble size={19} />
              <span>
                {g.name}
                <small>{roomName(h)}</small>
              </span>
              <span>{checkInText(g).replace(/(\d:\d\d) (am|pm)/, '$1\u00a0$2')}</span>
              <ChevronRight size={16} />
            </button>
          </React.Fragment>
        )
      })}
      {!stays.length && (
        <p className="nothing">
          {needle ? 'No stays match this search.' : 'No hotel stays yet. Choose Assign room to add one.'}
        </p>
      )}
    </div>
  )
}
export function StayEditor({ g }) {
  const { run, go } = useDesk()
  return (
    <form
      className="fields"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const stay = Object.fromEntries(Array.from(data, ([key, value]) => [key, String(value).trim()]))
        run({ type: 'guest', guest: { ...g, stay } }, 'people')
      }}
    >
      <StayFields stay={g.stay} required />
      <div className="inline">
        <button className="btn">Save stay</button>
        <button type="button" className="txt" onClick={() => go('people')}>
          Cancel
        </button>
      </div>
    </form>
  )
}
