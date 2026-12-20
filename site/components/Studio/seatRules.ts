// Display helpers for relationship seating. The server parses, solves and
// rechecks every rule. These functions only describe rules and measure a plan
// with the same geometry (table centres, adjacent chairs) so organizers can see
// what each rule means on the floor.
import type { Assignment, Guest, Hall, SeatParty, SeatRule, Wedding } from '@/lib/types'
import { floor, metres } from '@/lib/geometry'

export type SeatKind = SeatRule['kind']
type Seated = Pick<Assignment, 'guestId' | 'table' | 'seat'>

export const distances = [3, 5, 8, 10, 15]
export const tableSize = 8

export const kinds: Record<
  SeatKind,
  { label: string; short: string; hint: string; required: boolean; min: number; max: number; guestsOnly?: boolean }
> = {
  apart: {
    label: 'Keep apart',
    short: 'Apart',
    hint: 'Two guests or families at different tables, at least a set distance between table centres.',
    required: true,
    min: 2,
    max: 2,
  },
  together: {
    label: 'Same table',
    short: 'Together',
    hint: 'Two guests, a family or a group of friends at one table.',
    required: true,
    min: 1,
    max: 8,
  },
  caregiver: {
    label: 'Caregiver beside',
    short: 'Caregiver',
    hint: 'A guest and their caregiver in neighbouring seats.',
    required: true,
    min: 2,
    max: 2,
    guestsOnly: true,
  },
  nearby: {
    label: 'Nearby tables',
    short: 'Nearby',
    hint: 'Prefer neighbouring tables when the plan allows.',
    required: false,
    min: 2,
    max: 6,
  },
  stage: {
    label: 'Near the stage',
    short: 'Stage',
    hint: 'Prefer close family at the front tables.',
    required: false,
    min: 1,
    max: 6,
  },
}

export const partyKey = (p: SeatParty) => ('guestId' in p ? 'g:' + p.guestId : 'f:' + p.family)
export const parseParty = (key: string): SeatParty | undefined =>
  key.startsWith('g:') ? { guestId: key.slice(2) } : key.startsWith('f:') ? { family: key.slice(2) } : undefined
export const sameRule = (a: SeatRule, b: SeatRule) =>
  a.kind === b.kind &&
  (a.metres ?? 0) === (b.metres ?? 0) &&
  a.parties.map(partyKey).sort().join() === b.parties.map(partyKey).sort().join()
export const sameRules = (a: SeatRule[], b: SeatRule[]) =>
  a.length === b.length && a.every((rule, i) => sameRule(rule, b[i]))

const none: SeatRule[] = []
export function savedRules(w: Wedding, eventId: string): SeatRule[] {
  return w.seatRules?.[eventId] ?? none
}

// The planner seats attending guests only.
export function invited(w: Wedding, eventId: string) {
  return w.guests.filter((g) => g.eventIds.includes(eventId) && g.rsvp === 'attending')
}

export function families(w: Wedding, eventId: string) {
  const count = new Map<string, number>()
  for (const g of invited(w, eventId)) if (g.family) count.set(g.family, (count.get(g.family) || 0) + 1)
  return [...count].sort((a, b) => a[0].localeCompare(b[0])).map(([name, size]) => ({ name, size }))
}

export function members(w: Wedding, eventId: string, party: SeatParty): Guest[] {
  const list = invited(w, eventId)
  return 'guestId' in party ? list.filter((g) => g.id === party.guestId) : list.filter((g) => g.family === party.family)
}

export function partyName(w: Wedding, party: SeatParty) {
  if ('family' in party) return party.family + ' family'
  return w.guests.find((g) => g.id === party.guestId)?.name || 'A removed guest'
}

function list(names: string[]) {
  if (names.length < 2) return names.join('')
  return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]
}

// One plain sentence per rule. Rules never carry a reason.
export function ruleText(w: Wedding, rule: SeatRule) {
  const names = rule.parties.map((p) => partyName(w, p))
  switch (rule.kind) {
    case 'apart':
      return 'Keep ' + list(names) + (rule.metres ? ' at least ' + rule.metres + ' m apart' : ' at different tables')
    case 'together':
      return names.length === 1 ? 'Seat the ' + names[0] + ' at one table' : 'Seat ' + list(names) + ' at the same table'
    case 'caregiver':
      return 'Seat ' + (names[0] || 'a guest') + ' beside ' + (names[1] || 'their caregiver')
    case 'nearby':
      return 'Prefer nearby tables for ' + list(names)
    case 'stage':
      return 'Prefer ' + list(names) + ' near the stage'
  }
}

function tableAt(hall: Hall, table: number) {
  return floor(hall).tables[table - 1]
}

export type Check = { state: 'met' | 'missed' | 'open'; detail: string; tables: number[]; span?: [number, number, number, number]; gap?: number }

// Measures a plan for display. Separation is the straight line between
// table centres in metres, the same measure the server verifies.
export function measure(w: Wedding, eventId: string, hall: Hall, assignments: Seated[], rule: SeatRule): Check {
  const seatOf = new Map(assignments.map((a) => [a.guestId, a]))
  const groups = rule.parties.map((p) => members(w, eventId, p).map((g) => seatOf.get(g.id)))
  const missing = groups.flat().filter((a) => !a).length
  const seated = groups.map((g) => g.filter((a): a is Seated => !!a))
  const tables = [...new Set(seated.flat().map((a) => a.table))].sort((a, b) => a - b)
  const people = groups.flat().length
  if (!people) return { state: 'open', detail: 'No matching guests are attending', tables }
  const unseated = missing ? ' · ' + missing + ' not seated' : ''
  if (!seated.flat().length) return { state: 'open', detail: 'Not seated yet', tables }
  switch (rule.kind) {
    case 'apart': {
      const need = rule.metres ?? 0
      let best = Infinity,
        span: Check['span'],
        pair: [number, number] = [0, 0]
      for (const a of seated[0] || [])
        for (const b of seated[1] || []) {
          const p = tableAt(hall, a.table),
            q = tableAt(hall, b.table)
          if (!p || !q) continue
          const d = a.table === b.table ? 0 : Math.hypot(p.x - q.x, p.z - q.z)
          if (d < best) {
            best = d
            span = [p.x, p.z, q.x, q.z]
            pair = a.table < b.table ? [a.table, b.table] : [b.table, a.table]
          }
        }
      if (!Number.isFinite(best)) return { state: 'open', detail: 'Both sides need seats to measure', tables }
      const met = best > 0 && best + 1e-9 >= need
      return {
        state: met ? 'met' : 'missed',
        detail:
          (best === 0
            ? 'Both at Table ' + pair[0] + ' · needs different tables'
            : 'Closest Tables ' + pair[0] + ' and ' + pair[1] + ' · ' + metres(best) + ' apart' + (need ? ' · needs ' + need + ' m' : '')) +
          unseated,
        tables,
        span: best > 0 ? span : undefined,
        gap: best,
      }
    }
    case 'together': {
      const met = tables.length === 1 && !missing
      return {
        state: met ? 'met' : 'missed',
        detail: (tables.length === 1 ? 'All at Table ' + tables[0] : 'Split across Tables ' + list(tables.map(String))) + unseated,
        tables,
      }
    }
    case 'caregiver': {
      const [a, b] = seated.map((g) => g[0])
      if (!a || !b) return { state: 'open', detail: 'Both people need seats', tables }
      const next = a.table === b.table && [1, tableSize - 1].includes(Math.abs(a.seat - b.seat))
      return {
        state: next ? 'met' : 'missed',
        detail: next
          ? 'Table ' + a.table + ' · Seats ' + Math.min(a.seat, b.seat) + ' and ' + Math.max(a.seat, b.seat)
          : a.table === b.table
            ? 'Same table, not neighbouring seats'
            : 'Tables ' + a.table + ' and ' + b.table,
        tables,
      }
    }
    case 'nearby': {
      const centres = tables.map((t) => tableAt(hall, t)).filter(Boolean)
      let far = 0
      for (const p of centres) for (const q of centres) far = Math.max(far, Math.hypot(p.x - q.x, p.z - q.z))
      const close = far <= 8.2
      return {
        state: close ? 'met' : 'open',
        detail: (tables.length === 1 ? 'Table ' + tables[0] : 'Tables ' + list(tables.map(String)) + ' · ' + metres(far) + ' across') + unseated,
        tables,
      }
    }
    case 'stage': {
      const rows = tables.map((t) => Math.floor((t - 1) / floor(hall).columns) + 1)
      const front = Math.max(...rows)
      return {
        state: front <= 1 ? 'met' : 'open',
        detail: (front <= 1 ? 'Front row' : 'Up to row ' + front) + ' · Table' + (tables.length > 1 ? 's ' : ' ') + list(tables.map(String)) + unseated,
        tables,
      }
    }
  }
}

export type Clash = { rules: number[]; text: string }

// Rules that cannot all hold in any hall, found before asking the planner.
export function clashes(w: Wedding, eventId: string, rules: SeatRule[]): Clash[] {
  const ids = (p: SeatParty) => new Set(members(w, eventId, p).map((g) => g.id))
  const found: Clash[] = []
  const overlap = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x))
  rules.forEach((rule, i) => {
    const sets = rule.parties.map(ids)
    for (let a = 0; a < sets.length; a++)
      for (let b = 0; b < a; b++)
        if (overlap(sets[a], sets[b])) {
          const [inner, outer] = sets[a].size <= sets[b].size ? [a, b] : [b, a]
          found.push({
            rules: [i],
            text:
              rule.kind === 'caregiver'
                ? 'Choose two different people for the caregiver pair.'
                : partyName(w, rule.parties[inner]) + ' is already part of ' + partyName(w, rule.parties[outer]) + '. Choose each guest once.',
          })
        }
    if (rule.kind === 'together') {
      const size = new Set(sets.flatMap((s) => [...s])).size
      if (size > tableSize)
        found.push({ rules: [i], text: size + ' guests cannot share one ' + tableSize + '-seat table. Split the group or use nearby tables.' })
    }
  })
  rules.forEach((a, i) => {
    if (a.kind !== 'apart' || a.parties.length !== 2) return
    const [left, right] = a.parties.map(ids)
    rules.forEach((b, j) => {
      if (j === i || !['together', 'caregiver'].includes(b.kind)) return
      const all = new Set(b.parties.flatMap((p) => [...ids(p)]))
      if (overlap(left, all) && overlap(right, all))
        found.push({
          rules: [i, j],
          text:
            ruleText(w, b) + ' puts ' + partyName(w, a.parties[0]) + ' within a table of ' + partyName(w, a.parties[1]) + '. Both rules cannot hold.',
        })
    })
  })
  return found.filter((c, i) => found.findIndex((d) => d.rules.join() === c.rules.join()) === i)
}

export function incomplete(rule: SeatRule) {
  const spec = kinds[rule.kind]
  const keys = rule.parties.map(partyKey)
  return keys.length < spec.min || new Set(keys).size !== keys.length || (rule.kind === 'apart' && rule.metres == null)
}

// Example requests use names from this wedding and only the words the
// server's request parser accepts, so each one previews as written.
export function examples(w: Wedding, eventId: string) {
  const people = invited(w, eventId)
  const fams = families(w, eventId).filter((f) => f.size > 1)
  const anchor = people.find((g) => g.id === 'riya') || people[0]
  const friends = people
    .filter((g) => g !== anchor && g.family !== anchor?.family)
    .filter((g, i, all) => all.findIndex((x) => x.family === g.family) === i)
    .slice(3, 5)
  const elder = people.find((g) => g.stepFree) || people[1]
  const helper = elder && people.find((g) => g !== elder && g.family === elder.family && !g.stepFree)
  const out: string[] = []
  if (fams.length > 3) out.push('Keep the ' + fams[1].name + ' and ' + fams[3].name + ' families at least 8 m apart')
  if (anchor && friends.length === 2)
    out.push('Seat ' + anchor.name + ' with friends ' + friends[0].name + ' and ' + friends[1].name)
  if (elder && helper) out.push('Seat ' + elder.name + ' next to caregiver ' + helper.name)
  if (anchor?.family) out.push('Seat the ' + anchor.family + ' family near the stage')
  if (fams.length > 5) out.push('Seat the ' + fams[4].name + ' family near the ' + fams[5].name + ' family')
  return out
}

// Guests whose table or seat would change if a preview is approved.
export function moved(current: Seated[], next: Seated[]) {
  const before = new Map(current.map((a) => [a.guestId, a.table + ':' + a.seat]))
  return next.filter((a) => before.get(a.guestId) !== a.table + ':' + a.seat).length
}
