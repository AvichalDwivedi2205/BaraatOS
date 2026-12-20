import type { Action, ActionResult, PlannerResult, Wedding } from '../lib/types'
import { approve, propose, reject } from './proposals'
import { planTravel, rejectTravel, approveTravel } from './travel'
import { seatReview } from './seating'
import { editRecord } from './records'
import { requireThat } from './rules'

export { sampleWedding, createWedding } from './fixtures'

type Request = Extract<Action, { type: 'plan' }>
const tokens = (s: string) => ' ' + s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' '

/**
 * Resolve supported questions locally before any model can run. The planner
 * never gets permission to fill in a missing event or an unspoken budget.
 */
export function parseCommand(w: Wedding, raw: string): Request | ActionResult {
  requireThat(typeof raw === 'string' && raw.trim(), 'Enter a question or a planning request.')
  const text = raw.trim().replace(/\s+/g, ' ')
  requireThat(text.length <= 400, 'Keep your request under 401 characters.')
  const words = tokens(text)
  const events = w.events.filter(e => words.includes(tokens(e.name)) || e.name.toLowerCase().split(' ').some(
    part => part.length > 3 && words.includes(tokens(part))))
  if (/\bwhat(?: s| has)? changed\b|\brecent changes\b/.test(words)) {
    const last = w.history.find(entry => entry.reference ||
      !/^(Plan ready for review|Plan needs attention|Plan rejected|Decision resolved)$/.test(entry.title))
    return { message: last ? `${last.title}. ${last.detail}` : 'There are no published changes yet.' }
  }
  if (/\b(where|which|what|find|show)\b/.test(words) && /\b(seat|seated|sitting|table)\b/.test(words)) {
    const fullNames = w.guests.filter(g => words.includes(tokens(g.name)))
    const matches = fullNames.length ? fullNames : w.guests.filter(g => words.includes(tokens(g.name.split(' ')[0])))
    if (matches.length !== 1) return { message: matches.length ? 'Which guest? Include their full name.' : 'Include the name of a guest in this wedding.' }
    const g = matches[0]
    const lines = (events.length ? events : w.events).filter(e => g.eventIds.includes(e.id)).map(e => {
      const hall = w.halls.find(h => h.id === e.hallId)
      const a = w.assignments.find(a => a.eventId === e.id && a.guestId === g.id)
      return [e.name, hall?.name, a ? `Table ${a.table} · Seat ${a.seat}` : e.seated ? 'Seat pending' : 'Open seating'].join(' · ')
    })
    return { message: `${g.name} — ${lines.join('. ') || 'No invitation to that event'}.` }
  }
  if (/\b(don t|do not|never|cancel|no longer)\b/.test(words)) {
    return { message: 'No changes made. Use the open plan to reject a proposal.' }
  }
  if (!/\b(move|plan|shift|change|book|reserve|seat|replan)\b/.test(words)) {
    return { message: 'Ask where a guest is seated, ask what changed, or name an event and a spending limit.' }
  }
  if (events.length !== 1) {
    return { message: `Which event should I plan? Choose one of ${w.events.map(e => e.name).join(', ')}.` }
  }
  const halls = w.halls.filter(h => words.includes(tokens(h.name)))
  if (halls.length > 1) return { message: 'Name one destination, or ask to compare indoor halls.' }
  const indoor = /\b(indoors?|inside)\b/.test(words)
  if (!halls.length && !indoor && !/\b(seating|seat)\b/.test(words)) {
    return { message: 'Should I move it indoors, or is there a specific hall you prefer?' }
  }
  const amounts = Array.from(text.matchAll(/(?:₹|INR|Rs\.?|up to|below|under|limit(?: of)?|budget(?: of)?|cap(?: of)?)\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k|lakhs?)?\b/gi))
  if (amounts.length !== 1) return { message: 'What is the maximum additional cost? Give one limit, such as ₹50,000.' }
  const [, number, unit] = amounts[0]
  if (!/^(?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.\d{1,2})?$/.test(number)) {
    return { message: 'Please check the amount and enter one limit in rupees.' }
  }
  const scale = !unit ? 1 : unit.toLowerCase() === 'k' ? 1000 : 100000
  const limit = Math.round(Number(number.replaceAll(',', '')) * 100 * scale)
  return { type: 'plan', eventId: events[0].id, hallId: halls[0]?.id, limit, indoor, reason: text }
}

/** The API authenticates and checks role, wedding and expected revision before
 * calling. The returned state is persisted with a compare-and-swap on the row. */
export function apply(w: Wedding, action: Action, external?: PlannerResult): ActionResult {
  requireThat(action && typeof action === 'object', 'Choose an action.')
  switch (action.type) {
    case 'previewSeats':
    case 'approveSeats': return seatReview(w,action)
    case 'travelIncident':
    case 'travelPlan': return planTravel(w,action)
    case 'travelApprove': return approveTravel(w,action)
    case 'travelReject': return rejectTravel(w,action.planId)
    case 'handleTrip': return rejectTravel(w,action.planId,true)
    case 'command': {
      const parsed = parseCommand(w, action.text)
      return 'type' in parsed ? propose(w, parsed, external) : parsed
    }
    case 'plan': return propose(w, action, external)
    case 'approve': return approve(w, action)
    case 'reject': return reject(w, action.proposalId)
    case 'create':
    case 'sample':
      throw new Error('Create a wedding from the wedding switcher.')
    default: return editRecord(w, action)
  }
}
