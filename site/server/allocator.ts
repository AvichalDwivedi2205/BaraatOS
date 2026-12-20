// Local deterministic allocator. The table search is bounded, and each
// candidate gets an augmenting-path check for a complete chair matching.
import type { Assignment, Guest, Hall, Wedding, WeddingEvent } from '../lib/types'
import { walkDistance } from '../lib/geometry'
import { attendees, checkChair } from './checks'
import { chair, seatId } from './fixtures'
import { relationshipScore, SeatConflict, solveSeats } from './seatSolver'

export function order(left: number[], right: number[]) {
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return left[i] - right[i]
  }
  return 0
}

function familyOf(g: Guest) {
  return g.family ? 'family:' + g.family : 'solo:' + g.id
}

const draft = (seat: number) => seat === 1 || seat === 8

export function allocate(w: Wedding, event: WeddingEvent, hall: Hall): Assignment[] {
  const guests = attendees(w, event).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const old = new Map(w.assignments.filter(a => a.eventId === event.id).map(a => [a.guestId, a]))
  const locks = new Set<string>()
  for (const a of old.values()) if (a.locked) {
    const guest = guests.find(g => g.id === a.guestId)
    if (!guest || !event.seated || a.hallId !== hall.id || locks.has(a.seatId))
      throw new SeatConflict(`Release or correct the lock at Table ${a.table}, Seat ${a.seat} before replanning.`)
    checkChair(event, hall, guest, a)
    locks.add(a.seatId)
  }
  if (!event.seated) return []
  const preference = (g: Guest) => g.preference?.hallId === hall.id ? g.preference : undefined
  const stable = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
  const places = Array.from({ length: Math.min(hall.capacity, hall.tables * 8) }, (_, i) => {
    const table = 1 + Math.floor(i / 8), seat = 1 + i % 8
    return { table, seat, id: seatId(event.id, hall.id, table, seat),
      walk: walkDistance(hall, table, seat, false), accessible: walkDistance(hall, table, seat, true) }
  })
  const domains = new Map<string, number[]>()
  const sizes = new Map<string, number>()
  for (const g of guests) {
    const excluded = new Set(g.excludedSeats)
    const original = old.get(g.id)
    const allowed = places.flatMap(({ id, accessible, walk }, i) => {
      if (original?.locked) return original.seatId === id ? [i] : []
      return !locks.has(id) && !excluded.has(id) && Number.isFinite(g.stepFree ? accessible : walk) ? [i] : []
    })
    if (!allowed.length) throw new SeatConflict('No reachable chair remains for a guest. Review locks, exclusions and step-free routes.')
    domains.set(g.id, allowed)
    sizes.set(familyOf(g), (sizes.get(familyOf(g)) ?? 0) + 1)
  }

  function fill(tables: Map<string, number>, chairs: Map<string, number>) {
    const occupants = new Map<number, Guest>()
    const options = new Map<string, number[]>()
    const inherited = new Set<number>()
    for (const g of guests) {
      const table = tables.get(g.id), fixed = chairs.get(g.id)
      const domain = domains.get(g.id)!
      const legal = fixed !== undefined ? [fixed] : table ? domain.filter(i => places[i].table === table) : domain
      if (!legal.length) return
      options.set(g.id, legal)
      const a = old.get(g.id)
      if (a && legal.includes((a.table - 1) * 8 + a.seat - 1)) inherited.add((a.table - 1) * 8 + a.seat - 1)
    }
    const ordered = [...guests].sort((a, b) =>
      Number(options.get(b.id)!.length === 1) - Number(options.get(a.id)!.length === 1) ||
      Number(tables.has(b.id)) - Number(tables.has(a.id)) ||
      Number(b.stepFree) - Number(a.stepFree) || Number(old.has(b.id)) - Number(old.has(a.id)) ||
      stable(familyOf(a), familyOf(b)) || Number(!!preference(b)) - Number(!!preference(a)) ||
      Number(!!b.warm) - Number(!!a.warm) || stable(a.id, b.id))

    function match(g: Guest, visited: Set<number>): boolean {
      const original = old.get(g.id), requested = preference(g)
      const family = familyOf(g)
      const seated = new Map<number, number>()
      const used = new Map<number, number>()
      for (const [index, other] of occupants) {
        const table = places[index].table
        used.set(table, (used.get(table) || 0) + 1)
        if (family === familyOf(other)) seated.set(table, (seated.get(table) || 0) + 1)
      }
      const groupSize = Math.min(8, sizes.get(family)!)
      let best: number[] | undefined
      let choice = -1
      const occupied: number[] = []
      for (const i of options.get(g.id)!) {
        if (visited.has(i)) continue
        const { table, seat, walk, accessible } = places[i]
        const other = occupants.get(i)
        if (other) {
          if (options.get(other.id)!.length > 1) occupied.push(i)
          continue
        }
        const together = seated.get(table) ?? 0
        const space = Math.min(8, hall.capacity - (table - 1) * 8) - (used.get(table) ?? 0)
        const score = [
          Number(!!original && original.table !== table),
          Number(!!g.warm && draft(seat)),
          Number(!!requested && (requested.table !== table || requested.seat !== seat)),
          Number(inherited.has(i) && (original?.table !== table || original?.seat !== seat)),
          Number(together + space < groupSize), -together, Number(!!original && original.seat !== seat),
          g.stepFree ? accessible : walk, table, seat,
        ]
        if (!best || order(score, best) < 0) {
          best = score
          choice = i
        }
      }
      if (choice >= 0) {
        occupants.set(choice, g)
        return true
      }
      // Only move earlier occupants if this guest cannot take a free chair.
      for (const i of occupied) {
        if (visited.has(i)) continue
        visited.add(i)
        if (match(occupants.get(i)!, visited)) {
          occupants.set(i, g)
          return true
        }
      }
      return false
    }

    for (const g of ordered) if (!match(g, new Set())) return
    return Array.from(occupants, ([i, g]) =>
      chair(event, hall, g.id, places[i].table, places[i].seat, w.revision + 1, !!old.get(g.id)?.locked))
  }
  const rules = w.seatRules?.[event.id] ?? []
  if (rules.length) return solveSeats(rules, guests, hall, old, domains, fill)
  const result = fill(new Map(), new Map())
  if (!result) throw new SeatConflict('No complete match for the reachable chairs, locks and exclusions. Review access or choose a larger floor.')
  return result
}

export function evaluate(w: Wedding, event: WeddingEvent, hall: Hall, assignments: Assignment[], cost: number) {
  const guests = new Map(w.guests.map(g => [g.id, g]))
  const old = new Map(w.assignments.filter(a => a.eventId === event.id).map(a => [a.guestId, a]))
  const groups = new Map<string, Set<number>>()
  let drafts = 0, changed = 0, chairs = 0, missed = 0, metres = 0
  for (const a of assignments) {
    const g = guests.get(a.guestId)!
    const key = familyOf(g)
    const tables = groups.get(key) ?? new Set()
    tables.add(a.table)
    groups.set(key, tables)
    if (g.warm && draft(a.seat)) drafts++
    const previous = old.get(g.id)
    if (previous && previous.table !== a.table) changed++
    if (previous && previous.seat !== a.seat) chairs++
    if (g.preference?.hallId === hall.id && (g.preference.table !== a.table || g.preference.seat !== a.seat)) missed++
    metres += walkDistance(hall, a.table, a.seat, g.stepFree)
  }
  const splits = Array.from(groups.values()).reduce((total, tables) => total + tables.size - 1, 0)
  const relationships = relationshipScore(w.seatRules?.[event.id] ?? [], assignments.map(a => guests.get(a.guestId)!), hall, assignments)
  const tradeoffs = assignments.length ? [
    ...relationships.tradeoffs,
    splits ? `${splits} family split${splits === 1 ? '' : 's'}` : 'Families together',
    drafts ? `${drafts} warmer-seat requests unmet` : 'Warmth preferences met',
    changed ? `${changed} guests changing tables` : 'No table changes',
    ...(chairs ? [`${chairs} seat numbers changed`] : []),
    ...(missed ? [`${missed} preferred chairs unavailable`] : []),
    `${Math.round(metres / assignments.length)} m average walk`,
  ] : ['Open seating']
  return { rank: [relationships.penalty, splits, drafts, changed, missed, chairs, Math.round(metres * 100), cost], tradeoffs }
}
