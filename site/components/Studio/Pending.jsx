import { useState } from 'react'
import {
  X,
  Check,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  TrainFront,
  Clock3,
  CloudRain,
  CloudSnow,
  MoveRight,
} from 'lucide-react'
import { day, money } from '@/lib/format'
import { by, clockText, displayTimes, isHandled } from '@/lib/studioQueue'
import { useDesk, indoorPlan, disruption, firstGuest, VenueArt } from './context'
import { Line } from './Elements'
import { RideComparison } from './Travel'

export function CaseNav() {
  const { tickets, active, handleTicket, menu, setMenu, all } = useDesk()
  if (!active || tickets.length === 1) return null
  const i = tickets.indexOf(active)
  return (
    <div className="caseNav" data-popup>
      {
        <button
          className="simpleIcon"
          aria-label="Previous decision"
          onClick={() => handleTicket(tickets[(i + tickets.length - 1) % tickets.length].uid)}
        >
          <ChevronLeft size={18} />
        </button>
      }
      <button
        className="caseName"
        aria-haspopup="true"
        aria-expanded={menu === 'cases'}
        onClick={() => setMenu(menu === 'cases' ? '' : 'cases')}
      >
        {i + 1} of {tickets.length}
        <ChevronDown size={15} />
      </button>
      {
        <button
          className="simpleIcon"
          aria-label="Next decision"
          onClick={() => handleTicket(tickets[(i + 1) % tickets.length].uid)}
        >
          <ChevronRight size={18} />
        </button>
      }
      {menu === 'cases' && (
        <div className="floater casePicker">
          {tickets.map((t) => (
            <button key={t.uid} onClick={() => handleTicket(t.uid)}>
              <span>
                {t.label}
                {all && <small>{t.owner.couple}</small>}
              </span>
              {t === active ? <Check size={16} /> : <small>{clockText(t.due)}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function Decision({ t, onSample }) {
  const { go, w, doIt, notice, setFocus, cash, busy, confirmation, dismissConfirmation } = useDesk()
  const [open, expand] = useState(false),
    [option, pick] = useState(0)
  const p = t.p
  const impact = p?.impact
  const outcome = (id) => impact?.options.find((o) => o.optionId === id)
  const selected = t.options?.[option]
  const opt = !impact || outcome(selected?.id)?.preserves
    ? selected
    : t.options.find((o) => o.id === impact.recommendedId)
  const venue = t.kind === 'venue',
    trip = t.kind === 'trip'
  const completion = async (action, words) => {
    try {
      const receipt = await doIt(action)
      setFocus(action.type === 'plan' ? t.uid : '')
      notice(receipt.message || words)
    } catch {}
  }
  const more = () =>
    venue
      ? go('review', p.id)
      : trip
        ? go('travel', t.g.id)
        : go(t.d?.id.startsWith('travel-') || t.d?.id.startsWith('delay-') ? 'travel' : 'edit', t.d?.guestId)
  return (
    <div className="decisionText" inert={busy}>
      {confirmation && (
        <div className="decisionNotice" role="status" aria-live="polite">
          <span>{confirmation}</span>
          <button aria-label="Dismiss confirmation" onClick={dismissConfirmation}>
            <X size={17} />
          </button>
        </div>
      )}
      <div className="decisionIdentity">
        <VenueArt x={w} />
        <span>
          {w.couple}
          <small>{w.venue}</small>
        </span>
      </div>
      <div className="decisionTop">
        <span className="due">
          {t.due ? (
            <>
              <Clock3 size={15} />
              {trip && p.kind === 'cab' ? 'Pickup' : trip ? 'Travel' : 'Decide by'} {clockText(t.due)} IST
            </>
          ) : (
            'Guest update'
          )}
        </span>
        <CaseNav />
      </div>
      <h1>{t.title}</h1>
      <p>{impact && !opt ? displayTimes(p.reason) : t.text}</p>
      {impact && !open && <RideComparison impact={impact} />}
      {!open && (
        <div className="lineActions">
          {t.to || opt ? (
            <button className="mainAction" onClick={() => expand(true)}>
              Review{' '}
              {venue ? (t.from.id === t.to.id ? 'seating' : 'move') : p.kind === 'cab' ? 'pickup' : 'booking'}
            </button>
          ) : p?.suggestedLimit ? (
            <button
              className="mainAction"
              onClick={() =>
                completion(
                  {
                    ...p.request,
                    type: 'plan',
                    limit: p.suggestedLimit,
                    eventId: p.eventId,
                    indoor: p.indoor,
                    reason: 'Adjusted limit',
                  },
                  'Rechecked at ' + money(p.suggestedLimit),
                )
              }
            >
              Review at {money(p.suggestedLimit)}
            </button>
          ) : (
            <button className="mainAction" onClick={more}>
              {t.d ? 'Open details' : 'Review options'}
            </button>
          )}
          {venue && !t.to && (
            <button
              className="plainAction"
              onClick={() => completion({ type: 'reject', proposalId: p.id }, 'Original plan kept')}
            >
              Keep current plan
            </button>
          )}
          {t.d ? (
            <button
              className="plainAction"
              onClick={() => completion({ type: 'dismiss', decisionId: t.id }, 'Marked as handled')}
            >
              Mark handled
            </button>
          ) : (
            <button
              className="plainAction"
              onClick={() => onSample(venue ? 'What are the alternatives?' : 'Are there other options?')}
            >
              Other options
            </button>
          )}
        </div>
      )}
      {open && (
        <div className="approveBox">
          {venue ? (
            <>
              <div className="pairFact">
                <span>Venue</span>
                <strong>
                  {t.from.name} <MoveRight size={15} /> {t.to.name}
                </strong>
              </div>
              <div className="pairFact">
                <span>Guest entrance</span>
                <strong>{t.to.entrance}</strong>
              </div>
              <div className="pairFact">
                <span>Remaining budget</span>
                <strong>{money(cash - p.cost)}</strong>
              </div>
              <p>
                {t.from.id !== t.to.id ? 'Releases ' + t.from.name + '. ' : ''}Updates {p.affected} guests’
                seats. Other events and rides stay unchanged.
              </p>
            </>
          ) : (
            <>
              <div className="tripOptions" data-impact={impact ? 'review' : undefined}>
                {t.options.map((o, i) => (
                  <button aria-pressed={o === opt} key={o.id} onClick={() => pick(i)}
                    disabled={!!impact && !outcome(o.id)?.preserves}>
                    <span>
                      <strong>{o.provider}</strong>
                      <small>
                        {displayTimes(o.title)}
                        {o.arrivalAtVenue ? ' · Arrive ' + clockText(o.arrivalAtVenue) : ''}
                      </small>
                      {impact && <small>{outcome(o.id)?.preserves
                        ? 'Keeps ' + impact.hallName + ' in budget'
                        : outcome(o.id)?.reason}</small>}
                    </span>
                    <span>
                      {money(o.cost)} {o === opt && <Check size={16} />}
                    </span>
                  </button>
                ))}
              </div>
              <p>{displayTimes(opt?.detail)}</p>
              <div className="pairFact">
                <span>{impact ? 'Available for ' + impact.hallName : 'Remaining budget'}</span>
                <strong>{money(cash - opt.cost)}</strong>
              </div>
            </>
          )}
          <div className="lineActions">
            <button
              className="mainAction"
              onClick={() =>
                venue
                  ? completion(
                      { type: 'approve', proposalId: p.id, key: crypto.randomUUID() },
                      t.to.name + ' confirmed',
                    )
                  : completion(
                      {
                        type: 'travelApprove',
                        planId: p.id,
                        optionIds: [opt.id],
                        key: crypto.randomUUID(),
                      },
                      opt.provider + ' confirmed',
                    )
              }
            >
              Approve · {money(venue ? p.cost : opt.cost)}
            </button>
            <button className="plainAction" onClick={more}>
              {venue ? 'See seating & checks' : 'Full comparison'}
            </button>
            <button className="plainAction" onClick={() => expand(false)}>
              Back
            </button>
          </div>
          <div className="decisionBottom">
            <small>Rehearsal only · No real charge</small>
            {venue && (
              <button onClick={() => completion({ type: 'reject', proposalId: p.id }, 'Original plan kept')}>
                Reject proposal
              </button>
            )}
            {trip && (
              <button
                onClick={() =>
                  completion({ type: 'handleTrip', planId: p.id }, 'Handled elsewhere · No booking made')
                }
              >
                Handled elsewhere
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
