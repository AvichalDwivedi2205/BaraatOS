import { z } from 'zod'
import type { Action, Assignment, SeatParty, SeatPreview, SeatRule, Wedding } from '../lib/types'
import { allocate, evaluate } from './allocator'
import { blockers, verifyAssignments } from './checks'
import { advance, log, publishTables } from './proposals'
import { recordById, requireThat, textField } from './rules'

const party = z.union([
  z.object({ guestId: z.string().min(1).max(160) }).strict(),
  z.object({ family: z.string().min(1).max(100) }).strict(),
])
const schema = z
  .array(
    z
      .object({
        kind: z.enum(['apart', 'together', 'nearby', 'stage', 'caregiver']),
        parties: z.array(party).min(1).max(16),
        metres: z.number().min(0).max(100).optional(),
      })
      .strict(),
  )
  .max(32)

function validate(w: Wedding, eventId: string, rules: SeatRule[]) {
  const checked = schema.safeParse(rules)
  requireThat(checked.success, 'Check the rules and distances. Use up to 32 rules and 16 parties per rule.')
  for (const { kind, parties, metres } of checked.data) {
    requireThat(kind === 'apart' || metres === undefined, 'Only separation rules specify a minimum distance.')
    if (kind === 'apart')
      requireThat(parties.length === 2, 'Choose two sides. Use another rule for another pair.')
    if (kind === 'nearby') requireThat(parties.length >= 2, 'Choose two different parties.')
    if (kind === 'caregiver')
      requireThat(
        parties.length === 2 && parties.every((p) => 'guestId' in p),
        'Choose one guest and one caregiver.',
      )
    const seen = new Set<string>()
    for (const p of parties) {
      const group = w.guests.filter((g) => ('guestId' in p ? p.guestId === g.id : p.family === g.family))
      requireThat(
        group.some((g) => g.eventIds.includes(eventId)),
        'Choose guests or families invited to this event.',
      )
      for (const g of group) {
        requireThat(!seen.has(g.id), 'A guest appears on both sides of this rule.')
        seen.add(g.id)
      }
    }
  }
  return checked.data
}

// Resolve only explicit, unambiguous references in the selected event. No
// model, chat archive or audit record receives the free-form request.
export function parseSeatRule(w: Wedding, eventId: string, raw: string): SeatRule {
  let input = textField(raw, 'a seating request', 400).toLowerCase().replace(/\s+/g, ' ')
  requireThat(
    !/\b(?:never|except|unless|not|don.t|avoid|instead|because|hate|dislike|fight|feud)\b/.test(input),
    'Describe the seating arrangement only, for example “Keep the Shah and Rao families apart”.',
  )
  const invited = w.guests.filter((g) => g.eventIds.includes(eventId))
  const aliases = new Map<string, Map<string, SeatParty>>()
  const add = (name: string, p: SeatParty) => {
    const key = name.toLowerCase()
    const choices = aliases.get(key) ?? new Map()
    choices.set(JSON.stringify(p), p)
    aliases.set(key, choices)
  }
  for (const g of invited) {
    add(g.name, { guestId: g.id })
    add(g.name.split(' ')[0], { guestId: g.id })
    if (g.family) {
      add(g.family, { family: g.family })
      add(g.family + 's', { family: g.family })
    }
  }
  const matches: { offset: number; party: SeatParty }[] = []
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Longest name wins, so “Riya Shah” never adds the whole Shah family.
  for (const name of [...aliases.keys()].sort((a, b) => b.length - a.length)) {
    if (!name || !input.includes(name)) continue
    const pattern = new RegExp('(?<![\\p{L}\\p{M}\\p{N}])' + escape(name) + '(?![\\p{L}\\p{M}\\p{N}])', 'gu')
    input = input.replace(pattern, (match, offset) => {
      const choices = [...aliases.get(name)!.values()]
      requireThat(
        choices.length === 1,
        'That name is ambiguous. Use full names or choose the guests directly.',
      )
      matches.push({ offset, party: choices[0] })
      return '@'.repeat(match.length)
    })
  }
  // Preserve guest and caregiver order when their names have different lengths.
  const parties = matches.sort((a, b) => a.offset - b.offset).map(({ party }) => party)
  const distance = input.match(/(?<![.,])\b(\d+(?:\.\d+)?)\s*(?:m|metres?|meters?)\b/)
  if (distance) input = input.replace(distance[0], ' ')
  const kinds: SeatRule['kind'][] = []
  if (/\b(apart|separate|separated|away|distance|different tables)\b/.test(input)) kinds.push('apart')
  if (/\b(caregiver|carer|adjacent|beside|next to)\b/.test(input)) kinds.push('caregiver')
  if (/\b(stage|front row)\b/.test(input)) kinds.push('stage')
  if (/\b(together|same table|with)\b/.test(input) && !kinds.includes('caregiver')) kinds.push('together')
  if (/\b(nearby|near|close|neighbouring|neighboring)\b/.test(input) && !kinds.includes('stage'))
    kinds.push('nearby')
  const rest = input
    .replace(
      /\b(please|can|you|i|want|would|like|keep|put|seat|sit|place|have|make|sure|prefer|bring|move|the|these|for|their|her|his|our|my|a|an|and|family|families|friends?|group|at|least|of|by|apart|separate|separated|away|distance|from|different|tables?|caregiver|carer|adjacent|beside|next|to|stage|front|row|in|on|together|same|with|nearby|near|close|neighbouring|neighboring|each|other)\b/g,
      '',
    )
    .replace(/[@\s,.&?!]/g, '')
  requireThat(
    !rest && kinds.length === 1 && (!distance || kinds[0] === 'apart'),
    'Use one rule and exact names, such as “Keep the Shah and Rao families 8 metres apart”.',
  )
  return validate(w, eventId, [
    { kind: kinds[0], parties, ...(kinds[0] === 'apart' ? { metres: Number(distance?.[1] ?? 0) } : {}) },
  ])[0]
}

type Request = Extract<Action, { type: 'previewSeats' | 'approveSeats' }>
function preview(w: Wedding, action: Request): SeatPreview {
  const event = recordById(w.events, action.eventId, 'event')
  const hall = recordById(w.halls, event.hallId, 'hall')
  requireThat(event.seated && !event.venuePending, 'Choose a seated event with a confirmed hall.')
  const rules = validate(w, event.id, action.rules)
  if (action.type === 'previewSeats' && action.text) {
    requireThat(rules.length < 32, 'Review the existing rules before adding another.')
    rules.push(parseSeatRule(w, event.id, action.text))
  }
  const draft = { ...w, seatRules: { ...w.seatRules, [event.id]: rules } }
  const revision = w.revision
  try {
    const reasons = blockers(draft, event, hall, false, 0)
    requireThat(!reasons.length, reasons.join(' '))
    const assignments = allocate(draft, event, hall)
    verifyAssignments(draft, event, hall, assignments)
    const { tradeoffs } = evaluate(draft, event, hall, assignments, 0)
    return { rules, assignments, tradeoffs, revision }
  } catch (e) {
    return {
      rules,
      revision,
      assignments: [],
      tradeoffs: [],
      conflict: e instanceof Error ? e.message : 'Could not verify every seat.',
    }
  }
}

function sameSeats(expected: Assignment[], submitted: Assignment[]) {
  if (!Array.isArray(submitted) || expected.length !== submitted.length) return false
  const byGuest = new Map(submitted.map((a) => [a?.guestId, a]))
  return expected.every((a) => {
    const b = byGuest.get(a.guestId)
    return (
      b &&
      a.seatId === b.seatId &&
      a.revision === b.revision &&
      a.locked === b.locked &&
      a.seat === b.seat &&
      a.table === b.table &&
      a.hallId === b.hallId &&
      a.eventId === b.eventId
    )
  })
}

export function seatReview(w: Wedding, action: Request) {
  const plan = preview(w, action)
  if (action.type === 'previewSeats') return { seatPreview: plan }
  requireThat(!plan.conflict, plan.conflict || 'Review the conflicts.')
  requireThat(
    action.revision === w.revision && sameSeats(plan.assignments, action.assignments),
    'The seats changed. Preview the latest plan before approving.',
  )
  const id = action.eventId
  w.seatRules = { ...w.seatRules, [id]: plan.rules }
  w.assignments = w.assignments.filter((a) => a.eventId !== id).concat(plan.assignments)
  publishTables(w, id)
  advance(w)
  log(w, 'Seating approved', plan.assignments.length + ' seats verified. No additional cost.', {
    eventId: id,
    evidence: plan.tradeoffs,
  })
  return { message: 'Seating approved. Invitations updated.' }
}
