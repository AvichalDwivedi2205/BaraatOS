import type { Action, Assignment, Audit, Hall, Option, PlannerResult, Proposal, Wedding } from '../lib/types'
import { allocate, evaluate, order } from './allocator'
import { amount, attendees, blockers, verifyAssignments } from './checks'
import { chair } from './fixtures'
import { flag, integer, money, newId, recordById, requireThat, shift, textField, timestamp } from './rules'

export const at = (w: Wedding) => w.demo ? w.now : new Date().toISOString()

export function log(w: Wedding, title: string, detail: string, fields: Partial<Audit> = {}) {
  const entry = { id: newId('audit'), title, detail, revision: w.revision, at: at(w), recordedAt: new Date().toISOString(), ...fields }
  w.history.unshift(entry)
}

function stale(w: Wedding, eventId?: string) {
  for (const p of w.proposals) {
    if (eventId && p.eventId !== eventId) continue
    if (p.status === 'pending' || p.status === 'blocked' || p.status === 'failed') {
      p.status = 'stale'
      p.assignments = []
    }
  }
}

export function advance(w: Wedding) {
  w.revision++
  for (const assignment of w.assignments) assignment.revision = w.revision
  stale(w)
  for(const plan of w.travelPlans||[]) {
    if (['pending','blocked','failed'].includes(plan.status)) plan.status='stale'
  }
}

type Request = Extract<Action, { type: 'plan' }>
type Candidate = { hall: Hall; assignments: Assignment[]; cost: number; rank: number[] }
type Expanded = PlannerResult & { revision?: number; status?: string; cost?: number | null; remaining?: number | null }

function validateResult(w: Wedding, external: Expanded) {
  const valid = (s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 1000
  const list = (strings: unknown) => Array.isArray(strings) && strings.length <= 100 && strings.every(valid)
  requireThat(external && valid(external.mode) && (external.hallId === null || valid(external.hallId)) &&
    list(external.evidence) && external.evidence.length > 0 && list(external.warnings) && Array.isArray(external.assignments) &&
    (external.revision === undefined || external.revision === w.revision) &&
    (external.hallId || !external.assignments.length) &&
    (external.status === undefined || (external.hallId ? external.status === 'feasible' : ['blocked', 'timeout', 'unavailable'].includes(external.status))),
    'The planner returned an incomplete or outdated result. Retry or use guided planning.')
}

export function propose(w: Wedding, action: Request, external?: Expanded) {
  const event = recordById(w.events, action.eventId, 'event')
  const limit = integer(action.limit, 'a change limit in paise')
  const indoor = flag(action.indoor, 'whether the event must be indoors')
  const reason = textField(action.reason, 'a planning request', 400, true) ||
    (indoor ? 'Move the event indoors' : event.seated ? 'Review the seating and venue' : 'Review venue availability')
  if (action.hallId != null) recordById(w.halls, action.hallId, 'hall')
  if (external !== undefined) validateResult(w, external)
  if (external?.hallId) {
    recordById(w.halls, external.hallId, 'recommended hall')
    requireThat(!action.hallId || action.hallId === external.hallId, 'The planner selected a different hall. Please replan.')
  }
  const options: Option[] = []
  const eligible: Candidate[] = []
  const attendeesNow = attendees(w, event)
  const accessible = attendeesNow.filter(g => g.stepFree).length
  let suggestedLimit: number | undefined
  for (const hall of w.halls) {
    const cost = amount(w, event, hall)
    const reasons = blockers(w, event, hall, indoor, limit)
    const option: Option = { hallId: hall.id, cost, reasons }
    options.push(option)
    const selected = !action.hallId || action.hallId === hall.id
    const suggested = cost > limit && selected && !blockers(w, event, hall, indoor, cost).length
    const supplied = external?.hallId === hall.id
    if (supplied) {
      requireThat(!reasons.length, 'The proposed venue failed verification. ' + reasons.join(' '))
      requireThat((external.cost === undefined || external.cost === cost) &&
        (external.remaining === undefined || external.remaining === w.budget - w.committed - cost),
        'The planner and ledger disagree. Review the quotes and replan.')
    }
    if (reasons.length && !suggested) continue
    let assignments: Assignment[]
    if (supplied) {
      verifyAssignments(w, event, hall, external.assignments)
      // Only the explicit assignment fields enter storage and guest responses.
      assignments = external.assignments.map(a => chair(event, hall, a.guestId, a.table, a.seat, a.revision, a.locked))
    } else {
      try {
        assignments = allocate(w, event, hall)
        verifyAssignments(w, event, hall, assignments)
      } catch (error) {
        reasons.push(error instanceof Error ? error.message : 'Could not check all chairs.')
        continue
      }
    }
    const { rank, tradeoffs } = evaluate(w, event, hall, assignments, cost)
    option.tradeoffs = tradeoffs
    if (suggested) {
      // We explicitly ran the solver and all checks with only the cap changed.
      suggestedLimit = Math.min(suggestedLimit ?? Infinity, cost)
    } else if (selected && (!external || supplied)) {
      eligible.push({ hall, assignments, cost, rank })
    }
  }
  eligible.sort((a, b) => order(a.rank, b.rank) || a.hall.id.localeCompare(b.hall.id))
  const best = eligible[0]
  const checks = best ? [
    `${attendeesNow.length} guests · ${best.hall.capacity} places`,
    event.seated ? `${best.assignments.length} unique, reachable chairs` : 'Open seating',
    `${accessible} step-free requests · ${best.hall.accessible} places`,
    'Venue and pickup times checked',
    `${money(w.budget - w.committed - best.cost)} left in the wedding budget`,
    `${money(limit - best.cost)} below the change limit`,
  ] : []
  const warnings = external ? [...external.warnings] : []
  if (!best && !warnings.length) {
    const specific = action.hallId && options.find(o => o.hallId === action.hallId)
    const lock = options.flatMap(o => o.reasons).find(r => r.includes('lock at Table'))
    const missing = !attendeesNow.length && event.seated ? 'Add an attending guest before creating a seating plan.' : undefined
    warnings.push(lock || missing || (specific ? specific.reasons.join(' ') : 'No hall passes all the current constraints.'))
  }
  if (external?.status === 'timeout') {
    warnings.unshift('The solver timed out. Retry before ruling out a venue.')
    suggestedLimit = undefined
  }
  if (external?.status === 'unavailable') suggestedLimit = undefined
  const pickups = attendeesNow.filter(g => g.ride?.pickup).length
  const p: Proposal = {
    id: newId('proposal'), request: {hallId: action.hallId, guided: !!action.guided}, eventId: event.id, at: at(w), revision: w.revision, reason, indoor, limit,
    deadline: shift(event.start, -60), affected: attendeesNow.length, hallId: best?.hall.id || null,
    assignments: best?.assignments ?? [], options, cost: best?.cost || 0, checks,
    status: best ? 'pending' : external?.status === 'timeout' || external?.status === 'unavailable' ? 'failed' : 'blocked', mode: external?.mode || 'Demo planner', warnings,
    suggestedLimit: best ? undefined : suggestedLimit,
    evidence: external?.evidence || [
      `Inventory · ${options.length} halls checked against revision ${w.revision}`,
      `Logistics · ${accessible} step-free requests and ${pickups} pickup${pickups === 1 ? '' : 's'}`,
      best ? 'Deterministic matching and independent verification passed' : 'No reservation requested',
    ],
  }
  stale(w, event.id)
  w.proposals.unshift(p)
  log(w, best ? 'Plan ready for review' : 'Plan needs attention',
    `${event.name} · ${best?.hall.name ?? warnings[0]} · ${p.mode}`, { eventId: event.id, evidence: p.evidence })
  return { proposalId: p.id }
}

export function approve(w: Wedding, action: Extract<Action, {type:'approve'}>) {
  const key = action.key
  requireThat(typeof key === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(key) && !(key in Object.prototype), 'Use a valid approval key.')
  if (Object.hasOwn(w.receipts, key)) {
    requireThat(w.receipts[key] === action.proposalId, 'This approval key belongs to a different proposal.')
    return { message: 'This reservation was already approved.' }
  }
  const p = recordById(w.proposals, action.proposalId, 'proposal')
  requireThat(p.revision === w.revision && p.status !== 'stale', 'The plan changed. Review a fresh proposal before approving.')
  requireThat(p.status === 'pending' && p.hallId, 'Only a verified proposal awaiting approval can be committed.')
  const event = recordById(w.events, p.eventId, 'event')
  const hall = recordById(w.halls, p.hallId, 'hall')
  const previous = recordById(w.halls, event.hallId, 'current hall')
  const errors = blockers(w, event, hall, p.indoor, p.limit)
  requireThat(!errors.length, errors.join(' '))
  const cost = amount(w, event, hall)
  requireThat(p.cost === cost && p.affected === attendees(w, event).length, 'Price or attendance changed. Request a new proposal.')
  verifyAssignments(w, event, hall, p.assignments)

  // All checks precede the first write. This entire document is conditionally
  // replaced as one D1 write. No reservation or notification occurs separately.
  const reference = 'SANDBOX-' + crypto.randomUUID().slice(0, 8).toUpperCase()
  w.reservations = w.reservations.filter(r => r.eventId !== event.id)
  w.reservations.push({ eventId: event.id, hallId: hall.id, at: at(w), reference })
  w.assignments = w.assignments.filter(a => a.eventId !== event.id).concat(p.assignments)
  event.hallId = hall.id
  delete event.venuePending
  w.committed += cost
  p.status = 'committed'
  p.assignments = []
  w.receipts[key] = p.id
  // A completed seating review can close a matching attendance flag. Keep
  // the flag when another invited event still needs the host's attention.
  w.decisions = w.decisions.filter(d => {
    if (!d.guestId || d.id !== 'attendance-' + d.guestId) return true
    const guest = w.guests.find(g => g.id === d.guestId)
    if (!guest) return false
    return w.events.some(e => e.seated && guest.eventIds.includes(e.id) &&
      w.assignments.some(a => a.guestId === guest.id && a.eventId === e.id) !== (guest.rsvp === 'attending'))
  })
  advance(w)
  const moved = previous.id !== hall.id
  log(w, moved ? `${event.name} moved to ${hall.name}` : `${event.name} approved`,
    `${moved ? previous.name + ' → ' : ''}${hall.name} · ${money(cost)} change · ${p.affected} guests · Simulated reservation`,
    { eventId: event.id, fromHallId: previous.id, toHallId: hall.id, reference, evidence: [...p.evidence, ...p.checks] })
  return { message: `${hall.name} confirmed · Simulated reservation · ${reference.replace(/^SANDBOX-/,'')}` }
}

export function reject(w: Wedding, proposalId: string) {
  const p = recordById(w.proposals, proposalId, 'proposal')
  requireThat(['pending','blocked','failed','stale'].includes(p.status), 'That proposal is already closed.')
  p.status = 'rejected'
  p.assignments = []
  log(w, 'Plan rejected', 'The confirmed plan stays in place.', { eventId: p.eventId })
  return { message: 'Rejected. Your confirmed plan is unchanged.' }
}

// A withdrawal is distinct from a declined request. Retain the previous hall
// internally as the basis for net quotes, family groups and physical seat locks.
export function withdrawHall(w:Wedding,a:Extract<Action,{type:'hallIncident'}>):Request {
  const event=recordById(w.events,a.eventId,'event')
  const hall=recordById(w.halls,a.hallId,'hall')
  requireThat(event.hallId===hall.id && !event.venuePending &&
    w.reservations.some(r=>r.eventId===event.id&&r.hallId===hall.id),'There is no active reservation for this event and hall.')
  requireThat(event.end>at(w),'This event has already ended.')
  w.reservations=w.reservations.filter(r=>r.eventId!==event.id)
  if(!hall.slots)hall.slots=[{start:timestamp(w.date+'T00:00','start'),end:timestamp(w.endDate+'T23:59:59','end'),available:true}]
  hall.slots.push({start:event.start,end:event.end,available:false})
  event.venuePending=true
  advance(w)
  const reason=hall.name+' cancelled the '+event.name.toLowerCase()+' reservation.'
  log(w, 'Hall reservation cancelled',reason+' Directions are paused until a replacement is confirmed.',{eventId:event.id})
  return {type:'plan',eventId:event.id,indoor:hall.indoor,limit:w.limit,reason,guided:true}
}
