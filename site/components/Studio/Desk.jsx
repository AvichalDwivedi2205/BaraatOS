import { X } from 'lucide-react'
import { useEffect, useState, useLayoutEffect, useRef } from 'react'
import { by, openCases } from '@/lib/studioQueue'
import GuestPreview from '@/components/StudioGuest/GuestPreview'
import { useThreads } from './useThreads'
import {
  initial,
  names,
  guides,
  guestPages,
  ctx,
  toolsList,
  weddingKey,
  firstGuest,
  readLocal,
} from './context'
import { Btn } from './Elements'
import { Organizer } from './Organizer'
import { DayBoard, CrossTool } from './DayBoard'
import { StudioHeader } from './Sidebar'
import { topics, Conversation } from './Conversation'
import { Archive, Rehearsals } from './Pending'

export function Desk({ workspace, mutate, busy, offline }) {
  const { list, user, owners, members, versions } = workspace.data
  const [params] = useState(() => {
    const url = new URLSearchParams(location.search)
    if (workspace.route) {
      url.set('screen', workspace.route.screen)
      url.set('wedding', workspace.route.screen === 'weddings' ? 'all' : workspace.route.wedding)
      for (const key of ['view', 'guest', 'event', 'item', 'topic', 'focus']) url.delete(key)
    }
    if (user.id.startsWith('demo:') && url.get('screen') === 'create') url.set('screen', 'weddings')
    const requested = url.get('wedding')
    if (requested && requested !== 'all' && !list.some((x) => x.id === requested || x.code === requested)) {
      // An old link must never target another wedding that happens to share the same guest ID.
      return new URLSearchParams({ screen: 'weddings', wedding: 'all' })
    }
    return url
  })
  const [scope, setScope] = useState(() => {
    if (params.get('screen') === 'weddings') return 'all'
    const id = params.get('wedding')
    const current =
      list.find((x) => x.id === id) ||
      list.find((x) => weddingKey(x) === id && owners.includes(x.id)) ||
      list.find((x) => weddingKey(x) === id)
    const aggregate = [
      'home',
      'pending',
      'archive',
      'sample',
      'weddings',
      'create',
      'ask',
      'history',
      ...toolsList,
    ]
    return current?.id || (aggregate.includes(params.get('screen') || 'home') ? 'all' : list[0].id)
  })
  const [drawer, showDrawer] = useState(false),
    [folded, fold] = useState(() => readLocal('baraat.rail', false))
  const [guestOrigin, origin] = useState(null)
  const [remember, rememberTopics] = useState({})

  const [returnToRooms, rememberRooms] = useState(false)
  const [showRooms, setShowRooms] = useState(() => params.get('view') === 'rooms')
  const [showRules, setShowRules] = useState(() => params.get('view') === 'rules')
  const [topic, setTopic] = useState(
    Object.hasOwn(topics, params.get('topic')) ? params.get('topic') : 'Wedding',
  )
  const [focus, setFocus] = useState(params.get('focus') || '')
  const [menu, setMenu] = useState('')
  const [threadKey, restart] = useState(0)

  const { rooms, change, persist, unsaved } = useThreads(workspace)
  function updateRoom(key, fn, target = roomId) {
    change(target, key, fn)
  }
  function clearRoom(key, target = roomId) {
    restart((n) => n + 1)
    updateRoom(
      key,
      (room) => ({
        archived: room.messages?.length
          ? [{ at: w.now, rows: room.messages }, ...(room.archived || [])]
          : room.archived || [],
      }),
      target,
    )
  }
  function handleTicket(key) {
    setFocus(key.includes('@') ? key : w.id + '@' + key)
    go('pending')
  }

  const variant = initial,
    [page, setP] = useState(() =>
      Object.hasOwn(guides, params.get('screen'))
        ? { ask: 'home', history: 'archive', index: 'sample', welcome: 'weddings' }[params.get('screen')] ||
          params.get('screen')
        : 'home',
    )
  const all = scope === 'all',
    selected = by(list, scope) || list[0]
  const tickets = openCases(all ? list : [selected])
  const active = tickets.find((t) => t.uid === focus) || tickets[0]
  const w = page === 'pending' && active ? active.owner : selected
  const roomId = all && page !== 'pending' ? 'all' : w.id
  const [who, setWho] = useState(params.get('guest') || params.get('item') || 'riya'),
    [eid, event] = useState(params.get('event') || 'reception'),
    [item, select] = useState(params.get('item') || ''),
    [msg, tell] = useState('')

  const timer = useRef(null),
    [pid, choose] = useState(params.get('item') || ''),
    [from, came] = useState('home')
  const guestSide = guestPages.includes(page),
    g = by(w.guests, who) || w.guests[0],
    ev = by(w.events, eid) || w.events[0]
  const hall = (id) => by(w.halls, id),
    cash = w.budget - w.committed
  const current = w.proposals.filter((x) => ['pending', 'blocked', 'failed'].includes(x.status)),
    proposal = by(current, pid) || current[0],
    tr = (w.travelPlans || []).find((x) => ['pending', 'blocked', 'failed'].includes(x.status))
  const r = by(w.guests, 'riya') || w.guests[0],
    chosen = by(w.events, proposal?.eventId) || ev
  const notice = (text) => {
    clearTimeout(timer.current)
    tell(text)
    timer.current = setTimeout(() => tell(''), 4200)
  }
  function go(next, id = '') {
    if (busy) return
    if (guestPages.includes(next) && !g) {
      notice('Add a guest to preview their invitation.')
      return
    }
    if (page === 'lodging' && next === 'people' && returnToRooms) return enter(null, 'people')
    if (next === 'lodging') rememberRooms(false)
    setMenu('')
    showDrawer(false)
    if (next === 'weddings') {
      rememberTopics((old) => ({ ...old, [scope]: topic }))
      setScope('all')
      setFocus('')
      setTopic(remember.all || 'Wedding')
    }
    if (guestPages.includes(next) && !guestSide) origin({ scope, page })
    if (guestSide && next === 'home' && guestOrigin) {
      setScope(guestOrigin.scope)
      next = guestOrigin.page
      origin(null)
    }
    if (
      all &&
      ![
        'home',
        'ask',
        'pending',
        'history',
        'archive',
        'sample',
        'weddings',
        'index',
        'create',
        ...toolsList,
      ].includes(next)
    )
      setScope(w.id)
    if (
      all &&
      page === 'pending' &&
      ['travel', 'seats', 'settings', 'people', 'schedule'].includes(next) &&
      id
    )
      setScope(w.id)
    if (next === 'ask') next = 'home'
    if (next === 'history') next = 'archive'
    if (next === 'index') next = 'sample'
    if (next === 'home' && page === 'home') document.querySelector('.askBox textarea')?.focus()

    if (next === 'review') choose(id)
    select('')
    if (
      ['lodging', 'edit', 'transport', 'chair', 'pass', 'travel', 'invite', 'today', 'venue'].includes(
        next,
      ) &&
      id &&
      id !== 'new'
    )
      setWho(id)
    if (
      [
        'edit',
        'hall',
        'event',
        'transport',
        'lodging',
        'ask',
        'plan',
        'review',
        'chair',
        'pass',
        'today',
        'venue',
        'travel',
      ].includes(next)
    )
      select(id)
    if (page !== next) {
      came(page)
      tell('')
    }
    setP(next === 'welcome' ? 'weddings' : next)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  function enter(next, dest = 'home', id = '', extra = {}) {
    if (busy) return
    const target = next?.id || 'all'
    rememberRooms(dest === 'lodging' && all && page === 'people' && showRooms)
    rememberTopics((old) => ({ ...old, [scope]: topic }))
    setTopic(extra.topic || (scope === target ? topic : remember[target]) || 'Wedding')
    setFocus(extra.focus || '')
    setMenu('')
    showDrawer(false)
    tell('')
    if (guestPages.includes(dest)) {
      if (!next?.guests.length) {
        notice('Add a guest to preview their invitation.')
        return
      }
      origin({ scope, page })
    }
    setScope(target)
    if (next) {
      setWho(
        ['lodging', 'edit', 'chair', 'travel', 'transport', 'invite', 'today', 'pass'].includes(dest) &&
          id &&
          id !== 'new'
          ? id
          : firstGuest(next)?.id || '',
      )
      event(extra.event || by(next.events, 'reception')?.id || next.events.at(-1)?.id || '')
    }
    choose(dest === 'review' ? id : '')
    select(id)
    came(page)
    setP(dest)
    window.scrollTo({ top: 0, behavior: 'instant' })
    if (extra.prompt) {
      if (rooms[target]?.[extra.topic || 'Wedding']?.draft) {
        notice('Your earlier draft is still here.')
        return
      }

      updateRoom(extra.topic || 'Wedding', (prev) => ({ ...prev, draft: extra.prompt }), target)
    }
  }
  async function reset(scene = 'quiet', dest = 'home') {
    try {
      await persist()
      await mutate('', { type: 'rehearse', scene }, dest)
    } catch (e) {
      notice(e.message)
    }
  }
  // Quiet callers show the failure next to the control that caused it.
  async function doIt(action, quiet = false) {
    try {
      if (action.type === 'create') await persist()
      return await mutate(w.id, action)
    } catch (e) {
      if (!quiet) notice(e.message)
      throw e
    }
  }
  const act = doIt
  async function run(a, dest, id) {
    try {
      const out = await doIt(a)
      if (dest === 'pending') go('pending')
      else if (out.proposalId) go('review', out.proposalId)
      else if (dest) go(dest, id)
      if (out.message && a.type !== 'approve') notice(out.message)
      return out
    } catch {
      return null
    }
  }
  const roomsHere = rooms[roomId] || {}
  useEffect(() => {
    try {
      sessionStorage.setItem('baraat.rail', JSON.stringify(folded))
    } catch {}
  }, [folded])
  useEffect(() => {
    function keys(e) {
      if (guestSide || busy) return
      if (e.key === 'Escape') {
        if (menu) {
          if (menu === 'search') e.preventDefault()
          setMenu('')
          return
        }
        if (drawer) {
          showDrawer(false)
          return
        }
        if (page !== 'home') go('home')
        else document.querySelector('.askBox textarea')?.blur()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setMenu('search')
        return
      }
      if (e.target.closest('textarea,input,select,[contenteditable],canvas')) return
      if (e.key === '/' && page === 'home') {
        e.preventDefault()
        document.querySelector('.askBox textarea')?.focus()
      }
    }
    const outside = (e) => {
      if (menu && !e.target.closest('[data-popup]')) setMenu('')
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keys)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keys)
    }
  })
  useLayoutEffect(() => {
    document.documentElement.dataset.v = variant
    document.title = guides[page] + ' · ' + names[variant]
    try {
      let u = new URL(location.href)
      for (const name of ['variant', 'scene', 'guest', 'event', 'item', 'topic', 'focus'])
        u.searchParams.delete(name)
      if (g && (guestSide || ['lodging', 'edit', 'transport', 'chair', 'pass', 'travel'].includes(page)))
        u.searchParams.set('guest', g.id)
      if (item && !guestSide) u.searchParams.set('item', item)
      if (ev && ['seats', 'event', 'chair', 'halls', 'hall'].includes(page))
        u.searchParams.set('event', ev.id)
      if (page === 'home' && topic !== 'Wedding') u.searchParams.set('topic', topic)
      if (page === 'pending' && active) u.searchParams.set('focus', active.uid)
      u.searchParams.set('screen', page)
      const duplicate = w.code && list.some((x) => x.id !== w.id && x.code === w.code)
      u.searchParams.set('wedding', all ? 'all' : duplicate ? w.id : weddingKey(w))
      if (showRooms && page === 'people') u.searchParams.set('view', 'rooms')
      else if (showRules && page === 'seats') u.searchParams.set('view', 'rules')
      else u.searchParams.delete('view')
      if (u.href !== location.href) history.replaceState(history.state, '', u)
    } catch {}
  }, [page, variant, scope, w, list, showRooms, showRules, all, guestSide, g, item, ev, topic, active])
  useLayoutEffect(() => {
    document.querySelector('main')?.focus({ preventScroll: true })
  }, [page])
  // Remount record editors on a different record or external version so stale field values
  // cannot silently overwrite another organizer's edits.
  const editor = ['lodging', 'edit', 'event', 'hall', 'transport', 'chair', 'settings'].includes(page)
  const mainKey = [
    page,
    scope,
    w.id,
    item,
    editor ? versions[w.id] : '',
    page === 'review' ? proposal?.id : '',
  ].join(':')
  // Pending decisions and chat threads show confirmations in the page, below the couple's name.
  const inline = page === 'pending' ? !!active : page === 'home' && !!roomsHere[topic]?.messages?.length
  const confirmation = inline ? msg : ''
  const data = {
    confirmation,
    dismissConfirmation: () => tell(''),
    showRooms,
    setShowRooms,
    showRules,
    setShowRules,
    list,
    scope,
    all,
    enter,
    drawer,
    showDrawer,
    folded,
    fold,
    rooms,
    roomId,
    focus,
    setFocus,
    topic,
    setTopic,
    menu,
    setMenu,
    active,
    tickets,
    roomsHere,
    updateRoom,
    clearRoom,
    handleTicket,
    doIt,
    w,
    page,
    from,
    go,
    notice,
    act,
    run,
    user,
    owners,
    members,
    versions,
    busy,
    offline,
    reset,
    g,
    ev,
    event,
    item,
    hall,
    cash,
    r,
    p: proposal,
    tr,
    chosen,
    setWho,
  }
  if (guestSide && g) {
    return <GuestPreview w={w} guestId={g.id} act={act} initialPage={page} onClose={() => go('home')} />
  }
  return (
    <ctx.Provider value={data}>
      <div
        data-paint={w.paint || 0}
        className={
          'app D host shelled page-' + page + (folded ? ' folded' : '') + (drawer ? ' drawerOpen' : '')
        }
      >
        {busy && <div className="studioBusy" role="progressbar" aria-label="Saving changes" />}
        {(offline || unsaved) && (
          <button className="studioSync" role="status" onClick={() => persist()}>
            {offline ? 'Offline · Changes paused' : 'Chat unsaved · Retry'}
          </button>
        )}
        <a className="skip" href="#main">
          Skip to content
        </a>
        <StudioHeader />
        <main key={mainKey} tabIndex={-1} id="main">
          {page === 'home' || page === 'pending' ? (
            <Conversation key={threadKey} />
          ) : page === 'weddings' ? (
            <DayBoard />
          ) : all && toolsList.includes(page) ? (
            <CrossTool />
          ) : page === 'archive' ? (
            <Archive />
          ) : page === 'sample' ? (
            <Rehearsals />
          ) : guestSide ? (
            <div className="quietWidth past">
              <h1>No guests yet</h1>
              <Btn to="edit" id="new">
                Add a guest
              </Btn>
            </div>
          ) : (
            <Organizer />
          )}
        </main>
        {msg && !confirmation && (
          <button role="status" aria-live="polite" className="toast" onClick={() => tell('')}>
            {msg}
            <X size={17} />
          </button>
        )}
      </div>
    </ctx.Provider>
  )
}
