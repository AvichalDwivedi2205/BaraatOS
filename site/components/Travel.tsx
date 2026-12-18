'use client'

// Organizer travel bookings: content only. The caller supplies the dialog, its
// heading ("Travel bookings"), close control and 24px side padding. Money is
// integer paise and every displayed time is Asia/Kolkata. Reservations are
// simulated by the backend; this file never claims a ticket or payment exists.

import { useId, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, BedDouble, CarFront, Check, LoaderCircle, TrainFront, TriangleAlert, WifiOff, X } from 'lucide-react'
import type { Act, Action, Guest, TravelKind, TravelOption, TravelPlan, Wedding } from '@/lib/types'
import { money, time } from '@/lib/format'
import s from './Travel.module.css'

type Props = { w: Wedding; initial: string; initialKind?: TravelKind; act: Act; busy: boolean; offline: boolean; close: () => void }
type Response = 'normal' | 'first' | 'all'
type Pending = null | 'plan' | 'report' | 'approve' | 'reject'
type Run = (kind: NonNullable<Pending>, action: Action, failure: string, after?: () => void) => Promise<'ok' | 'error' | 'skip'>

const KINDS: { kind: TravelKind; label: string; Icon: typeof CarFront }[] = [
  { kind: 'cab', label: 'Cab', Icon: CarFront },
  { kind: 'train', label: 'Train', Icon: TrainFront },
  { kind: 'hotel', label: 'Hotel', Icon: BedDouble },
]
const DEFAULT_CAP: Record<TravelKind, number> = { cab: 500, train: 2000, hotel: 3000 }
const NOUN: Record<TravelKind, string> = { cab: 'cab', train: 'train', hotel: 'hotel' }
const STATUS: Record<TravelPlan['status'], string> = {
  pending: 'Awaiting approval', blocked: 'No suitable option', failed: 'Not booked',
  committed: 'Confirmed', rejected: 'Rejected', stale: 'Out of date',
}

const first = (name: string) => name.trim().split(/\s+/)[0] || name
const message = (e: unknown) => (e instanceof Error && e.message.length <= 240 ? e.message : '')
function uuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
}
function minutes(ms: number) {
  const m = Math.round(Math.abs(ms) / 60000), h = Math.floor(m / 60), r = m % 60
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`
}
/** Whole or decimal rupees → integer paise, or null when invalid. */
function toPaise(text: string) {
  const t = text.replace(/[₹,\s]/g, '')
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null
  const p = Math.round(Number(t) * 100)
  return p > 0 ? p : null
}
const plansFor = (w: Wedding, guestId: string) => (w.travelPlans ?? []).filter(p => p.guestId === guestId)

function hasService(g: Guest | undefined, kind: TravelKind) {
  if (!g) return false
  if (kind === 'hotel') return !!g.stay?.hotel
  if (kind === 'train') return !!g.ride?.train
  return !!g.ride?.pickup
}
function serviceLines(g: Guest | undefined, kind: TravelKind): string[] {
  const r = g?.ride, st = g?.stay
  if (kind === 'hotel') return st?.hotel ? [
    [st.hotel, st.room && 'Room ' + st.room].filter(Boolean).join(' · '),
    [st.checkIn && 'Check-in ' + time(st.checkIn), st.address].filter(Boolean).join(' · '),
  ].filter(Boolean) : []
  if (kind === 'train') return r?.train ? [
    r.train,
    [r.arrival && 'Arrives ' + time(new Date(Date.parse(r.arrival)+(r.delay||0)*60000).toISOString()), r.station].filter(Boolean).join(' · '),
  ].filter(Boolean) : []
  return hasService(g, 'cab') ? [
    [r?.pickup && 'Pickup ' + time(r.pickup), [r?.point, r?.station].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
    [r?.driver, r?.plate].filter(Boolean).join(' · '),
  ].filter(Boolean) : []
}
function timings(o: TravelOption | undefined, kind: TravelKind): string[] {
  if (!o) return []
  const r = o.ride, st = o.stay, out: string[] = []
  if (kind === 'hotel' && st) {
    if (st.checkIn) out.push(`Check-in ${time(st.checkIn)}`)
    if (st.departure) out.push(`Leaves for venue ${time(st.departure)}`)
  } else if (r) {
    if (kind === 'train' && r.arrival) out.push(`Arrives ${time(r.arrival)}${r.station ? ' · ' + r.station : ''}`)
    if (r.pickup) out.push(`Pickup ${time(r.pickup)}${r.point ? ' · ' + r.point : ''}`)
  }
  if (o.arrivalAtVenue) out.push(`At venue ${time(o.arrivalAtVenue)}`)
  return out
}

/* ───────────────────────── component ───────────────────────── */

export default function Travel({ w, initial, initialKind, act, busy, offline, close }: Props) {
  const uid = useId()
  const guests = w.guests ?? []
  const fallback = (w.demo && guests.find(g => g.id === 'riya')) || guests[0]
  const [guestId, setGuestId] = useState(() => (guests.some(g => g.id === initial) ? initial : fallback?.id ?? ''))
  const [kind, setKind] = useState<TravelKind>(() => initialKind ?? plansFor(w, guests.some(g => g.id === initial) ? initial : fallback?.id ?? '')[0]?.kind ?? 'cab')
  const guest = guests.find(g => g.id === guestId)

  if (!guests.length) return <div className={s.root}>
    <p className={s.body}>Add a guest to plan their travel.</p>
    <div className={s.formActions}><button type="button" className={s.secondary} onClick={close}>Close</button></div>
  </div>

  function chooseGuest(id: string) {
    setGuestId(id)
    const latest = plansFor(w, id)[0]
    if (latest) setKind(latest.kind)
  }

  return <div className={s.root}>
    <div className={s.pickers}>
      <div className={s.field}>
        <label className={s.label} htmlFor={uid + 'guest'}>Guest</label>
        <select id={uid + 'guest'} className={s.input} value={guestId} onChange={e => chooseGuest(e.target.value)}>
          {guests.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </div>
      <fieldset className={s.kinds}>
        <legend className={s.label}>Service</legend>
        <div className={s.segment}>
          {KINDS.map(({ kind: k, label, Icon }) => (
            <label key={k} className={k === kind ? s.segOn : s.seg}>
              <input type="radio" name={uid + 'kind'} value={k} checked={k === kind} onChange={() => setKind(k)} />
              <Icon size={17} aria-hidden="true" />{label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
    {guest && <Desk key={guestId + ':' + kind} w={w} guest={guest} kind={kind} act={act} busy={busy} offline={offline} />}
    <p className={s.fine}>Simulated reservations · No tickets or payments are issued.</p>
  </div>
}

/* ───────────────────── one guest, one service ───────────────────── */

function Desk({ w, guest, kind, act, busy, offline }: {
  w: Wedding; guest: Guest; kind: TravelKind; act: Act; busy: boolean; offline: boolean
}) {
  const uid = useId()
  const plan = plansFor(w, guest.id).find(p => p.kind === kind &&
    (p.status!=='committed'||guest.travel?.some(n=>n.reference===p.reference)))
  const service = hasService(guest, kind)
  const notice = [...(guest.travel ?? [])].filter(n => n.kind === kind).sort((a, b) => b.at.localeCompare(a.at))[0]
  const lines = serviceLines(guest, kind)
  const cabReady = kind !== 'cab' || !!(guest.ride?.station && guest.ride?.arrival && guest.ride?.point)

  const [cap, setCap] = useState(() => String(plan ? plan.limit / 100 : DEFAULT_CAP[kind]))
  const [origin, setOrigin] = useState(() => plan?.origin ?? (w.demo && w.city === 'Jaipur' ? 'Durgapura' : ''))
  const [editing, setEditing] = useState(false)
  const [formError, setFormError] = useState('')
  const [report, setReport] = useState<null | 'cancel' | 'late'>(null)
  const [pending, setPending] = useState<Pending>(null)
  const [note, setNote] = useState('')
  const inFlight = useRef(false)
  const capInput = useRef<HTMLInputElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const locked = busy || offline || pending !== null

  const run: Run = async (kindOf, action, failure, after) => {
    if (inFlight.current) return 'skip'
    inFlight.current = true; setPending(kindOf); setNote('')
    try {
      await act(action)
      after?.()
      if (kindOf==='approve' || kindOf==='report') requestAnimationFrame(()=>{
        const message = feedback.current?.querySelector<HTMLElement>('[role="status"], [aria-label="Attempts"]')
        message?.scrollIntoView({block:'center'})
      })
      return 'ok'
    } catch (e) {
      const d = message(e)
      setNote(d ? `${failure} ${d}` : failure)
      return 'error'
    } finally { inFlight.current = false; setPending(null) }
  }

  function readForm() {
    const limit = toPaise(cap)
    if (limit === null) { setFormError('Enter the cap in rupees, for example ' + DEFAULT_CAP[kind] + '.'); capInput.current?.focus(); return null }
    if (kind === 'train' && !origin.trim()) { setFormError('Enter where the guest is travelling from.'); return null }
    setFormError('')
    return { limit, origin: kind === 'train' ? origin.trim() : undefined }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const f = readForm()
    if (!f) return
    void run('plan', { type: 'travelPlan', guestId: guest.id, kind, limit: f.limit, ...(f.origin ? { origin: f.origin } : {}) },
      'No options were found. Nothing was booked.', () => setEditing(false))
  }

  function confirmReport() {
    const limit = toPaise(cap) ?? DEFAULT_CAP[kind] * 100
    const o = kind === 'train' && origin.trim() ? { origin: origin.trim() } : {}
    void run('report', { type: 'travelIncident', guestId: guest.id, kind, limit, ...(report === 'late' ? { minutes: 45 } : {}), ...o },
      'The report did not go through. Nothing changed.', () => setReport(null))
  }

  const replan = (p: TravelPlan) => run('plan', { type: 'travelPlan', guestId: guest.id, kind, limit: p.limit, ...(p.origin ? { origin: p.origin } : {}) },
    'No options were found. Nothing was booked.')

  const showForm = !plan || editing

  return <div ref={feedback}>
    {/* current trip, read-only */}
    {(!notice || notice.status!=='cancelled' || !plan || editing) && <section className={s.section} aria-labelledby={uid + 'trip'}>
      <h3 id={uid + 'trip'} className={s.sectionTitle}>Current trip</h3>
      {lines.length
        ? <div className={s.trip}>{lines.map((l, i) => <p key={i} className={i ? s.tripSub : s.tripMain}>{l}</p>)}</div>
        : <p className={s.muted}>No {NOUN[kind]} booked for {first(guest.name)}.</p>}
      {notice && <p role="status" className={notice.status === 'cancelled' ? s.noticeWarn : s.noticeDone}>
        {notice.status === 'cancelled' ? <TriangleAlert size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
        <span>{notice.title} · {time(notice.at)}{notice.reference && <> · Ref <strong style={{whiteSpace:'nowrap'}}>{notice.reference}</strong></>}</span>
      </p>}
      {service && !report && <div className={s.inlineActions}>
        <button type="button" className={s.quiet} disabled={locked} onClick={() => setReport('cancel')}>Report cancellation</button>
        {w.demo && kind === 'cab' && <button type="button" className={s.quiet} disabled={locked} onClick={() => setReport('late')}>Train delay &amp; cab cancellation</button>}
      </div>}
      {report && <div className={s.confirm} role="group" aria-label={report === 'late' ? 'Report both' : 'Confirm cancellation'}>
        <p>{report === 'late'
          ? `${first(guest.name)}’s train is 45 minutes late and the cab has cancelled. Remove the pickup now and check for alternatives?`
          : `Remove ${first(guest.name)}’s ${NOUN[kind]} from the trip now and check for a replacement?`}</p>
        <div className={s.formActions}>
          <button type="button" className={s.primary} disabled={locked} onClick={confirmReport}>
            {pending === 'report' ? <><Spinner /> Reporting…</> : report === 'late' ? 'Report both' : 'Confirm cancellation'}
          </button>
          <button type="button" className={s.secondary} disabled={pending === 'report'} onClick={() => setReport(null)}>Keep booking</button>
        </div>
      </div>}
    </section>}

    {offline && <p className={s.noticeWarn} role="status"><WifiOff size={15} aria-hidden="true" /><span>Offline · Booking is paused until you reconnect.</span></p>}

    {showForm && <form className={s.form} onSubmit={submit} noValidate>
      <div className={s.formRow}>
        <div className={s.field}>
          <label className={s.label} htmlFor={uid + 'cap'}>Spending cap (₹)</label>
          <input id={uid + 'cap'} ref={capInput} className={s.input} inputMode="decimal" autoComplete="off" value={cap}
            aria-invalid={formError && formError.startsWith('Enter the cap') ? true : undefined} onChange={e => setCap(e.target.value)} />
        </div>
        {kind === 'train' && <div className={s.field}>
          <label className={s.label} htmlFor={uid + 'origin'}>Travelling from</label>
          <input id={uid + 'origin'} className={s.input} required maxLength={60} autoComplete="off" value={origin}
            aria-invalid={formError && !origin.trim() ? true : undefined} onChange={e => setOrigin(e.target.value)} />
        </div>}
      </div>
      {!cabReady && <p className={s.hint}>A cab needs a station arrival and pickup point. Add missing trip details in Transport.</p>}
      {kind === 'train' && <p className={s.hint}>Arrives at {guest.ride?.station || w.city + ' Junction'}{guest.ride?.pickup ? '. The onward pickup is kept when it still fits.' : '.'}</p>}
      {formError && <p className={s.formError} role="alert">{formError}</p>}
      <div className={s.formActions}>
        <button type="submit" className={s.primary} disabled={locked || !cabReady}>
          {pending === 'plan' ? <><Spinner /> Finding options…</> : <>{service ? 'Find a replacement' : 'Find a booking'} <ArrowRight size={17} aria-hidden="true" /></>}
        </button>
        {plan && <button type="button" className={s.secondary} disabled={pending === 'plan'} onClick={() => { setEditing(false); setFormError('') }}>Cancel</button>}
      </div>
    </form>}

    {plan && !editing && <PlanView key={plan.id + ':' + plan.revision} w={w} plan={plan} guest={guest} locked={locked}
      pending={pending} run={run} note={note}
      onReplan={() => void replan(plan)} onAdjust={() => { setCap(String(plan.limit / 100)); setEditing(true) }}
      onReject={() => void run('reject', { type: 'travelReject', planId: plan.id }, 'The plan was not rejected. Nothing changed.')} />}

    {note && (!plan || editing) && <p className={s.error} role="alert">{note}</p>}
  </div>
}

/* ───────────────────────── plan ───────────────────────── */

type PlanProps = {
  w: Wedding; plan: TravelPlan; guest: Guest; locked: boolean
  pending: Pending; run: Run; note: string
  onReplan: () => void; onAdjust: () => void; onReject: () => void
}

function PlanView({ w, plan, guest, locked, pending, run, note, onReplan, onAdjust, onReject }: PlanProps) {
  const uid = useId()
  const options = plan.options ?? []
  const fits = options.filter(o => !o.reasons.length && o.cost <= plan.limit)
  const recommended = fits[0]
  const [primary, setPrimary] = useState(recommended?.id ?? '')
  const [backup, setBackup] = useState(false)
  const [response, setResponse] = useState<Response>('normal')
  const [attempt, setAttempt] = useState<{ sig: string; key: string; open: boolean } | null>(null)

  const confirmedId = plan.attempts.find(a=>a.status==='confirmed')?.optionId
  const chosen = fits.find(o => o.id === (confirmedId ?? primary)) ?? recommended
  const backups = fits.filter(o => o.id !== chosen?.id)
  const authorizedMax = Math.max(chosen?.cost ?? 0,...(backup ? backups.map(o=>o.cost) : []))
  const optionIds = chosen ? [chosen.id, ...(backup ? backups.map(o => o.id) : [])] : []
  const sig = [plan.id, plan.revision, optionIds.join(','), w.demo ? response : ''].join('|')
  const retry = !!attempt?.open && attempt.sig === sig

  const event = w.events.find(e => e.id === plan.eventId)
  const arrival = chosen?.arrivalAtVenue
  const margin = event && arrival ? Date.parse(event.start) - Date.parse(arrival) : NaN
  const revised = timings(chosen, plan.kind)
  const left = (w.budget ?? 0) - (w.committed ?? 0)
  const status = plan.status
  const open = status === 'pending' || status === 'failed'

  async function approve(again: boolean) {
    if (!chosen || locked) return
    // A fresh key for each explicit attempt; a retry after a lost response reuses it.
    const key = again && retry && attempt ? attempt.key : uuid()
    setAttempt({ sig, key, open: true })
    const r = await run('approve', { type: 'travelApprove', planId: plan.id, optionIds, key, ...(w.demo ? { response } : {}) },
      'Confirmation unavailable. Retrying this request cannot book twice.')
    if (r !== 'error') setAttempt({ sig, key, open: false })
  }

  return <section className={s.plan} aria-labelledby={uid + 'h'}>
    <p className={s.eyebrow}>
      <span className={status === 'committed' ? s.ok : status === 'pending' ? undefined : s.alert}>{STATUS[status]}</span>
      <span className={s.dot}>·</span><span>Rev {plan.revision}</span><span className={s.dot}>·</span><span>{time(plan.at)} IST</span>
    </p>
    <h3 id={uid + 'h'} className={s.headline}>{plan.kind === 'cab' ? 'Cab' : plan.kind === 'train' ? 'Train' : 'Hotel'} for {guest.name}</h3>
    {status!=='committed' && plan.reason && <p className={s.lede}>{plan.reason}</p>}

    {status === 'blocked' && <p className={s.noticeWarn}><TriangleAlert size={15} aria-hidden="true" />
      <span>No option meets all requirements. Check the conflicts below before trying again.</span></p>}
    {status === 'failed' && <p role="status" className={s.noticeWarn}><TriangleAlert size={15} aria-hidden="true" />
      <span>No provider confirmed. Nothing was booked.</span></p>}
    {status === 'stale' && <p className={s.noticeWarn}><TriangleAlert size={15} aria-hidden="true" />
      <span>The trip changed after this plan was made. Plan again to see current options.</span></p>}
    {status === 'rejected' && <p className={s.notice}><X size={15} aria-hidden="true" /><span>Rejected. The current trip is unchanged.</span></p>}

    <dl className={s.facts}>
      {event && <div><dt>Next event</dt><dd>{event.name} · {time(event.start)}</dd></div>}
      {revised.length > 0 && <div><dt>Revised timings</dt><dd>{revised.map((t, i) => <span key={i} className={s.lineItem}>{t}</span>)}</dd></div>}
      {Number.isFinite(margin) && <div><dt>Arrival margin</dt>
        <dd className={margin < 0 ? s.alert : undefined}>{margin < 0 ? `${minutes(margin)} after start` : `${minutes(margin)} before start`}</dd></div>}
      <div><dt>Budget</dt><dd>
        <span className={s.lineItem}>{chosen ? money(chosen.cost) : '—'} of {money(plan.limit)} cap</span>
        <span className={s.lineSub}>{money(left - (open ? authorizedMax : 0))} {open?'left after approval':'left in the wedding budget'}</span>
      </dd></div>
    </dl>

    {plan.attempts?.length > 0 && <ol className={s.attempts} aria-label="Attempts">
      {plan.attempts.map((a, i) => <li key={i} className={a.status === 'confirmed' ? s.attemptOk : s.attemptNo}>
        {a.status === 'confirmed' ? <Check size={15} aria-hidden="true" /> : <X size={15} aria-hidden="true" />}
        <span><strong>{a.provider}</strong> · {a.status === 'confirmed' ? 'Confirmed' : 'Declined'}{a.detail ? ' · ' + a.detail : ''}</span>
      </li>)}
    </ol>}

    {(open || status==='blocked') && options.length > 0 && <fieldset className={s.options}>
      <legend className={s.minor}>Options</legend>
      {options.map(o => {
        const over = o.cost > plan.limit, unavailable = over || !!o.reasons.length, on = o.id === chosen?.id
        return <label key={o.id} className={unavailable ? s.optionOff : on ? s.optionOn : s.option}>
          <input type="radio" name={uid + 'opt'} value={o.id} checked={on} disabled={unavailable || locked} onChange={() => { setPrimary(o.id); setBackup(false) }} />
          <span className={s.optionBody}>
            <span className={s.optionHead}>
              <span className={s.optionName}>{o.title}</span>
              <span className={s.optionCost}>{money(o.cost)}</span>
            </span>
            <span className={s.optionMeta}>
              {o.provider}
              {o.id === recommended?.id && <span className={s.tag}>Recommended</span>}
              {o.stepFree && <span className={s.tag}>Step-free</span>}
              {over && <span className={s.tagAlert}>Over cap</span>}
            </span>
            {o.detail && <span className={s.optionDetail}>{o.detail}</span>}
            {o.reasons?.length > 0 && <ul className={s.reasons}>{o.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
          </span>
        </label>
      })}
      {backups.length > 0 && <label className={s.check}>
        <input type="checkbox" checked={backup} disabled={locked} onChange={e => setBackup(e.target.checked)} />
        Try alternatives if declined
      </label>}
      {backup && backups.length > 0 && <p className={s.hint}>Then {backups.map(o => o.provider+' · '+money(o.cost)).join(', then ')}, in this order. Stops at the first confirmation.</p>}
    </fieldset>}

    {open && w.demo && <details className={s.details}>
      <summary>Provider response</summary>
      <div className={s.field}>
        <label className={s.label} htmlFor={uid + 'resp'}>Provider response</label>
        <select id={uid + 'resp'} className={s.input} value={response} onChange={e => setResponse(e.target.value as Response)}>
          <option value="normal">Normal</option>
          <option value="first">First choice declines</option>
          <option value="all">All decline</option>
        </select>
      </div>
    </details>}

    <div className={s.cta}>
      {note && <p className={s.ctaError} role="alert">{note}</p>}
      <div className={s.ctaRow}>
        {open && chosen && (retry
          ? <button type="button" className={s.primary} disabled={locked} onClick={() => void approve(true)}>
            {pending === 'approve' ? <><Spinner /> Trying again…</> : 'Try again'}</button>
          : <button type="button" className={s.primary} disabled={locked} onClick={() => void approve(false)}>
            {pending === 'approve' ? <><Spinner /> Booking…</> : <>{status === 'failed' ? 'Retry booking' : 'Approve'} · {chosen.provider} · {backup?'up to ':''}{money(authorizedMax)}</>}</button>)}
        {(status === 'blocked') && <button type="button" className={s.primary} disabled={locked} onClick={onAdjust}>Adjust limit</button>}
        {(status === 'stale' || status === 'rejected') && <button type="button" className={s.primary} disabled={locked} onClick={onReplan}>
          {pending === 'plan' ? <><Spinner /> Finding options…</> : 'Plan again'}</button>}
        <div className={s.ctaSecondary}>
          {(status === 'pending' || status === 'failed' || status === 'blocked' || status === 'committed') &&
            <button type="button" className={s.quiet} disabled={locked} onClick={onReplan}>{pending === 'plan' ? 'Finding options…' : 'Plan again'}</button>}
          {status !== 'blocked' && status !== 'committed' && <button type="button" className={s.quiet} disabled={locked} onClick={onAdjust}>Adjust limit</button>}
          {(open || status==='blocked') && <button type="button" className={s.quiet} disabled={locked} onClick={onReject}>{pending === 'reject' ? 'Rejecting…' : 'Reject'}</button>}
        </div>
      </div>
    </div>
  </section>
}

function Spinner() { return <LoaderCircle size={16} className={s.spin} aria-hidden="true" /> }
