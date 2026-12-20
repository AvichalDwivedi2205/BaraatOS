import { X } from 'lucide-react'
import { useEffect, useState, useRef } from 'react'
import {
  Search,
  Plus,
  Check,
  ChevronsUpDown,
  ChevronDown,
  ArrowUpRight,
  ArrowRight,
  Settings2,
  Wallet,
  Eye,
  RotateCcw,
  Copy,
  SquarePen,
  PanelLeft,
  PanelLeftOpen,
  CalendarHeart,
} from 'lucide-react'
import { day } from '@/lib/format'
import { hallName, stayName } from '@/lib/locations'
import { by, waitingForHost } from '@/lib/studioQueue'
import { icons, useDesk, toolsList, toolLabel, firstGuest, VenueArt } from './context'

export function PickerList({ choose, one = false }) {
  const { list, all, scope } = useDesk()
  return (
    <div className="floater weddingList">
      <h4>{one ? 'Choose a wedding' : 'Switch wedding'}</h4>
      {!one && (
        <button onClick={() => choose(null)}>
          <i className="allGlyph">
            <CalendarHeart size={18} />
          </i>
          <span>
            All weddings<small>{list.length} celebrations</small>
          </span>
          {all && <Check size={16} />}
        </button>
      )}
      {list.map((x) => (
        <button key={x.id} onClick={() => choose(x)}>
          <VenueArt x={x} />
          <span>
            {x.couple}
            <small>
              {x.venue} · {day(x.date).slice(0, -5)}
            </small>
          </span>
          {scope === x.id && !one ? <Check size={16} /> : null}
        </button>
      ))}
    </div>
  )
}
export function WeddingPicker({ composer = false }) {
  const { w, all, menu, setMenu, enter, page, topic } = useDesk()
  const name = composer ? 'chatPicker' : 'pagePicker'
  return (
    <div className={'attach weddingPicker ' + name} data-popup>
      <button
        className="pickButton"
        onClick={() => setMenu(menu === name ? '' : name)}
        aria-label={(composer ? 'Chat wedding, ' : 'Wedding menu for ') + (all ? 'All weddings' : w.couple)}
        aria-expanded={menu === name}
      >
        {all ? <CalendarHeart size={17} /> : <VenueArt x={w} />}
        <span>{all ? 'All weddings' : w.couple}</span>
        <ChevronDown size={14} />
      </button>
      {menu === name && (
        <PickerList
          choose={(x) =>
            enter(
              x,
              composer
                ? 'home'
                : toolsList.includes(page) || ['pending', 'archive', 'sample'].includes(page)
                  ? page
                  : 'home',
              '',
              composer ? { topic } : {},
            )
          }
        />
      )}
    </div>
  )
}
export function QuickSearch() {
  const { go, list, enter, rooms, setMenu, menu, w, all } = useDesk()
  const assign = menu === 'assignRoom'
  const [value, set] = useState('')
  const dialog = useRef(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const needle = value.toLowerCase().trim(),
    hits = []
  const add = (name, info, open, x, keywords = '') => {
    if ([name, info, keywords].join(' ').toLowerCase().includes(needle)) hits.push({ name, info, open, x })
  }
  if (assign) {
    for (const x of all ? list : [w])
      for (const g of x.guests)
        if (!g.stay?.room && g.rsvp !== 'declining')
          add(g.name, x.couple + ' · ' + (g.stay?.hotel || x.venue), () => enter(x, 'lodging', g.id), x)
  } else {
    for (const x of list) add(x.couple, x.venue, () => enter(x), x)
    for (const page of ['weddings', ...toolsList, 'pending', 'archive', 'sample'])
      add(toolLabel(page), 'Open page', () => go(page))
    if (needle) {
      for (const x of list) {
        for (const e of x.events)
          add(e.name, x.couple + ' · Schedule', () => enter(x, 'event', e.id, { event: e.id }), x)
        for (const g of x.guests) {
          const stay = stayName(g.stay)
          const room = stay && stay.toLowerCase().includes(needle)
          add(
            g.name,
            [x.couple, stay || 'Guest'].join(' · '),
            () => enter(x, room ? 'lodging' : 'edit', g.id),
            x,
            g.family,
          )
        }
        for (const h of x.halls) add(hallName(h), x.couple + ' · Venue', () => enter(x, 'hall', h.id), x)
      }
      for (const [id, threads] of Object.entries(rooms))
        for (const [key, t] of Object.entries(threads)) {
          const x = by(list, id)
          if (!x && id !== 'all') continue
          for (const m of t.messages || [])
            add(
              m.ask,
              (x?.couple || 'All weddings') + ' · Chat',
              () =>
                enter(
                  x,
                  key.startsWith('case:') ? 'pending' : 'home',
                  '',
                  key.startsWith('case:') ? { focus: id + '@' + key.slice(5) } : { topic: key },
                ),
              x,
              m.text,
            )
          for (const [i, chat] of (t.archived || []).entries()) {
            if (!chat.rows.length) continue
            add(
              chat.rows[0].ask,
              (x?.couple || 'All weddings') + ' · Archived chat',
              () => enter(x, 'archive', id + '@' + key + '@' + i),
              x,
              chat.rows.map((m) => m.ask + ' ' + m.text).join(' '),
            )
          }
        }
    }
  }
  // Exact guest, tool and chat matches precede broad matches on wedding or room names.
  if (needle) {
    const rank = (hit) => {
      const title = hit.name.toLowerCase()
      return title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3
    }
    hits.sort((a, b) => rank(a) - rank(b))
  }
  return (
    <dialog
      ref={dialog}
      className="finder"
      data-popup
      onClick={(e) => {
        if (e.target === dialog.current) setMenu('')
      }}
      onCancel={(e) => {
        e.preventDefault()
        setMenu('')
      }}
      aria-label={assign ? 'Assign room' : 'Search wedding workspace'}
    >
      <div className="searchInside">
        <label>
          <Search size={20} />
          <input
            autoFocus
            aria-label={assign ? 'Find a guest without a room' : 'Search all weddings'}
            placeholder={assign ? 'Find a guest without a room…' : 'Search guests, venues or chats…'}
            value={value}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                hits[0]?.open()
              }
            }}
          />
          <button aria-label="Close search" onClick={() => setMenu('')}>
            <X size={20} />
          </button>
        </label>
        <div className="searchHits">
          {hits.slice(0, 30).map((a, i) => (
            <button key={i} onClick={a.open}>
              {a.x ? <VenueArt x={a.x} /> : <ArrowRight size={18} />}
              <span>
                {a.name}
                <small>{a.info}</small>
              </span>
            </button>
          ))}
          {!hits.length && (
            <p>
              {assign
                ? 'No matching guests without a room.'
                : 'No results. Try a couple’s name or a guest’s surname.'}
            </p>
          )}
        </div>
      </div>
    </dialog>
  )
}
export function StudioHeader() {
  const {
    go,
    page,
    list,
    scope,
    all,
    enter,
    g,
    tickets,
    menu,
    setMenu,
    fold,
    drawer,
    showDrawer,
    clearRoom,
    topic,
    setTopic,
    rooms,
    user,
    notice,
  } = useDesk()
  const rail = useRef(null),
    toggle = (k) => setMenu(menu === k ? '' : k)
  const tools = toolsList.map((k) => [k, toolLabel(k), k === 'settings' ? Wallet : icons[k]])
  const recent = Object.entries(rooms[scope] || {})
    .filter(([key, t]) => !key.startsWith('case:') && t.messages?.length)
    .slice(-4)
    .reverse()
  const openPanel = () => (matchMedia('(max-width:940px)').matches ? showDrawer(true) : fold(false))
  useEffect(() => {
    if (!drawer) return
    const saved = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    rail.current.querySelector('button')?.focus()
    const main = document.querySelector('main'),
      header = document.querySelector('.masthead')
    main.inert = header.inert = true
    const close = () => {
      if (window.innerWidth > 940) showDrawer(false)
    }
    window.addEventListener('resize', close)
    return () => {
      document.body.style.overflow = saved
      main.inert = header.inert = false
      window.removeEventListener('resize', close)
    }
  }, [drawer, showDrawer])
  function fresh() {
    clearRoom(topic, scope)
    go('home')
  }
  const scopedDest = toolsList.includes(page)
    ? page
    : ['pending', 'archive', 'sample'].includes(page)
      ? page
      : 'home'
  return (
    <>
      {drawer && (
        <button className="curtain" aria-label="Close navigation" onClick={() => showDrawer(false)} />
      )}
      <aside ref={rail} className="rail" aria-label="Wedding workspace">
        <div className="railTitle">
          <button className="chatLogo" onClick={() => go('home')}>
            Baraat<span>OS</span>
          </button>
          <button
            className="simpleIcon"
            aria-label="Collapse sidebar"
            onClick={() => (drawer ? showDrawer(false) : fold(true))}
          >
            <PanelLeft size={19} />
          </button>
        </div>
        <div className="railScroll">
          <nav aria-label="Workspace tools">
            <button className={'navLine ' + (page === 'home' ? 'chosen' : '')} onClick={fresh}>
              <SquarePen />
              New chat
            </button>
            <button className="navLine" onClick={() => toggle('search')}>
              <Search />
              Search<kbd>⌘ K</kbd>
            </button>
            <button
              className={'navLine ' + (page === 'weddings' ? 'chosen' : '')}
              onClick={() => go('weddings')}
            >
              <CalendarHeart />
              All weddings
            </button>
            <h3>Tools</h3>
            {tools.map(([k, label, I]) => (
              <button className={'navLine ' + (page === k ? 'chosen' : '')} key={k} onClick={() => go(k)}>
                <I />
                {label}
              </button>
            ))}
          </nav>
          <div className="railGroup">
            <h3>
              Weddings
              {!user.id.startsWith('demo:') && (
                <button title="Add wedding" aria-label="Add wedding" onClick={() => go('create')}>
                  <Plus size={16} />
                </button>
              )}
            </h3>
            {list.map((x) => (
              <button
                className={'navLine quickWedding ' + (scope === x.id ? 'chosen' : '')}
                key={x.id}
                onClick={() => enter(x, scopedDest)}
              >
                <VenueArt x={x} />
                <span>{x.couple}</span>
                {!!waitingForHost(x).length && <i title="Decisions pending" />}
              </button>
            ))}
          </div>
          {!!recent.length && (
            <div className="railGroup recents">
              <h3>Recent chats</h3>
              {recent.map(([key, t]) => (
                <button
                  className="navLine"
                  key={key}
                  onClick={() => {
                    setTopic(key)
                    go('home')
                  }}
                >
                  <span>{t.messages[0].ask}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="railEnd" data-popup>
          <button onClick={() => toggle('account')} className="account" aria-label="Organizer menu">
            <span>{user.name.charAt(0)}</span>
            <b>
              {user.name}
              <small>{user.id.startsWith('demo:') ? 'Organizer · Demo' : 'Organizer'}</small>
            </b>
            <ChevronsUpDown size={16} />
          </button>
          {menu === 'account' && (
            <div className="floater accountPop">
              <button onClick={() => go('weddings')}>
                <CalendarHeart size={17} />
                Manage weddings
              </button>
              {user.id.startsWith('demo:') ? (
                <button onClick={() => location.assign('/')}>Demo options</button>
              ) : (
                <>
                  <button onClick={() => go('create')}>
                    <Plus size={17} />
                    New wedding
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(user.id)
                        notice('Organizer ID copied')
                      } catch {
                        window.prompt('Copy your organizer ID', user.id)
                      }
                      setMenu('')
                    }}
                  >
                    <Copy size={17} />
                    Copy my organizer ID
                  </button>
                </>
              )}
              <button onClick={() => go('sample')}>
                <RotateCcw size={17} />
                Try a scenario
              </button>
              <button onClick={() => (all ? toggle('accountPick') : go('settings'))}>
                <Settings2 size={17} />
                Wedding details
              </button>
            </div>
          )}
          {menu === 'accountPick' && <PickerList one choose={(x) => enter(x, 'settings')} />}
        </div>
      </aside>
      <header className="masthead">
        <div className="barLeft">
          <button className="simpleIcon railToggle" aria-label="Wedding tools" onClick={openPanel}>
            <PanelLeftOpen size={20} />
          </button>
          <button className="chatLogo mobileMark" onClick={() => go('home')}>
            Baraat<span>OS</span>
          </button>
          {page !== 'weddings' && page !== 'create' && <WeddingPicker />}
        </div>
        <nav aria-label="Workspace">
          <div className="modeSwitch">
            {[
              ['home', 'Chat'],
              ['pending', 'Pending'],
              ['archive', 'History'],
            ].map(([key, name]) => (
              <button key={key} aria-current={page === key ? 'page' : undefined} onClick={() => go(key)}>
                {name}
                {key === 'pending' && !!tickets.length && <span className="num">{tickets.length}</span>}
              </button>
            ))}
          </div>
        </nav>
        <div className="attach guestShortcut" data-popup>
          <button className="previewButton" onClick={() => (all ? toggle('preview') : go('invite', g?.id))}>
            <Eye size={17} />
            Guest view{all ? <ChevronDown size={14} /> : <ArrowUpRight size={14} />}
          </button>
          {menu === 'preview' && <PickerList one choose={(x) => enter(x, 'invite', firstGuest(x)?.id)} />}
        </div>
      </header>
      {(menu === 'search' || menu === 'assignRoom') && <QuickSearch />}
    </>
  )
}
