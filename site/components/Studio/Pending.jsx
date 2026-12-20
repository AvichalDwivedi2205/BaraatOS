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
import { ruleTally, tallyText } from './Relationships'

// A confirmation in the page flow, so it never covers the couple's name or the
// next decision. Booking references and amounts wrap as whole parts.
export function ConfirmationNotice({ text, onDismiss }) {
  return (
    <div className="decisionNotice" role="status" aria-live="polite">
      <span>
        {text.split(' · ').map((part, i) => (
          <span key={i}>
            {i > 0 && ' · '}
            <span className="noticePart">{part}</span>
          </span>
        ))}
      </span>
      <button aria-label="Dismiss confirmation" onClick={onDismiss}>
        <X size={17} />
      </button>
    </div>
  )
}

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
  const alert = w.disruptions?.find((d) => d.proposalId === p?.id)
  const impact = p?.impact
  const outcome = (id) => impact?.options.find((o) => o.optionId === id)
  const selected = t.options?.[option]
  const opt = !impact || outcome(selected?.id)?.preserves
    ? selected
    : t.options.find((o) => o.id === impact.recommendedId)
  const venue = t.kind === 'venue',
    trip = t.kind === 'trip'
  const rules = venue && t.to && p ? ruleTally(w, p.eventId, t.to, p.assignments) : null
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
      {confirmation && <ConfirmationNotice text={confirmation} onDismiss={dismissConfirmation} />}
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
      {alert && (
        <small className="decisionSource">
          Simulated {{ 'train.delay': 'train delay', 'cab.cancelled': 'cab cancellation', 'rain.alert': 'rain alert' }[alert.kind]}
          {' · Incident ' + alert.incidentId.slice(0, 8)}
        </small>
      )}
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
              {rules && (
                <div className="pairFact">
                  <span>Seating rules</span>
                  <strong>{tallyText(rules)}</strong>
                </div>
              )}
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
export function Archive() {
  const { w, all, list, enter, rooms, item } = useDesk()
  const [tab, setTab] = useState(item ? 'Conversations' : 'Handled')
  const logs = (all ? list : [w])
    .flatMap((x) => x.history.map((a) => ({ ...a, owner: x })))
    .sort((a, b) => (b.recordedAt || b.at).localeCompare(a.recordedAt || a.at))
  const done = logs.filter(isHandled)
  const chats = (all ? [{ id: 'all', couple: 'All weddings' }, ...list] : [w]).flatMap((x) =>
    Object.entries(rooms[x.id] || {}).flatMap(([key, t]) =>
      (t.archived || []).map((c, i) => ({
        ...c,
        id: x.id + '@' + key + '@' + i,
        topic: (all ? x.couple + ' · ' : '') + (key.startsWith('case:') ? 'Decision' : key),
      })),
    ),
  )
  return (
    <div className="past quietWidth">
      <h1>History</h1>
      <div className="subnav">
        {['Handled', 'Conversations', 'Activity'].map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => {
              setTab(name)
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === 'Conversations' ? (
        chats.length ? (
          chats
            .filter((c) => c.rows.length)
            .sort((a, b) => Number(b.id === item) - Number(a.id === item))
            .map((c) => (
              <details key={c.id} className="entry" open={c.id === item}>
                <summary>
                  {c.rows[0].ask}
                  <small>{c.topic}</small>
                </summary>
                {c.rows.map((m, i) => (
                  <div key={i}>
                    <b>{m.ask}</b>
                    <p>{m.text}</p>
                    {m.decisions?.map((d) => (
                      <p key={d.uid}>
                        {d.couple} · {d.title}
                      </p>
                    ))}
                  </div>
                ))}
              </details>
            ))
        ) : (
          <p className="nothing">Start a new chat to save your previous conversation here.</p>
        )
      ) : (tab === 'Handled' ? done : logs).length ? (
        (tab === 'Handled' ? done : logs).map((a) => (
          <details className="entry" key={a.owner.id + '@' + a.id}>
            <summary>
              <span>
                {a.title === 'Plan rejected' ? 'Proposal declined' : a.title}
                <small>
                  {all && a.owner.couple + ' · '}
                  {day(a.at)} · {clockText(a.at)}
                </small>
              </span>
              <ChevronDown size={17} />
            </summary>
            <p>{displayTimes(a.detail)}</p>
            {a.reference && <small>Rehearsal · {a.reference}</small>}
            {a.evidence && (
              <details>
                <summary>Checks</summary>
                {a.evidence.map((k, i) => (
                  <p key={i}>{k}</p>
                ))}
              </details>
            )}
            {a.owner.guests.length > 0 && a.reference && (
              <button
                className="plainAction"
                onClick={() => {
                  const guest = a.owner.guests.find((g) => g.travel?.some((t) => t.reference === a.reference))
                  enter(a.owner, 'today', (guest || firstGuest(a.owner))?.id)
                }}
              >
                View guest itinerary
              </button>
            )}
          </details>
        ))
      ) : (
        <p className="nothing">No {tab === 'Handled' ? 'completed decisions' : 'activity'} yet.</p>
      )}
    </div>
  )
}
export function Rehearsals() {
  const { reset, go, run, w, all, busy } = useDesk()
  return (
    <div className="past quietWidth">
      <h1>Try a different day</h1>
      {!all && w.demo && (
        <div className="activeRehearsal" inert={busy}>
          <h2>{w.couple}</h2>
          <p>Simulate a change to this wedding. Existing guest links stay active.</p>
          {by(w.guests, disruption.guestId)?.ride?.pickup &&
            by(w.guests, disruption.guestId)?.ride?.arrival && (
              <Line
                icon={<TrainFront />}
                main="Train 45 minutes late"
                detail={
                  'Cancel ' +
                  by(w.guests, disruption.guestId).name.split(' ')[0] +
                  '’s cab and compare replacements'
                }
                onClick={() => run(disruption, 'pending')}
              />
            )}
          <Line
            icon={<CloudRain />}
            main="Rain forecast"
            detail="Compare indoor reception venues"
            onClick={() => run(indoorPlan(w, 'Rain forecast'), 'pending')}
          />
          <Line
            icon={<CloudSnow />}
            main="Cold wave"
            detail="Compare indoor reception venues"
            onClick={() => run(indoorPlan(w, 'Cold wave forecast'), 'pending')}
          />
          <button className="plainAction" onClick={() => go('clock')}>
            Set rehearsal time
          </button>
        </div>
      )}
      <h2>Start a fresh rehearsal</h2>
      <p>
        These scenarios replace your sample weddings and their invitation links. Other weddings stay intact.
        No real bookings or payments are made.
      </p>
      {[
        ['rain', 'A rainy evening in Jaipur', 'Rain at seven. Set aside ₹38,000 for Amber Hall and find a replacement cab.'],
        ['winter', '₹50 decision', 'A cold wave and ₹38,300 left. Trigger the train delay next.'],
        ['quiet', 'Nothing pending', 'The plan is on track.'],
        ['travel', 'Pickup disruption', 'A delayed train and a cancelled cab.'],
        ['cold', 'One decision', 'Move the reception indoors before 6 pm.'],
        ['several', 'Two decisions', 'A cancelled cab and a cold wave.'],
        ['blocked', 'Budget conflict', 'The ₹30,000 limit is too low.'],
        ['moved', 'Move approved', 'Look in History, then check the guest view.'],
      ].map(([key, name, detail]) => (
        <Line
          key={key}
          main={name}
          detail={detail}
          onClick={() => reset(key, key === 'moved' ? 'archive' : key === 'quiet' ? 'home' : 'pending')}
        />
      ))}
    </div>
  )
}
