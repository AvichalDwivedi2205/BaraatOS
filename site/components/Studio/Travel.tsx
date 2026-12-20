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
