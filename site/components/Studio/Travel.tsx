'use client'

// One approval at a time. Amounts are integer paise and all times use IST.
import { useId, useRef, useState, type FormEvent } from 'react'
import {
  ChevronDown,
  BedDouble,
  CarFront,
  Check,
  LoaderCircle,
  TrainFront,
  TriangleAlert,
  WifiOff,
  X,
} from 'lucide-react'
import type { Act, Action, Guest, RideImpact, TravelKind, TravelOption, TravelPlan, Wedding } from '@/lib/types'
import { money, time as ist, local } from '@/lib/format'
import { checkInText, stayName, roomName, hallName, floorName } from '@/lib/locations'
import s from './Travel.module.css'
const readable = (s: string) =>
  s.replace(/\b(\d\d):(\d\d)\b/g, (_, h, m) => (+h % 12 || 12) + ':' + m + (+h < 12 ? ' am' : ' pm'))
const time = (s: string) => readable(ist(s))

type Props = {
  w: Wedding
  initial: string
  initialKind?: TravelKind
  act: Act
  busy: boolean
  offline: boolean
  close: () => void
  onGuest: (id: string) => void
  editGuest: (id: string, hotel: boolean) => void
  simulate: () => void
  compare: boolean
}
type Response = 'normal' | 'first' | 'all'
type Pending = null | 'plan' | 'report' | 'approve' | 'reject'
type Run = (
  kind: NonNullable<Pending>,
  action: Action,
  failure: string,
  after?: () => void,
) => Promise<'ok' | 'error' | 'skip'>

const KINDS: { kind: TravelKind; label: string; Icon: typeof CarFront }[] = [
  { kind: 'cab', label: 'Cab', Icon: CarFront },
  { kind: 'train', label: 'Train', Icon: TrainFront },
  { kind: 'hotel', label: 'Hotel', Icon: BedDouble },
]
const DEFAULT_CAP: Record<TravelKind, number> = { cab: 500, train: 2000, hotel: 3000 }
const NOUN: Record<TravelKind, string> = { cab: 'cab', train: 'train', hotel: 'hotel' }
const first = (name: string) => name.trim().split(/\s+/)[0] || name
const message = (e: unknown) => (e instanceof Error && e.message.length <= 240 ? e.message : '')
function uuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
}
function minutes(ms: number) {
  const m = Math.round(Math.abs(ms) / 60000),
    h = Math.floor(m / 60),
    r = m % 60
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`
}
/** Whole or decimal rupees → integer paise, or null when invalid. */
function toPaise(text: string) {
  const t = text.replace(/[₹,\s]/g, '')
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null
  const p = Math.round(Number(t) * 100)
  return p > 0 ? p : null
}
const plansFor = (w: Wedding, guestId: string) => (w.travelPlans ?? []).filter((p) => p.guestId === guestId)

function hasService(g: Guest | undefined, kind: TravelKind) {
  if (!g) return false
  if (kind === 'hotel') return !!g.stay?.hotel
  if (kind === 'train') return !!g.ride?.train
  return !!g.ride?.pickup
}
function serviceLines(g: Guest | undefined, kind: TravelKind): string[] {
  const r = g?.ride,
    st = g?.stay
  if (kind === 'hotel')
    return st?.hotel
      ? [stayName(st), [g && checkInText(g), st.address].filter(Boolean).join(' · ')].filter(Boolean)
      : []
  if (kind === 'train')
    return r?.train
      ? [
          r.train,
          [
            r.arrival &&
              'Arrives ' + time(new Date(Date.parse(r.arrival) + (r.delay || 0) * 60000).toISOString()),
            r.station,
          ]
            .filter(Boolean)
            .join(' · '),
        ].filter(Boolean)
      : []
  return hasService(g, 'cab')
    ? [
        [r?.pickup && 'Pickup ' + time(r.pickup), [r?.point, r?.station].filter(Boolean).join(', ')]
          .filter(Boolean)
          .join(' · '),
        [r?.driver, r?.plate].filter(Boolean).join(' · '),
      ].filter(Boolean)
    : []
}
export default function Travel({
  w,
  initial,
  initialKind,
  act,
  busy,
  offline,
  close,
  onGuest,
  editGuest,
  simulate,
  compare,
}: Props) {
  const uid = useId()
  const guests = w.guests ?? []
  const fallback = (w.demo && guests.find((g) => g.id === 'riya')) || guests[0]
  const [guestId, setGuestId] = useState(() =>
    guests.some((g) => g.id === initial) ? initial : (fallback?.id ?? ''),
  )
  function preferred(id: string): TravelKind {
    const g = guests.find((g) => g.id === id)
    return (
      plansFor(w, id)[0]?.kind ??
      (g?.ride?.pickup ? 'cab' : g?.stay ? 'hotel' : g?.ride?.train ? 'train' : 'cab')
    )
  }
  const [kind, setKind] = useState<TravelKind>(() => initialKind ?? preferred(guestId))
  const guest = guests.find((g) => g.id === guestId)

  if (!guests.length)
    return (
      <div className={s.root}>
        <p className={s.body}>Add a guest to plan their travel.</p>
        <div className={s.formActions}>
          <button type="button" className={s.secondary} onClick={close}>
            Close
          </button>
        </div>
      </div>
    )

  function chooseGuest(id: string) {
    setGuestId(id)
    onGuest(id)
    setKind(preferred(id))
  }

  return (
    <div className={s.root}>
      <div className={s.pickers}>
        <h1>Travel &amp; stays</h1>
        <select aria-label="Guest" value={guestId} onChange={(e) => chooseGuest(e.target.value)}>
          {guests.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
      <fieldset className={s.kinds}>
        <legend className={s.sr}>Service</legend>
        <div className={s.segment}>
          {KINDS.map(({ kind: k, label, Icon }) => (
            <label key={k} className={k === kind ? s.segOn : s.seg}>
              <input
                type="radio"
                name={uid + 'kind'}
                value={k}
                checked={k === kind}
                onChange={() => setKind(k)}
              />
              <Icon size={17} aria-hidden="true" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {guest && (
        <Desk
          key={guestId + kind}
          w={w}
          guest={guest}
          kind={kind}
          act={act}
          busy={busy}
          offline={offline}
          compare={compare && guestId === initial}
          edit={() => editGuest(guest.id, kind === 'hotel')}
          simulate={simulate}
        />
      )}
      <p className={s.fine}>Times in IST · Simulated bookings only</p>
    </div>
  )
}

/* ───────────────────── one guest, one service ───────────────────── */

function Desk({
  w,
  guest,
  kind,
  act,
  busy,
  offline,
  compare,
  edit,
  simulate,
}: {
  compare: boolean
  edit: () => void
  simulate: () => void
  w: Wedding
  guest: Guest
  kind: TravelKind
  act: Act
  busy: boolean
  offline: boolean
}) {
  const uid = useId()
  const plan = plansFor(w, guest.id).find(
    (p) =>
      p.kind === kind && (p.status !== 'committed' || guest.travel?.some((n) => n.reference === p.reference)),
  )
  const service = hasService(guest, kind)
  const notice = [...(guest.travel ?? [])]
    .filter((n) => n.kind === kind)
    .sort((a, b) => b.at.localeCompare(a.at))[0]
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
    inFlight.current = true
    setPending(kindOf)
    setNote('')
    try {
      await act(action)
      after?.()
      if (kindOf === 'approve' || kindOf === 'report')
        requestAnimationFrame(() => {
          const message = feedback.current?.querySelector<HTMLElement>(
            '[role="status"], [aria-label="Attempts"]',
          )
          message?.scrollIntoView({ block: 'center' })
        })
      return 'ok'
    } catch (e) {
      const d = message(e)
      setNote(d ? `${failure} ${d}` : failure)
      return 'error'
    } finally {
      inFlight.current = false
      setPending(null)
    }
  }

  function readForm() {
    const limit = toPaise(cap)
    if (limit === null) {
      setFormError('Enter the cap in rupees, for example ' + DEFAULT_CAP[kind] + '.')
      capInput.current?.focus()
      return null
    }
    if (kind === 'train' && !origin.trim()) {
      setFormError('Enter where the guest is travelling from.')
      return null
    }
    setFormError('')
    return { limit, origin: kind === 'train' ? origin.trim() : undefined }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const f = readForm()
    if (!f) return
    void run(
      'plan',
      {
        type: 'travelPlan',
        guestId: guest.id,
        kind,
        limit: f.limit,
        ...(f.origin ? { origin: f.origin } : {}),
      },
      'No options were found. Nothing was booked.',
      () => setEditing(false),
    )
  }

  function confirmReport() {
    const limit = toPaise(cap) ?? DEFAULT_CAP[kind] * 100
    const o = kind === 'train' && origin.trim() ? { origin: origin.trim() } : {}
    void run(
      'report',
      {
        type: 'travelIncident',
        guestId: guest.id,
        kind,
        limit,
        ...(report === 'late' ? { minutes: 45 } : {}),
        ...o,
      },
      'The report did not go through. Nothing changed.',
      () => setReport(null),
    )
  }

  const replan = (p: TravelPlan) =>
    run(
      'plan',
      {
        type: 'travelPlan',
        guestId: guest.id,
        kind,
        limit: p.limit,
        ...(p.origin ? { origin: p.origin } : {}),
      },
      'No options were found. Nothing was booked.',
    )

  const showForm = !plan || editing

  return (
    <div ref={feedback}>
      {/* current trip, read-only */}
      {(showForm || plan?.status === 'committed' || plan?.status === 'rejected') && (
        <section className={s.section} aria-labelledby={uid + 'trip'}>
          <h3 id={uid + 'trip'} className={s.sectionTitle}>
            {kind === 'hotel' ? 'Hotel stay' : kind === 'cab' ? 'Pickup' : 'Train journey'}
          </h3>
          {lines.length ? (
            <div className={s.trip}>
              {lines.map((l, i) => (
                <p key={i} className={i ? s.tripSub : s.tripMain}>
                  {l}
                </p>
              ))}
            </div>
          ) : (
            <p className={s.muted}>
              No {NOUN[kind]} booked for {first(guest.name)}.
            </p>
          )}
          {notice && (
            <p role="status" className={notice.status === 'cancelled' ? s.noticeWarn : s.noticeDone}>
              {notice.status === 'cancelled' ? (
                <TriangleAlert size={15} aria-hidden="true" />
              ) : (
                <Check size={15} aria-hidden="true" />
              )}
              <span>
                {notice.title} · {time(notice.at)}
                {notice.reference && (
                  <>
                    {' '}
                    · Ref <strong style={{ whiteSpace: 'nowrap' }}>{notice.reference}</strong>
                  </>
                )}
              </span>
            </p>
          )}
          {!report && (
            <div className={s.inlineActions}>
              <button type="button" className={s.quiet} onClick={edit}>
                {kind === 'hotel' ? (service ? 'Edit stay' : 'Assign a room') : 'Edit trip'}
              </button>
              {service && (
                <>
                  <button
                    type="button"
                    className={s.quiet}
                    disabled={locked}
                    onClick={() => setReport('cancel')}
                  >
                    Report cancellation
                  </button>
                  {w.demo && kind === 'cab' && (
                    <button
                      type="button"
                      className={s.quiet}
                      disabled={locked}
                      onClick={() => setReport('late')}
                    >
                      Train delay &amp; cab cancellation
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {report && (
            <div
              className={s.confirm}
              role="group"
              aria-label={report === 'late' ? 'Report both' : 'Confirm cancellation'}
            >
              <p>
                {report === 'late'
                  ? `${first(guest.name)}’s train is 45 minutes late and the cab has cancelled. Remove the pickup now and check for alternatives?`
                  : `Remove ${first(guest.name)}’s ${NOUN[kind]} from the trip now and check for a replacement?`}
              </p>
              <div className={s.formActions}>
                <button type="button" className={s.primary} disabled={locked} onClick={confirmReport}>
                  {pending === 'report' ? (
                    <>
                      <Spinner /> Reporting…
                    </>
                  ) : report === 'late' ? (
                    'Report both'
                  ) : (
                    'Confirm cancellation'
                  )}
                </button>
                <button
                  type="button"
                  className={s.secondary}
                  disabled={pending === 'report'}
                  onClick={() => setReport(null)}
                >
                  Keep booking
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {offline && (
        <p className={s.noticeWarn} role="status">
          <WifiOff size={15} aria-hidden="true" />
          <span>Offline · Booking is paused until you reconnect.</span>
        </p>
      )}

      {showForm && !report && (
        <form className={s.form} onSubmit={submit} noValidate>
          <div className={s.formRow}>
            <div className={s.field}>
              <label className={s.label} htmlFor={uid + 'cap'}>
                Spending cap (₹)
              </label>
              <input
                id={uid + 'cap'}
                ref={capInput}
                className={s.input}
                inputMode="decimal"
                autoComplete="off"
                value={cap}
                aria-invalid={formError && formError.startsWith('Enter the cap') ? true : undefined}
                onChange={(e) => setCap(e.target.value)}
              />
            </div>
            {kind === 'train' && (
              <div className={s.field}>
                <label className={s.label} htmlFor={uid + 'origin'}>
                  Travelling from
                </label>
                <input
                  id={uid + 'origin'}
                  className={s.input}
                  required
                  maxLength={60}
                  autoComplete="off"
                  value={origin}
                  aria-invalid={formError && !origin.trim() ? true : undefined}
                  onChange={(e) => setOrigin(e.target.value)}
                />
              </div>
            )}
          </div>
          {!cabReady && (
            <p className={s.hint}>
              A cab needs a station arrival and pickup point. Add missing trip details in Transport.
            </p>
          )}
          {kind === 'train' && (
            <p className={s.hint}>
              Arrives at {guest.ride?.station || w.city + ' Junction'}
              {guest.ride?.pickup ? '. The onward pickup is kept when it still fits.' : '.'}
            </p>
          )}
          {formError && (
            <p className={s.formError} role="alert">
              {formError}
            </p>
          )}
          <div className={s.formActions}>
            <button type="submit" className={s.primary} disabled={locked || !cabReady}>
              {pending === 'plan' ? (
                <>
                  <Spinner /> Finding options…
                </>
              ) : (
                <>{service ? 'Find a replacement' : 'Find a booking'}</>
              )}
            </button>
            {plan && (
              <button
                type="button"
                className={s.secondary}
                disabled={pending === 'plan'}
                onClick={() => {
                  setEditing(false)
                  setFormError('')
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {plan && !editing && !report && (
        <PlanView
          key={plan.id + ':' + plan.revision}
          w={w}
          plan={plan}
          guest={guest}
          locked={locked}
          edit={edit}
          simulate={simulate}
          compare={compare}
          pending={pending}
          run={run}
          note={note}
          onReplan={() => void replan(plan)}
          onAdjust={() => {
            setCap(String(plan.limit / 100))
            setEditing(true)
          }}
          onReject={() =>
            void run(
              'reject',
              { type: 'travelReject', planId: plan.id },
              'The plan was not rejected. Nothing changed.',
            )
          }
        />
      )}

      {note && (!plan || editing || report) && (
        <p className={s.error} role="alert">
          {note}
        </p>
      )}
    </div>
  )
}

/* ───────────────────────── plan ───────────────────────── */

type PlanProps = {
  compare: boolean
  edit: () => void
  simulate: () => void
  w: Wedding
  plan: TravelPlan
  guest: Guest
  locked: boolean
  pending: Pending
  run: Run
  note: string
  onReplan: () => void
  onAdjust: () => void
  onReject: () => void
}

export function RideComparison({ impact }: { impact: RideImpact }) {
  const best = impact.options.find(o => o.optionId === impact.recommendedId)
  if (!best) return <div className={s.impact} data-impact="blocked">{impact.text}</div>
  const risk = impact.options.find(o => !o.preserves)
  return (
    <section className={s.impact} data-impact="comparison" aria-label="Pickup and hall budget">
      <div className={s.match}>
        <Check size={17} aria-hidden="true" />
        <strong>{best.provider} · {money(best.cost)}</strong>
        <span>Leaves {money(best.balance + impact.hallCost)} for {impact.hallName}</span>
      </div>
      {risk && (
        <div className={s.short}>
          <TriangleAlert size={15} aria-hidden="true" />
          <span>{risk.provider} · {money(risk.cost)}</span>
          <span>{risk.balance < 0 ? money(-risk.balance) + ' short' : risk.reason}</span>
        </div>
      )}
    </section>
  )
}

function PlanView({
  w,
  plan,
  guest,
  compare,
  edit,
  simulate,
  locked,
  pending,
  run,
  note,
  onReplan,
  onAdjust,
  onReject,
}: PlanProps) {
  const uid = useId()
  const options = plan.options ?? []
  const impact = plan.impact
  const outcome = (id: string) => impact?.options.find(o => o.optionId === id)
  const fits = options.filter((o) => !o.reasons.length && o.cost <= plan.limit &&
    (!impact || outcome(o.id)?.preserves))
  const recommended = fits.find(o => o.id === impact?.recommendedId) ?? fits[0]
  const [primary, setPrimary] = useState(recommended?.id ?? '')
  const [backup, setBackup] = useState(false)
  const [response, setResponse] = useState<Response>('normal')
  const [attempt, setAttempt] = useState<{ sig: string; key: string; open: boolean } | null>(null)

  const confirmedId = plan.attempts.find((a) => a.status === 'confirmed')?.optionId
  const chosen = fits.find((o) => o.id === (confirmedId ?? primary)) ?? recommended
  const backups = fits.filter((o) => o.id !== chosen?.id)
  const authorizedMax = Math.max(chosen?.cost ?? 0, ...(backup ? backups.map((o) => o.cost) : []))
  const optionIds = chosen ? [chosen.id, ...(backup ? backups.map((o) => o.id) : [])] : []
  const sig = [plan.id, plan.revision, optionIds.join(','), w.demo ? response : ''].join('|')
  const retry = !!attempt?.open && attempt.sig === sig

  const event = w.events.find((e) => e.id === plan.eventId)
  const arrival = chosen?.arrivalAtVenue
  const margin = event && arrival ? Date.parse(event.start) - Date.parse(arrival) : NaN
  const [comparing, show] = useState(compare)
  const left = (w.budget ?? 0) - (w.committed ?? 0)
  const status = plan.status
  const open = status === 'pending' || status === 'failed'

  async function approve(again: boolean) {
    if (!chosen || locked) return
    // A fresh key for each explicit attempt; a retry after a lost response reuses it.
    const key = again && retry && attempt ? attempt.key : uuid()
    setAttempt({ sig, key, open: true })
    const r = await run(
      'approve',
      { type: 'travelApprove', planId: plan.id, optionIds, key, ...(w.demo ? { response } : {}) },
      'Confirmation unavailable. Retrying this request cannot book twice.',
    )
    if (r !== 'error') setAttempt({ sig, key, open: false })
  }

  const { kind } = plan
  const cab = kind === 'cab',
    hotel = kind === 'hotel'
  const lost = guest.travel?.some((t) => t.kind === kind && t.status === 'cancelled')
  const delay =
    cab && guest.ride?.delay && guest.ride.arrival
      ? time(new Date(Date.parse(guest.ride.arrival) + guest.ride.delay * 60000).toISOString())
      : null
  const verb = lost ? 'Replace the cancelled ' : hasService(guest, kind) ? 'Change the ' : 'Choose a '
  const heading = verb + kind
  const compareLabel = cab ? 'Compare rides' : hotel ? 'Compare stays' : 'Compare trains'
  const eventName = event?.name === 'Marriage ceremony' ? 'the ceremony' : event?.name
  const again = (
    <button type="button" className={s.quiet} disabled={locked} onClick={onReplan}>
      {pending === 'plan' ? 'Finding options…' : 'Plan again'}
    </button>
  )
  const adjust = (
    <button
      type="button"
      className={status === 'blocked' ? s.primary : s.quiet}
      disabled={locked}
      onClick={onAdjust}
    >
      Adjust limit
    </button>
  )
  const error = note && (
    <p className={s.error} role="alert">
      {note}
    </p>
  )
  const attempts = plan.attempts.length > 0 && (
    <ul aria-label="Attempts" className={s.attempts}>
      {plan.attempts.map((a, i) => (
        <li key={i}>
          {a.status === 'confirmed' ? <Check size={15} /> : <X size={15} />} {a.provider} ·{' '}
          {a.status === 'confirmed' ? 'Confirmed' : 'Declined'}
          {a.detail ? ' · ' + a.detail : ''}
        </li>
      ))}
    </ul>
  )
  if (!open && status !== 'blocked')
    return (
      <div className={s.closed}>
        {status === 'stale' && <p role="status">This trip changed. Plan again for current options.</p>}
        {status === 'rejected' && <p role="status">Options declined. No booking was made.</p>}
        {status === 'committed' && (
          <details className={s.more}>
            <summary>
              Booking details <ChevronDown size={16} />
            </summary>
            {chosen && (
              <p>
                {money(chosen.cost)} · {money(left)} left in the wedding budget
              </p>
            )}
            {attempts}
          </details>
        )}
        {error}
        {again}
      </div>
    )

  return (
    <section className={s.plan} aria-labelledby={uid + 'heading'}>
      <h2 id={uid + 'heading'}>{status === 'blocked' ? 'No suitable ' + kind : heading}</h2>
      {delay && (
        <p className={s.lede}>
          Train delayed {guest.ride?.delay} min, now due at {delay}.
        </p>
      )}
      {impact && <RideComparison impact={impact} />}
      {status === 'failed' && (
        <p role="status" className={s.noticeWarn}>
          No provider confirmed. Choose another option or retry.
        </p>
      )}
      {status === 'blocked' && (
        <p role="status" className={s.noticeWarn}>
          No option meets the current requirements.
        </p>
      )}
      {chosen && (
        <>
          <Journey option={chosen} plan={plan} venue={w.venue} />
          <div className={s.result}>
            {Number.isFinite(margin) && event && (
              <p>
                <Check size={17} aria-hidden="true" />
                {margin === 0 ? 'Arrives just in time for ' : minutes(margin) + ' before '}
                {eventName} at {time(event.start).replace(' ', '\u00a0')}
              </p>
            )}
            {cab && guest.stay?.departure && (
              <p>Skip the hotel stop. {guest.stay.room ? 'Room ' + guest.stay.room : 'The room'} is held.</p>
            )}
            {kind === 'train' && (
              <p>
                {chosen.ride?.train} ·{' '}
                {chosen.ride?.pickup ? 'Pickup at ' + time(chosen.ride.pickup) : 'Onward pickup needed'}
              </p>
            )}
            {hotel && chosen.stay?.checkIn && event && chosen.stay.checkIn > event.end && (
              <p>Check in after the celebrations.</p>
            )}
            {guest.stepFree && chosen.stepFree && <p>Step-free access available</p>}
          </div>
        </>
      )}
      {error}
      {backup && backups.length > 0 && (
        <p className={s.hint}>
          If declined, try {backups.map((o) => o.provider + ' (' + money(o.cost) + ')').join(', then ')}. Stop
          at the first confirmation.
        </p>
      )}
      <div className={s.cta}>
        {open && chosen && (
          <button type="button" className={s.primary} disabled={locked} onClick={() => void approve(retry)}>
            {pending === 'approve' ? (
              <>
                <Spinner />
                Booking…
              </>
            ) : (
              <>
                {retry || status === 'failed' ? 'Retry' : 'Approve'} {chosen.provider} ·{' '}
                {backup ? 'up to ' : ''}
                {money(authorizedMax)}
              </>
            )}
          </button>
        )}
        {status === 'blocked'
          ? adjust
          : options.length > 1 && (
              <button
                type="button"
                className={s.quiet}
                aria-expanded={comparing}
                aria-controls={uid + 'compare'}
                onClick={() => show(!comparing)}
              >
                {comparing ? 'Hide options' : compareLabel}
                <ChevronDown size={15} />
              </button>
            )}
      </div>
      <fieldset hidden={!comparing && status !== 'blocked'} className={s.options} id={uid + 'compare'}>
        <legend className={s.sr}>Options</legend>
        {options.map((o) => {
          const off = !fits.includes(o)
          const desc =
            cab && o.ride?.pickup && o.arrivalAtVenue
              ? time(o.ride.pickup) + ' – ' + time(o.arrivalAtVenue)
              : hotel
                ? roomName(o.stay)
                : readable(o.title)
          return (
            <label className={s.option} key={o.id}>
              <input
                type="radio"
                name={uid + 'choice'}
                checked={chosen?.id === o.id}
                disabled={off || locked}
                onChange={() => {
                  setPrimary(o.id)
                  setBackup(false)
                }}
              />
              <span>
                {o.provider}
                <small>
                  {desc}
                  {o.stepFree ? ' · Step-free' : ''}
                </small>
                {off && <small className={s.reason}>{o.reasons.map(readable).join(' ') || outcome(o.id)?.reason || 'Over limit'}</small>}
              </span>
              <span>{money(o.cost)}</span>
            </label>
          )
        })}
        {backups.length > 0 && (
          <label className={s.check}>
            <input
              type="checkbox"
              checked={backup}
              disabled={locked}
              onChange={(e) => setBackup(e.target.checked)}
            />
            Try alternatives if declined
          </label>
        )}
      </fieldset>
      <details className={s.more}>
        <summary>
          Booking details <ChevronDown size={16} />
        </summary>
        <dl>
          {event && (
            <div>
              <dt>{event.name}</dt>
              <dd>
                {event.venuePending
                  ? 'Venue pending'
                  : hallName(
                      w.halls.find((h) => h.id === event.hallId),
                      true,
                    )}{' '}
                · {time(event.start)}
              </dd>
            </div>
          )}
          {chosen && (
            <>
              {cab && (
                <div>
                  <dt>Driver</dt>
                  <dd>
                    {chosen.ride?.driver} · {chosen.ride?.plate}
                  </dd>
                </div>
              )}
              <div>
                <dt>Access</dt>
                <dd>{chosen.stepFree ? 'Step-free' : 'Steps required'}</dd>
              </div>
              {cab && guest.stay && (
                <div>
                  <dt>Hotel</dt>
                  <dd>{stayName(guest.stay)}</dd>
                </div>
              )}
              <div>
                <dt>Budget</dt>
                <dd>{money(left - authorizedMax)} left after approval</dd>
              </div>
            </>
          )}
          <div>
            <dt>Spending cap</dt>
            <dd>{money(plan.limit)}</dd>
          </div>
        </dl>
        {attempts}
        <div className={s.inlineActions}>
          {status !== 'blocked' && adjust}
          {again}
          <button className={s.quiet} type="button" onClick={edit}>
            {hotel ? 'Edit stay' : 'Edit trip'}
          </button>
          <button className={s.quiet} type="button" disabled={locked} onClick={onReject}>
            {pending === 'reject' ? 'Rejecting…' : 'Reject'}
          </button>
        </div>
        {w.demo && (
          <div className={s.simulation}>
            <label className={s.label}>
              Provider response
              <select
                className={s.input}
                value={response}
                onChange={(e) => setResponse(e.target.value as Response)}
              >
                <option value="normal">Normal</option>
                <option value="first">First choice declines</option>
                <option value="all">All decline</option>
              </select>
            </label>
            <button type="button" className={s.quiet} onClick={simulate}>
              Simulate a delay
            </button>
          </div>
        )}
      </details>
    </section>
  )
}

function Journey({ option: o, plan, venue }: { option: TravelOption; plan: TravelPlan; venue: string }) {
  const { kind } = plan
  const cab = kind === 'cab',
    hotel = kind === 'hotel'
  const start = cab ? o.ride?.pickup : hotel ? o.stay?.checkIn : o.departure
  const end = cab ? o.arrivalAtVenue : o.ride?.arrival
  const Icon = cab ? CarFront : hotel ? BedDouble : TrainFront
  const stamp = (date?: string) =>
    date ? (
      <>
        <time dateTime={date}>{time(date)}</time>
        {local(date).slice(0, 10) !== local(plan.at).slice(0, 10) && (
          <small>
            {new Date(date).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              timeZone: 'Asia/Kolkata',
            })}
          </small>
        )}
      </>
    ) : null
  return (
    <div className={s.route}>
      <div>
        {stamp(start)}
        <span>
          {cab ? (
            <>
              {o.ride?.station}
              {o.ride?.point && <span className={s.point}>{o.ride.point}</span>}
            </>
          ) : hotel ? (
            'Check-in'
          ) : (
            plan.origin
          )}
        </span>
      </div>
      <span className={s.track} aria-hidden="true">
        <i />
        <Icon size={21} />
        <i />
      </span>
      <div>
        {hotel ? <strong>{o.stay?.room ? 'Room ' + o.stay.room : 'Room pending'}</strong> : stamp(end)}
        <span>{cab ? venue : hotel ? floorName(o.stay?.floor) : o.ride?.station}</span>
      </div>
    </div>
  )
}
function Spinner() {
  return <LoaderCircle size={16} className={s.spin} aria-hidden="true" />
}
