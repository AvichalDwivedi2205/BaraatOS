'use client'

// Host proposal review: content only. The caller supplies the modal, its title
// ("Review plan"), focus trap, scrolling, close control and 24px side padding.
// Money is integer paise, every displayed time is Asia/Kolkata, and nothing in
// this file invents a check: verdicts come from the proposal, and the few facts
// derived here (capacity, budget arithmetic, seat diffs) are recomputed from
// the wedding record and labelled as such.

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowRight, Ban, Check, CircleCheck, Clock, LoaderCircle, Lock, Search,
  SlidersHorizontal, TriangleAlert, WifiOff, X,
} from 'lucide-react'
import type { Act, Assignment, Guest, Hall, Proposal, Wedding } from '@/lib/types'
import s from './Review.module.css'

type Props = {
  w: Wedding; p: Proposal; act: Act; busy: boolean; offline: boolean
  onClose: () => void; onProposal: (id: string) => void; onSeating: () => void
}
type Pending = null | 'approve' | 'reject' | 'plan'
type View = Proposal['status']
type Row = { id: string; name: string; guest?: Guest; was?: Assignment; now?: Assignment; tags: string[]; rank: number }
type Form = { indoor: boolean; limit: string; hallId: string; note: string }

/* ───────────────────────── formatting ───────────────────────── */

const IST = 'Asia/Kolkata'
const arr = <T,>(v: readonly T[] | null | undefined): T[] => (Array.isArray(v) ? [...v] : [])
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0)
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

const rupees0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const rupees2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** ₹29,78,000 — exact, Indian grouping, paise shown only when present. */
function money(paise: unknown) {
  const p = int(paise)
  const text = (p % 100 === 0 ? rupees0 : rupees2).format(Math.abs(p) / 100)
  return p < 0 ? '−' + text : text
}
const signed = (paise: unknown) => (int(paise) > 0 ? '+' + money(paise) : money(paise))
/** ₹30 lakh — for denominators and headlines only. */
function compact(paise: unknown) {
  const p = int(paise), r = Math.abs(p) / 100
  const trim = (n: number) => String(Number(n.toFixed(2)))
  const text = r >= 1e7 ? `₹${trim(r / 1e7)} crore` : r >= 1e5 ? `₹${trim(r / 1e5)} lakh` : money(Math.abs(p))
  return p < 0 ? '−' + text : text
}

function when(iso: unknown, opts: Intl.DateTimeFormatOptions) {
  const t = typeof iso === 'string' ? Date.parse(iso) : NaN
  if (!Number.isFinite(t)) return ''
  try { return new Intl.DateTimeFormat('en-IN', { timeZone: IST, ...opts }).format(t) } catch { return '' }
}
const clock = (iso: unknown) => when(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const day = (iso: unknown) => when(iso, { weekday: 'short', day: 'numeric', month: 'short' })
function duration(ms: number) {
  const m = Math.max(1, Math.round(Math.abs(ms) / 60000))
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60
  if (d) return h ? `${d} d ${h} h` : `${d} d`
  if (h) return mm ? `${h} h ${mm} min` : `${h} h`
  return `${mm} min`
}
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
const seatLabel = (a?: Assignment) => (a ? `Table ${int(a.table)} · Seat ${int(a.seat)}` : '')
const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function modeLabel(mode: unknown) {
  const m = str(mode).toLowerCase()
  if (!m) return ''
  if (m.includes('bedrock')) return 'Strands with Bedrock'
  if (m.includes('strands')) return 'AWS Strands'
  if (m.includes('demo') || m.includes('determin')) return 'the rules-based planner'
  return str(mode)
}

function errorText(e: unknown) {
  const m = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
  return m && m.length <= 240 ? m : ''
}

/* ──────────────────── stable approval key ──────────────────── */

// One key per proposal for the life of the tab, so a retry after a lost
// response returns the original receipt instead of reserving twice.
const keys = new Map<string, string>()
function approvalKey(proposalId: string) {
  const name = 'baraatos.approve.' + proposalId
  let key = keys.get(name)
  if (!key) { try { key = sessionStorage.getItem(name) ?? undefined } catch { /* storage blocked */ } }
  if (!key) {
    const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
    key = `approve:${proposalId}:${random}`
    try { sessionStorage.setItem(name, key) } catch { /* memory only */ }
  }
  keys.set(name, key)
  return key
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/* ───────────────────────── component ───────────────────────── */

export default function Review({ w, p, act, busy, offline, onClose, onProposal, onSeating }: Props) {
  const uid = useId()
  const pid = str(p?.id)
  const eventId = str(p?.eventId)

  const [pending, setPending] = useState<Pending>(null)
  const inFlight = useRef(false)
  const [outcome, setOutcome] = useState<{ pid: string; kind: 'approved' | 'rejected' } | null>(null)
  const [message, setMessage] = useState<{ pid: string; tone: 'error' | 'info'; text: string } | null>(null)
  const [picked, setPicked] = useState<{ pid: string; guestId: string | null } | null>(null)
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<Form>(() => ({
    indoor: p?.indoor ?? true,
    limit: int(p?.limit) > 0 ? String(Math.round(int(p?.limit) / 100)) : '',
    hallId: '',
    note: '',
  }))
  const [formError, setFormError] = useState('')
  const focusForm = useRef(false)
  const limitInput = useRef<HTMLInputElement>(null)
  const formSection = useRef<HTMLElement>(null)
  const mapSection = useRef<HTMLElement>(null)

  /* ── derived facts, all tolerant of missing records ── */
  const d = useMemo(() => {
    const halls = new Map(arr(w?.halls).filter(Boolean).map(h => [h.id, h] as const))
    const guests = new Map(arr(w?.guests).filter(Boolean).map(g => [g.id, g] as const))
    const event = arr(w?.events).find(e => e?.id === eventId)
    const from = event ? halls.get(event.hallId) : undefined
    const to = p?.hallId ? halls.get(p.hallId) : undefined
    const nameOf = (id?: string | null) => (id ? halls.get(id)?.name?.trim() || 'Unlisted hall' : 'No hall')
    const nameOfGuest = (id: string) => guests.get(id)?.name?.trim() || 'Unnamed guest'

    const attending = arr(w?.guests).filter(g => g?.rsvp === 'attending' && arr(g.eventIds).includes(eventId))
    const before = new Map(arr(w?.assignments).filter(a => a?.eventId === eventId).map(a => [a.guestId, a] as const))
    const after = new Map(arr(p?.assignments).filter(a => a && (a.eventId === eventId || !a.eventId)).map(a => [a.guestId, a] as const))

    const rows: Row[] = []
    const ids = new Set<string>([...before.keys(), ...after.keys(), ...attending.map(g => g.id)])
    const attendingIds = new Set(attending.map(g => g.id))
    // A plan without a hall proposes nothing, so nobody is affected by it.
    for (const id of p?.hallId ? ids : []) {
      const was = before.get(id), now = after.get(id), guest = guests.get(id)
      const moved = !was || !now || was.hallId !== now.hallId || was.table !== now.table || was.seat !== now.seat
      const unseated = !now && attendingIds.has(id) && !!event?.seated
      if (!moved && !unseated) continue
      if (!was && !now && !unseated) continue
      const tags: string[] = []
      let rank = 2
      if (unseated) { tags.push('Needs a seat'); rank = 0 }
      if (!now && was && !attendingIds.has(id)) tags.push('Seat released')
      if (was?.locked && moved) { tags.push('Lock conflict'); rank = 0 }
      if (now?.locked) tags.push('Locked')
      const pref = guest?.preference
      if (pref && now && pref.hallId === now.hallId && pref.table === now.table && pref.seat === now.seat) {
        tags.push('Requested seat'); rank = Math.min(rank, 1)
      }
      if (guest?.stepFree) { tags.push('Step-free'); rank = Math.min(rank, 1) }
      if (guest?.warm) { tags.push('Warmth'); rank = Math.min(rank, 1) }
      rows.push({ id, name: nameOfGuest(id), guest, was, now, tags, rank })
    }
    rows.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'en', { numeric: true }))

    const familySplits = (m: Map<string, Assignment>) => {
      const fam = new Map<string, Set<string>>()
      for (const [id, a] of m) {
        const f = guests.get(id)?.family
        if (!f) continue
        if (!fam.has(f)) fam.set(f, new Set())
        fam.get(f)!.add(a.hallId + ':' + a.table)
      }
      return [...fam.values()].filter(t => t.size > 1).length
    }

    // Tables to draw for the destination hall.
    const inHall = [...after.values()].filter(a => !p?.hallId || a.hallId === p.hallId)
    const maxTable = inHall.reduce((m, a) => Math.max(m, int(a.table)), 0)
    const maxSeat = inHall.reduce((m, a) => Math.max(m, int(a.seat)), 0)
    const tables = Math.min(60, Math.max(int(to?.tables), maxTable))
    const perTable = Math.min(16, Math.max(8, maxSeat))

    return {
      halls, guests, event, from, to, nameOf, attending, before, after, rows, inHall, tables, perTable,
      splitsBefore: familySplits(before), splitsAfter: familySplits(after),
      locked: [...after.values()].filter(a => a.locked).length,
    }
  }, [w, p, eventId])

  const budget = int(w?.budget), committed = int(w?.committed)
  const cost = p?.hallId ? int(p?.cost) : 0
  const cap = int(p?.limit)
  const leftNow = budget - committed
  const leftAfter = leftNow - cost
  const capLeft = cap - cost

  const nowMs = Date.parse(str(w?.now))
  const deadlineMs = Date.parse(str(p?.deadline))
  const msLeft = Number.isFinite(nowMs) && Number.isFinite(deadlineMs) ? deadlineMs - nowMs : NaN

  const local = outcome?.pid === pid ? outcome.kind : null
  const raw: View = p?.status ?? 'failed'
  const view: View =
    raw !== 'pending' ? raw
      : local === 'approved' ? 'committed'
        : local === 'rejected' ? 'rejected'
          : !p?.hallId ? 'blocked' : 'pending'
  const revisionMoved = view === 'pending' && int(w?.revision) > int(p?.revision) && int(p?.revision) > 0
  const receipt = arr(w?.reservations).find(r => r?.eventId === eventId && r.hallId === p?.hallId)
  const note = message?.pid === pid ? message : null

  const toName = d.to?.name?.trim() || (p?.hallId ? d.nameOf(p.hallId) : '')
  const fromName = d.from?.name?.trim() || ''
  const eventName = d.event?.name?.trim() || 'this event'

  /* ── seat selection (defaults to a guest with an honoured request) ── */
  const defaultPick = d.rows.find(r => r.now && r.tags.includes('Requested seat'))?.id ?? null
  const selectedId = picked?.pid === pid ? picked.guestId : defaultPick
  const selected = selectedId ? d.after.get(selectedId) : undefined

  useEffect(() => {
    if (!editing || !focusForm.current) return
    focusForm.current = false
    formSection.current?.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    limitInput.current?.focus({ preventScroll: true })
  }, [editing])

  /* ── actions ── */
  const locked = busy || offline || pending !== null
  async function run(kind: Exclude<Pending, null>, task: () => Promise<void>, failure: string) {
    if (inFlight.current || offline) return
    inFlight.current = true
    setPending(kind)
    setMessage(null)
    try {
      await task()
    } catch (e) {
      const detail = errorText(e)
      setMessage({ pid, tone: 'error', text: detail ? `${failure} ${detail}` : failure })
    } finally {
      inFlight.current = false
      setPending(null)
    }
  }

  const approve = () => run('approve', async () => {
    const res = await act({ type: 'approve', proposalId: pid, key: approvalKey(pid) })
    setOutcome({ pid, kind: 'approved' })
    onClose()
    if (res?.message) setMessage({ pid, tone: 'info', text: res.message })
  }, 'Approval was not confirmed. Trying again is safe: it reuses this approval’s key and cannot reserve or charge twice.')

  const reject = () => run('reject', async () => {
    const res = await act({ type: 'reject', proposalId: pid })
    setOutcome({ pid, kind: 'rejected' })
    onClose()
    if (res?.message) setMessage({ pid, tone: 'info', text: res.message })
  }, 'The plan was not rejected. Nothing changed.')

  const plan = (input: { indoor: boolean; limit: number; hallId?: string; reason?: string }) =>
    run('plan', async () => {
      const res = await act({ type: 'plan', eventId, ...input })
      if (res?.proposalId) { setEditing(false); onProposal(res.proposalId) }
      else setMessage({ pid, tone: 'info', text: res?.message || 'The planner did not return a new plan. Adjust the constraints and try again.' })
    }, 'The new check did not finish. Nothing was reserved.')

  const replan = () => (cap > 0 ? plan({ indoor: p?.indoor ?? true, limit: cap }) : openForm())

  function openForm(prefill?: Partial<Form>) {
    if (prefill) setForm(f => ({ ...f, ...prefill }))
    setFormError('')
    focusForm.current = true
    setEditing(true)
  }

  function submitForm(e: FormEvent) {
    e.preventDefault()
    const digits = form.limit.replace(/[₹,\s]/g, '')
    if (!/^\d{1,9}$/.test(digits) || Number(digits) <= 0) {
      setFormError('Enter the change limit in whole rupees, for example 50000.')
      limitInput.current?.focus()
      return
    }
    const note = form.note.trim()
    if (note.length > 100) { setFormError('Keep the note under 101 characters.'); return }
    setFormError('')
    plan({ indoor: form.indoor, limit: Number(digits) * 100, hallId: form.hallId || undefined, reason: note || undefined })
  }

  function pick(guestId: string | null, scroll = false) {
    setPicked({ pid, guestId })
    if (scroll) mapSection.current?.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  /* ── missing records: never crash, say what is missing ── */
  if (!p || !w) {
    return (
      <div className={s.root}>
        <p className={s.lede}>This plan is no longer available. It may have been replaced by a newer one.</p>
        <div className={s.cta}><div className={s.ctaRow}>
          <button type="button" className={s.primary} onClick={onClose}>Close</button>
        </div></div>
      </div>
    )
  }

  /* ── options: verdicts from the planner plus arithmetic from source facts ── */
  const need = d.attending.length
  const options = arr(p.options).filter(o => o && o.hallId).map(o => {
    const hall = d.halls.get(o.hallId)
    const facts: string[] = []
    if (!hall) facts.push('Hall record missing')
    else {
      if (!hall.available) facts.push('Not available')
      if (p.indoor && !hall.indoor) facts.push('Outdoors')
      if (need > 0 && int(hall.capacity) < need) facts.push(`${int(hall.capacity) ? need - int(hall.capacity) : need} places short`)
    }
    if (int(o.cost) > cap) facts.push(`${money(int(o.cost) - cap)} over change limit`)
    if (int(o.cost) > leftNow) facts.push(`${money(int(o.cost) - leftNow)} over wedding budget`)
    // Show a derived fact only when the planner's own reasons don't already say it.
    const said = arr(o.reasons).map(r => fold(String(r)))
    const fresh = facts.filter(f => !said.some(r => r.includes(fold(f))))
    const chosen = !!p.hallId && o.hallId === p.hallId
    const blocked = !chosen && (!p.hallId || facts.length > 0 || said.length > 0)
    return { o, hall, facts: fresh, chosen, blocked, current: o.hallId === d.event?.hallId }
  }).sort((a, b) => Number(b.chosen) - Number(a.chosen) || Number(a.blocked) - Number(b.blocked) || int(a.o.cost) - int(b.o.cost))
  const chosenOption = options.find(x => x.chosen)?.o
  const tradeoffs = [...arr(chosenOption?.tradeoffs)].filter(Boolean)
  const warnings = arr(p.warnings).filter(Boolean)
  const checks = arr(p.checks).filter(Boolean)
  const evidence = arr(p.evidence).filter(Boolean)
  const lockConflicts = d.rows.filter(r => r.tags.includes('Lock conflict'))
  const unseated = d.rows.filter(r => r.tags.includes('Needs a seat'))
  const moved = d.rows.filter(r => r.now)
  const suggested = int(p.suggestedLimit) > cap ? int(p.suggestedLimit) : 0

  const headline =
    view === 'committed' ? `${eventName} is moving to ${toName}`
      : view === 'rejected' ? `${eventName} stays as published`
        : view === 'blocked' || !p.hallId ? `No hall passes every check`
          : fromName && fromName !== toName ? `Move ${eventName} to ${toName}`
            : `Reseat ${eventName} in ${toName}`

  const deadline = clock(p.deadline)
  const deadlineText = deadline
    ? `Decide by ${deadline} IST${day(p.deadline) ? ', ' + day(p.deadline) : ''}`
    : 'No decision deadline set'
  const deadlineLeft = Number.isFinite(msLeft)
    ? msLeft > 0 ? `${duration(msLeft)} left` : `passed ${duration(msLeft)} ago`
    : ''
  const urgent = Number.isFinite(msLeft) && msLeft <= 30 * 60000

  const why =
    offline ? 'You’re offline. Reading works; approving, rejecting and replanning wait until you reconnect.'
      : busy && !pending ? 'Another update is finishing. Actions return in a moment.'
        : ''

  const shown = showAll ? d.rows : d.rows.slice(0, 6)
  const timeRange = d.event ? [clock(d.event.start), clock(d.event.end)].filter(Boolean).join('–') : ''

  return (
    <div className={s.root} aria-busy={pending !== null || busy || undefined}>
      {/* ── masthead ── */}
      <header className={s.mast}>
        <p className={s.eyebrow}>
          <span>{eventName}</span>
          <span aria-hidden="true" className={s.dot}>·</span>
          <span className={urgent && view === 'pending' ? s.urgent : undefined}>
            <Clock aria-hidden="true" size={13} className={s.inlineIcon} />
            {deadlineText}{deadlineLeft && <> · {deadlineLeft}</>}
          </span>
        </p>
        <h3 className={s.headline}>{headline}</h3>
        {str(p.reason) && <p className={s.lede}>{str(p.reason)}</p>}
        <p className={s.meta}>
          {[
            clock(p.at) && `Drafted ${clock(p.at)} IST`,
            int(p.revision) > 0 && `from revision ${int(p.revision)}`,
            modeLabel(p.mode),
          ].filter(Boolean).join(' · ')}
        </p>
      </header>

      {/* ── state notices ── */}
      <div className={s.notices} aria-live="polite">
        {offline && <Notice tone="quiet" icon={<WifiOff size={16} />}>You’re offline. This review stays open and your edits are kept. Approval is paused until you reconnect.</Notice>}
        {view === 'committed' && (
          <Notice tone="done" icon={<CircleCheck size={16} />}>
            Approved. {toName} is reserved{receipt?.reference ? <> under <strong>{receipt.reference}</strong></> : null}.
            Guests see the new seats on their next sync. The full decision record is in History.
          </Notice>
        )}
        {view === 'rejected' && <Notice tone="quiet" icon={<Ban size={16} />}>Rejected. Nothing was reserved, charged or shown to guests.</Notice>}
        {view === 'stale' && (
          <Notice tone="warn" icon={<TriangleAlert size={16} />}>
            Out of date. The wedding changed after this plan was drafted, so it can no longer be approved. Plan again to check the current guest list, seats and prices.
          </Notice>
        )}
        {view === 'failed' && (
          <Notice tone="warn" icon={<TriangleAlert size={16} />}>
            The planner could not finish this check. Nothing was reserved or charged. Plan again, or change the constraints.
          </Notice>
        )}
        {view === 'blocked' && (
          <Notice tone="warn" icon={<Ban size={16} />}>
            Nothing can be approved at a {money(cap)} change limit. Each hall below shows why it failed.
            {suggested > 0 && <> A separate check found a plan within <strong>{money(suggested)}</strong>. Raise the limit yourself to review it.</>}
          </Notice>
        )}
        {revisionMoved && (
          <Notice tone="quiet" icon={<Clock size={16} />}>
            The wedding has changed since this draft (revision {int(p.revision)} → {int(w.revision)}). Approval rechecks every constraint and will ask you to plan again if anything no longer holds.
          </Notice>
        )}
        {lockConflicts.length > 0 && view !== 'committed' && (
          <Notice tone="warn" icon={<Lock size={16} />}>
            {plural(lockConflicts.length, 'locked seat')} would move: {lockConflicts.slice(0, 3).map(r => r.name).join(', ')}{lockConflicts.length > 3 ? ' and others' : ''}. Release or replace the lock in seating first.
            {' '}<button type="button" className={s.link} onClick={onSeating}>Open seating</button>
          </Notice>
        )}
      </div>

      {/* ── what happens ── */}
      <Section title={view === 'committed' ? 'What was approved' : view === 'pending' ? 'What happens if you approve' : 'What this plan would do'}>
        {p.hallId ? (
          <ol className={s.steps}>
            <li>
              Reserve <strong>{toName}</strong> for the {eventName}
              {timeRange && <> · {timeRange} IST</>}{day(d.event?.start) && <>, {day(d.event?.start)}</>}.
              <span className={s.disclose}>Simulated reservation. No payment or vendor request will be sent.</span>
            </li>
            {fromName && d.from?.id !== p.hallId && <li>Release <strong>{fromName}</strong> for this event.</li>}
            <li>
              Seat {plural(d.after.size, 'guest')}{moved.length > 0 && moved.length !== d.after.size && <>; {plural(moved.length, 'guest')} get a new chair</>}.
            </li>
            <li>
              {cost >= 0 ? <>Add <strong>{money(cost)}</strong> to committed spending.</> : <>Lower committed spending by <strong>{money(-cost)}</strong>.</>}
            </li>
            <li>Only the {eventName} changes. Other events, rides and stays keep what guests already have.</li>
          </ol>
        ) : (
          <p className={s.body}>Nothing changes. Guests keep the published plan until you approve one that passes every check.</p>
        )}
      </Section>

      {/* ── before / after ── */}
      {p.hallId && (
        <Section title="Before and after">
          <div className={s.compare} role="table" aria-label={`${eventName}: now and proposed`}>
            <div role="row" className={s.compareHead}>
              <span role="columnheader" className={s.visuallyHidden}>Detail</span>
              <span role="columnheader" className={s.compareNowHead}>Now</span>
              <span role="columnheader" className={s.compareNewHead}>Proposed</span>
            </div>
            <CompareRow label="Hall" a={fromName || '—'} b={toName} />
            <CompareRow label="Setting" a={d.from ? (d.from.indoor ? 'Indoor' : 'Outdoor') : '—'} b={d.to ? (d.to.indoor ? 'Indoor' : 'Outdoor') : '—'} />
            <CompareRow label="Places" a={d.from ? String(int(d.from.capacity)) : '—'} b={d.to ? String(int(d.to.capacity)) : '—'} />
            <CompareRow label="Step-free places" a={d.from ? String(int(d.from.accessible)) : '—'} b={d.to ? String(int(d.to.accessible)) : '—'} />
            <CompareRow label="Entrance" a={str(d.from?.entrance) || '—'} b={str(d.to?.entrance) || '—'} />
            <CompareRow label="Time" a={timeRange ? timeRange + ' IST' : '—'} b={timeRange ? timeRange + ' IST' : '—'} />
            <CompareRow label="Seated" a={String(d.before.size)} b={String(d.after.size)} />
          </div>
        </Section>
      )}

      {/* ── money: two separate limits ── */}
      <Section title="Money" note="Two separate limits. The change counts once in each.">
        <div className={s.ledgers}>
          <Ledger
            label="Wedding budget"
            figure={money(p.hallId ? leftAfter : leftNow)}
            caption={`left of ${compact(budget)}${p.hallId ? ' after this change' : ''}`}
            over={p.hallId ? leftAfter < 0 : leftNow < 0}
            used={budget > 0 ? (committed + cost) / budget : 0}
            rows={[
              ['Committed now', money(committed)],
              ['This change', p.hallId ? signed(cost) : '—'],
              ['Committed after', p.hallId ? money(committed + cost) : '—'],
            ]}
          />
          <Ledger
            label="Change limit"
            figure={money(p.hallId ? Math.abs(capLeft) : cap)}
            caption={p.hallId ? (capLeft >= 0 ? `below the ${money(cap)} cap on ${toName}` : `over the ${money(cap)} cap`) : `cap for this decision`}
            over={p.hallId ? capLeft < 0 : false}
            used={cap > 0 ? cost / cap : 0}
            rows={[
              ['Cap for this decision', money(cap)],
              ['Net change', p.hallId ? signed(cost) : '—'],
              ['Unused', p.hallId ? money(capLeft) : '—'],
            ]}
          />
        </div>
      </Section>

      {/* ── seat map ── */}
      {p.hallId && (
        <Section title={`New seating in ${toName}`} sectionRef={mapSection}>
          {d.tables > 0 ? (
            <SeatFinder
              uid={uid}
              hall={d.to}
              hallName={toName}
              tables={d.tables}
              perTable={d.perTable}
              seats={d.inHall}
              guests={d.guests}
              before={d.before}
              nameOf={d.nameOf}
              rows={d.rows}
              query={query}
              setQuery={setQuery}
              selectedId={selectedId}
              selected={selected}
              onPick={pick}
            />
          ) : (
            <p className={s.body}>No table layout is recorded for {toName}, so a seat map can’t be drawn. Seats are still listed below.</p>
          )}
          <button type="button" className={s.ghost} onClick={onSeating}>
            Adjust seats and locks <ArrowRight aria-hidden="true" size={16} />
          </button>
        </Section>
      )}

      {/* ── impacted guests ── */}
      <Section
        title="Guests affected"
        note={d.rows.length ? `${plural(d.rows.length, 'guest')} · ${plural(d.attending.length, 'confirmed attendee')}` : undefined}
      >
        {d.rows.length === 0 ? (
          <p className={s.body}>{p.hallId ? 'No guest changes seat.' : 'No guest is affected until a plan passes.'}</p>
        ) : (
          <>
            <ul className={s.tally}>
              {[
                ['Step-free', d.rows.filter(r => r.guest?.stepFree).length],
                ['Asked for warmth', d.rows.filter(r => r.guest?.warm).length],
                ['Requested seat kept', d.rows.filter(r => r.tags.includes('Requested seat')).length],
                ['Locked', d.locked],
                ['Need a seat', unseated.length],
              ].filter(([, n]) => Number(n) > 0).map(([label, n]) => (
                <li key={label as string}><strong>{n}</strong> {label}</li>
              ))}
            </ul>
            <ul className={s.guests}>
              {shown.map(r => (
                <li key={r.id} className={s.guest}>
                  <div className={s.guestMain}>
                    {r.now ? (
                      <button type="button" className={s.guestName} onClick={() => pick(r.id, true)} aria-label={`${r.name}: show on seat map`}>
                        {r.name}
                      </button>
                    ) : <span className={s.guestNameStatic}>{r.name}</span>}
                    <span className={s.move}>
                      <span className={s.moveFrom}>{r.was ? `${d.nameOf(r.was.hallId)} ${int(r.was.table)}·${int(r.was.seat)}` : 'Not seated'}</span>
                      <ArrowRight aria-hidden="true" size={13} className={s.moveArrow} /><span className={s.visuallyHidden}> to </span>
                      <span className={r.now ? s.moveTo : s.moveNone}>{r.now ? `${d.nameOf(r.now.hallId)} ${int(r.now.table)}·${int(r.now.seat)}` : 'No seat'}</span>
                    </span>
                  </div>
                  {r.tags.length > 0 && (
                    <ul className={s.tags} aria-label="Notes">
                      {r.tags.map(t => <li key={t} className={t === 'Needs a seat' || t === 'Lock conflict' ? s.tagAlert : s.tag}>{t}</li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
            {d.rows.length > 6 && (
              <button type="button" className={s.ghost} aria-expanded={showAll} onClick={() => setShowAll(v => !v)}>
                {showAll ? 'Show fewer' : `Show all ${d.rows.length}`}
              </button>
            )}
          </>
        )}
      </Section>

      {/* ── options ── */}
      {options.length > 0 && (
        <Section title="Halls considered" note={need ? `${plural(need, 'confirmed guest')} to seat${p.indoor ? ', indoors' : ''}` : undefined}>
          <ul className={s.options}>
            {options.map(({ o, hall, facts, chosen, blocked, current }) => (
              <li key={o.hallId} className={chosen ? s.optionChosen : blocked ? s.optionBlocked : s.option}>
                <div className={s.optionHead}>
                  <span className={s.optionName}>{hall?.name?.trim() || 'Unlisted hall'}</span>
                  <span className={s.optionCost}>{signed(o.cost)}</span>
                </div>
                <p className={s.optionVerdict}>
                  {chosen ? <><Check aria-hidden="true" size={14} /> Proposed</>
                    : blocked ? <><X aria-hidden="true" size={14} /> Blocked</>
                      : <><Check aria-hidden="true" size={14} /> Also eligible</>}
                  {current && <span className={s.optionCurrent}> · current venue</span>}
                  {hall && <span className={s.optionFacts}> · {int(hall.capacity)} places · {hall.indoor ? 'indoor' : 'outdoor'}</span>}
                </p>
                {facts.length > 0 && (
                  <ul className={s.factList} aria-label="From source facts">
                    {facts.map(f => <li key={f}>{f}</li>)}
                  </ul>
                )}
                {arr(o.reasons).length > 0 && (
                  <ul className={s.reasons}>{arr(o.reasons).map((r, i) => <li key={i}>{r}</li>)}</ul>
                )}
                {!chosen && arr(o.tradeoffs).length > 0 && (
                  <ul className={s.reasons}>{arr(o.tradeoffs).map((t, i) => <li key={i}>Trade-off: {t}</li>)}</ul>
                )}
                {!chosen && !blocked && (view === 'pending' || view === 'blocked') && (
                  <button type="button" className={s.ghost} disabled={locked}
                    onClick={() => plan({ indoor: p.indoor, limit: cap, hallId: o.hallId })}>
                    Check {hall?.name?.trim() || 'this hall'} instead <ArrowRight aria-hidden="true" size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* ── checks ── */}
      <Section title="Verified constraints" note={evidence.length ? `${plural(evidence.length, 'evidence record')} saved in History` : undefined}>
        {checks.length ? (
          <ul className={s.checks}>
            {checks.map((c, i) => <li key={i}><Check aria-hidden="true" size={15} className={s.checkIcon} /><span>{c}</span></li>)}
          </ul>
        ) : (
          <p className={s.body}>The planner returned no verified checks with this plan.</p>
        )}
        {warnings.length > 0 && (
          <>
            <h4 className={s.minor}>Needs your judgement</h4>
            <ul className={s.checks}>
              {warnings.map((c, i) => <li key={i}><TriangleAlert aria-hidden="true" size={15} className={s.warnIcon} /><span>{c}</span></li>)}
            </ul>
          </>
        )}
      </Section>

      {/* ── trade-offs ── */}
      {(tradeoffs.length > 0 || d.splitsAfter > 0 || d.splitsBefore > 0) && (
        <Section title="Trade-offs">
          <ul className={s.reasons}>
            {tradeoffs.map((t, i) => <li key={i}>{t}</li>)}
            {(d.splitsAfter > 0 || d.splitsBefore > 0) && (
              <li>
                Families seated across more than one table: {d.splitsBefore} now, {d.splitsAfter} proposed.
                <span className={s.sub}>Counted from the seat lists above.</span>
              </li>
            )}
          </ul>
        </Section>
      )}

      {/* ── change constraints ── */}
      {editing && (
        <section ref={formSection} className={s.editor} aria-labelledby={uid + 'edit'} id={uid + 'editor'}>
          <h3 id={uid + 'edit'} className={s.sectionTitle}>Change constraints</h3>
          <p className={s.body}>A new plan is drafted and checked. Nothing is reserved until you approve it.</p>
          <form onSubmit={submitForm} noValidate className={s.form}>
            <div className={s.field}>
              <span className={s.label}>Event</span>
              <span className={s.static}>{eventName}{timeRange && ` · ${timeRange} IST`}</span>
            </div>
            <label className={s.check}>
              <input type="checkbox" checked={form.indoor} onChange={e => setForm(f => ({ ...f, indoor: e.target.checked }))} />
              <span>Indoors only</span>
            </label>
            <div className={s.field}>
              <label className={s.label} htmlFor={uid + 'limit'}>Change limit (₹)</label>
              <input
                id={uid + 'limit'} ref={limitInput} className={s.input} inputMode="numeric" autoComplete="off"
                value={form.limit} onChange={e => setForm(f => ({ ...f, limit: e.target.value }))}
                aria-invalid={!!formError || undefined} aria-describedby={uid + 'limitHint'}
              />
              <span id={uid + 'limitHint'} className={s.hint}>
                Wedding budget left: {money(leftNow)}. The cap only limits this decision.
              </span>
              {suggested > 0 && (
                <button type="button" className={s.chip} onClick={() => setForm(f => ({ ...f, limit: String(Math.round(suggested / 100)) }))}>
                  Use checked limit {money(suggested)}
                </button>
              )}
            </div>
            <div className={s.field}>
              <label className={s.label} htmlFor={uid + 'hall'}>Hall</label>
              <select id={uid + 'hall'} className={s.input} value={form.hallId} onChange={e => setForm(f => ({ ...f, hallId: e.target.value }))}>
                <option value="">Best hall that passes</option>
                {[...d.halls.values()].map((h: Hall) => (
                  <option key={h.id} value={h.id}>{h.name} · {int(h.capacity)} places · {h.indoor ? 'indoor' : 'outdoor'}</option>
                ))}
              </select>
            </div>
            <div className={s.field}>
              <label className={s.label} htmlFor={uid + 'note'}>Note for History <span className={s.optional}>optional</span></label>
              <input id={uid + 'note'} className={s.input} maxLength={100} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
            </div>
            {formError && <p className={s.formError} role="alert">{formError}</p>}
            <div className={s.formActions}>
              <button type="submit" className={s.primary} disabled={locked}>
                {pending === 'plan' ? <><Spinner /> Checking…</> : 'Check new plan'}
              </button>
              <button type="button" className={s.secondary} onClick={() => setEditing(false)} disabled={pending === 'plan'}>Cancel</button>
            </div>
          </form>
        </section>
      )}

      {/* ── sticky decision bar ── */}
      <div className={s.cta}>
        <p className={s.ctaStatus} role="status" aria-live="polite">
          {note ? <span className={note.tone === 'error' ? s.ctaError : undefined}>{note.text}</span>
            : pending === 'approve' ? 'Approving and reserving…'
              : pending === 'reject' ? 'Rejecting…'
                : pending === 'plan' ? 'Checking a new plan…'
                  : why}
        </p>
        <div className={s.ctaRow}>
          {view === 'pending' && (
            <>
              <button type="button" className={s.primary} onClick={approve} disabled={locked}>
                {pending === 'approve' ? <><Spinner /> Approving…</> : <>Approve · {toName} · {signed(cost)}</>}
              </button>
              <div className={s.ctaSecondary}>
                <button type="button" className={s.secondary} aria-expanded={editing} aria-controls={uid + 'editor'}
                  onClick={() => (editing ? setEditing(false) : openForm())} disabled={pending !== null}>
                  <SlidersHorizontal aria-hidden="true" size={16} /> Change constraints
                </button>
                <button type="button" className={s.quiet} onClick={reject} disabled={locked}>
                  {pending === 'reject' ? <><Spinner /> Rejecting…</> : 'Reject'}
                </button>
              </div>
            </>
          )}
          {view === 'blocked' && (
            <>
              <button type="button" className={s.primary} aria-expanded={editing} aria-controls={uid + 'editor'}
                onClick={() => (editing ? setEditing(false) : openForm())} disabled={pending !== null}>
                <SlidersHorizontal aria-hidden="true" size={16} /> Change constraints
              </button>
              <div className={s.ctaSecondary}>
                <button type="button" className={s.quiet} onClick={reject} disabled={locked}>
                  {pending === 'reject' ? <><Spinner /> Rejecting…</> : 'Dismiss plan'}
                </button>
              </div>
            </>
          )}
          {(view === 'stale' || view === 'failed' || view === 'rejected') && (
            <>
              <button type="button" className={s.primary} onClick={replan} disabled={locked}>
                {pending === 'plan' ? <><Spinner /> Checking…</> : cap > 0 ? `Plan again at ${money(cap)}` : 'Set constraints'}
              </button>
              <div className={s.ctaSecondary}>
                <button type="button" className={s.secondary} aria-expanded={editing} aria-controls={uid + 'editor'}
                  onClick={() => (editing ? setEditing(false) : openForm())} disabled={pending !== null}>
                  <SlidersHorizontal aria-hidden="true" size={16} /> Change constraints
                </button>
                <button type="button" className={s.quiet} onClick={onClose}>Close</button>
              </div>
            </>
          )}
          {view === 'committed' && (
            <>
              <button type="button" className={s.primary} onClick={onClose}>Done</button>
              <div className={s.ctaSecondary}>
                <button type="button" className={s.secondary} onClick={onSeating}>View seating</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/* ───────────────────────── pieces ───────────────────────── */

function Section({ title, note, children, sectionRef }: { title: string; note?: string; children: ReactNode; sectionRef?: React.Ref<HTMLElement> }) {
  const id = useId()
  return (
    <section ref={sectionRef} className={s.section} aria-labelledby={id}>
      <div className={s.sectionHead}>
        <h3 id={id} className={s.sectionTitle}>{title}</h3>
        {note && <p className={s.sectionNote}>{note}</p>}
      </div>
      {children}
    </section>
  )
}

function Notice({ tone, icon, children }: { tone: 'warn' | 'done' | 'quiet'; icon: ReactNode; children: ReactNode }) {
  return (
    <div className={tone === 'warn' ? s.noticeWarn : tone === 'done' ? s.noticeDone : s.notice}>
      <span aria-hidden="true" className={s.noticeIcon}>{icon}</span>
      <p>{children}</p>
    </div>
  )
}

function CompareRow({ label, a, b }: { label: string; a: string; b: string }) {
  const changed = a !== b
  return (
    <div role="row" className={s.compareRow}>
      <span role="rowheader" className={s.compareLabel}>{label}</span>
      <span role="cell" className={changed ? s.compareOld : s.compareSame}>{a}</span>
      <span role="cell" className={changed ? s.compareNew : s.compareSame}>
        {b}{changed && <span className={s.visuallyHidden}> (changed)</span>}
      </span>
    </div>
  )
}

function Ledger({ label, figure, caption, over, used, rows }: {
  label: string; figure: string; caption: string; over: boolean; used: number; rows: [string, string][]
}) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(used) ? used : 0))
  return (
    <div className={s.ledger}>
      <p className={s.ledgerLabel}>{label}</p>
      <p className={over ? s.ledgerFigureOver : s.ledgerFigure}>{figure}</p>
      <p className={s.ledgerCaption}>{over ? 'Over: ' : ''}{caption}</p>
      <div className={s.meter} aria-hidden="true"><span style={{ width: `${pct * 100}%` }} className={over ? s.meterOver : undefined} /></div>
      <dl className={s.ledgerRows}>
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
    </div>
  )
}

function Spinner() {
  return <LoaderCircle aria-hidden="true" size={16} className={s.spin} />
}

/* ───────────────────────── seat finder ───────────────────────── */

function SeatFinder(props: {
  uid: string; hall?: Hall; hallName: string; tables: number; perTable: number
  seats: Assignment[]; guests: Map<string, Guest>; before: Map<string, Assignment>
  nameOf: (id?: string | null) => string; rows: Row[]
  query: string; setQuery: (q: string) => void
  selectedId: string | null; selected?: Assignment; onPick: (id: string | null) => void
}) {
  const { uid, hall, hallName, tables, perTable, seats, guests, before, nameOf, rows, query, setQuery, selectedId, selected, onPick } = props
  const name = (id: string) => guests.get(id)?.name?.trim() || 'Unnamed guest'

  const q = fold(query.trim())
  const results = q
    ? seats.filter(a => fold(name(a.guestId)).includes(q)).sort((a, b) => name(a.guestId).localeCompare(name(b.guestId), 'en', { numeric: true })).slice(0, 6)
    : []
  const suggestions = rows.filter(r => r.now && r.id !== selectedId && (r.tags.includes('Requested seat') || r.tags.includes('Step-free'))).slice(0, 3)
  const guest = selectedId ? guests.get(selectedId) : undefined
  const was = selectedId ? before.get(selectedId) : undefined
  const byTable = useMemo(() => {
    const m = new Map<number, Assignment[]>()
    for (const a of seats) {
      const t = int(a.table)
      if (!m.has(t)) m.set(t, [])
      m.get(t)!.push(a)
    }
    for (const list of m.values()) list.sort((a, b) => int(a.seat) - int(b.seat))
    return [...m.entries()].sort((a, b) => a[0] - b[0])
  }, [seats])

  return (
    <div className={s.finder}>
      <div className={s.finderTop}>
      <div className={s.searchWrap}>
        <label htmlFor={uid + 'find'} className={s.label}>Find a guest’s new seat</label>
        <div className={s.search}>
          <Search aria-hidden="true" size={16} className={s.searchIcon} />
          <input
            id={uid + 'find'} type="search" className={s.searchInput} placeholder="Type a name, e.g. Riya"
            autoComplete="off" spellCheck={false} value={query} onChange={e => setQuery(e.target.value)}
            aria-describedby={uid + 'findResult'}
          />
        </div>
        {q ? (
          results.length ? (
            <ul className={s.results} aria-label="Matching guests">
              {results.map(a => (
                <li key={a.guestId}>
                  <button type="button" className={s.result} aria-pressed={a.guestId === selectedId} onClick={() => onPick(a.guestId)}>
                    <span className={s.resultName}>{name(a.guestId)}</span>
                    <span className={s.resultSeat}>{int(a.table)} · {int(a.seat)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className={s.hint}>No seated guest matches “{query.trim()}”.</p>
        ) : suggestions.length > 0 && (
          <p className={s.suggest}>
            <span className={s.hint}>Try</span>
            {suggestions.map(r => (
              <button key={r.id} type="button" className={s.chip} onClick={() => onPick(r.id)}>{r.name}</button>
            ))}
          </p>
        )}
      </div>

      <div id={uid + 'findResult'} className={s.pickCard} aria-live="polite">
        {selected && selectedId ? (
          <>
            <p className={s.pickName}>{name(selectedId)}</p>
            <p className={s.pickSeat}>{seatLabel(selected)}</p>
            <p className={s.pickWas}>
              {was ? <>Was {nameOf(was.hallId)} · {seatLabel(was)}</> : 'Not seated before'}
              {guest?.stepFree && ' · step-free guest'}
              {selected.locked && ' · seat locked'}
            </p>
            <button type="button" className={s.clear} onClick={() => onPick(null)} aria-label="Clear highlighted guest">
              <X aria-hidden="true" size={16} />
            </button>
          </>
        ) : (
          <p className={s.hint}>Search or pick a name to highlight their chair.</p>
        )}
      </div>
      </div>

      <SeatMap hall={hall} hallName={hallName} tables={tables} perTable={perTable} seats={seats}
        selected={selected} selectedName={selectedId ? name(selectedId) : ''} onPick={onPick} />

      <ul className={s.legend} aria-hidden="true">
        <li><svg width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="6.5" className={s.chairTaken} /></svg>Seated</li>
        <li><svg width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="6.5" className={s.chairFree} /></svg>Open</li>
        <li><svg width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="6.5" className={s.chairLocked} /></svg>Locked</li>
        <li><svg width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="6.5" className={s.chairSelected} /></svg>Highlighted</li>
        <li className={s.legendNote}>Seats run clockwise from 1 at the top of each table</li>
      </ul>

      <details className={s.tableList}>
        <summary>Table-by-table list</summary>
        <dl>
          {byTable.map(([t, list]) => (
            <div key={t}>
              <dt>Table {t}</dt>
              <dd>
                <ol className={s.seatList}>
                  {list.map(a => (
                    <li key={a.guestId} className={a.guestId === selectedId ? s.seatItemSel : undefined}>
                      <span className={s.seatNo}>{int(a.seat)}</span> {name(a.guestId)}
                    </li>
                  ))}
                </ol>
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  )
}

function SeatMap({ hall, hallName, tables, perTable, seats, selected, selectedName, onPick }: {
  hall?: Hall; hallName: string; tables: number; perTable: number; seats: Assignment[]
  selected?: Assignment; selectedName: string; onPick: (id: string | null) => void
}) {
  const titleId = useId()
  const occupied = useMemo(() => {
    const m = new Map<string, Assignment>()
    for (const a of seats) m.set(`${int(a.table)}:${int(a.seat)}`, a)
    return m
  }, [seats])

  const cols = tables <= 3 ? tables : Math.min(6, Math.ceil(Math.sqrt(tables)))
  const rows = Math.ceil(tables / cols)
  const cell = 116, pad = 22, stageH = 28, top = pad + stageH + 20
  const W = cols * cell + pad * 2
  const H = top + rows * cell + 46
  const tableR = 21, ring = perTable > 10 ? 37 : 35, chairR = perTable > 12 ? 6.6 : 7.6
  const selTable = selected ? int(selected.table) : -1
  const selSeat = selected ? int(selected.seat) : -1
  const entrance = str(hall?.entrance) || 'Entrance'

  const at = (t: number) => {
    const i = t - 1
    return { cx: pad + (i % cols) * cell + cell / 2, cy: top + Math.floor(i / cols) * cell + cell / 2 }
  }
  const chairAt = (cx: number, cy: number, n: number, r: number) => {
    const a = ((-90 + ((n - 1) * 360) / perTable) * Math.PI) / 180
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
  }

  const label = `${hallName} floor plan: ${tables} tables of ${perTable}, ${seats.length} guests seated.` +
    (selected ? ` ${selectedName} highlighted at ${seatLabel(selected).toLowerCase()}.` : '')

  return (
    <div className={s.mapFrame}>
      <svg viewBox={`0 0 ${W} ${H}`} className={s.map} role="img" aria-labelledby={titleId}>
        <title id={titleId}>{label}</title>
        <rect x={4} y={4} width={W - 8} height={H - 8} rx={8} className={s.floor} />
        {/* door gap and label */}
        <rect x={W / 2 - 34} y={H - 6} width={68} height={4} className={s.door} />
        <path d={`M ${W / 2 - 5} ${H - 28} l 5 -6 l 5 6`} className={s.doorArrow} />
        <text x={W / 2} y={H - 14} className={s.mapCaption} textAnchor="middle">{entrance}</text>
        {/* stage */}
        <rect x={W / 2 - Math.min(110, W / 3)} y={pad} width={Math.min(220, (W * 2) / 3)} height={stageH} rx={5} className={s.stage} />
        <text x={W / 2} y={pad + stageH / 2 + 4} className={s.mapCaption} textAnchor="middle">Stage</text>

        {Array.from({ length: tables }, (_, i) => i + 1).map(t => {
          const { cx, cy } = at(t)
          const isSel = t === selTable
          return (
            <g key={t}>
              <circle cx={cx} cy={cy} r={tableR} className={isSel ? s.tableSel : s.table} />
              <text x={cx} y={cy + 4.5} textAnchor="middle" className={isSel ? s.tableNumSel : s.tableNum}>{t}</text>
              {Array.from({ length: perTable }, (_, j) => j + 1).map(n => {
                const { x, y } = chairAt(cx, cy, n, ring)
                const a = occupied.get(`${t}:${n}`)
                const sel = isSel && n === selSeat
                const cls = sel ? s.chairSelected : a ? (a.locked ? s.chairLocked : s.chairTaken) : s.chairFree
                return (
                  <g key={n}>
                    {sel && <circle cx={x} cy={y} r={chairR + 5} className={s.pulse} />}
                    <circle cx={x} cy={y} r={chairR} className={cls}
                      onClick={a ? () => onPick(a.guestId) : undefined}
                      style={a ? { cursor: 'pointer' } : undefined} />
                    {isSel && (() => {
                      const o = chairAt(cx, cy, n, ring + chairR + 6.5)
                      return <text x={o.x} y={o.y + 3} textAnchor="middle" className={sel ? s.seatNumSel : s.seatNum}>{n}</text>
                    })()}
                  </g>
                )
              })}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

