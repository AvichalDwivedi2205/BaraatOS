// Local, deterministic allocator for environments without the Python planner.
// Greedy preference order with an augmenting-path repair gives a feasible
// matching whenever one exists. Soft objectives are heuristics, not proofs.
import type { Assignment, Guest, Hall, Wedding, WeddingEvent } from '../lib/types'
import { walkDistance } from '../lib/geometry'
import { attendees, checkChair } from './checks'
import { chair, seatId } from './fixtures'
import { requireThat } from './rules'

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
  if (!event.seated) return []
  const guests = attendees(w, event)
  const old = new Map(w.assignments.filter(a => a.eventId === event.id).map(a => [a.guestId, a]))
  const locks = new Map(guests.filter(g => old.get(g.id)?.locked).map(g => [g.id, old.get(g.id)!]))
  const preference = (g: Guest) => g.preference?.hallId === hall.id ? g.preference : undefined
  const stable = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
  guests.sort((a, b) => Number(b.stepFree) - Number(a.stepFree) ||
    stable(familyOf(a), familyOf(b)) || Number(!!preference(b)) - Number(!!preference(a)) ||
    Number(!!b.warm) - Number(!!a.warm) || stable(a.id, b.id))

  const places = Array.from({ length: hall.capacity }, (_, i) => {
    const table = 1 + Math.floor(i / 8), seat = 1 + i % 8
    return { table, seat, id: seatId(event.id, hall.id, table, seat),
      walk: walkDistance(hall, table, seat, false), accessible: walkDistance(hall, table, seat, true) }
  })
  const occupants = new Map<number, Guest>()
  for (const g of guests) {
    const locked = locks.get(g.id)
    if (locked) {
      checkChair(event, hall, g, locked)
      occupants.set((locked.table - 1) * 8 + locked.seat - 1, g)
    }
  }

  function match(g: Guest, visited: Set<number>): boolean {
    const inherited = old.get(g.id), requested = preference(g)
    const excluded = new Set(g.excludedSeats || [])
    const family = familyOf(g)
    const seated = new Map<number, number>()
    const used = new Map<number, number>()
    for (const [index, other] of occupants) {
      const table = places[index].table
      used.set(table, (used.get(table) || 0) + 1)
      if (family === familyOf(other)) seated.set(table, (seated.get(table) || 0) + 1)
    }
    const groupSize = Math.min(8, guests.filter(other => family === familyOf(other)).length)
    let best: number[] | undefined
    let choice = -1
    const occupied: number[] = []
    for (let i = 0; i < places.length; i++) {
      const { id, table, seat, walk, accessible } = places[i]
      const distance = g.stepFree ? accessible : walk
      if (visited.has(i) || !Number.isFinite(distance) || excluded.has(id)) continue
      const other = occupants.get(i)
      if (other) {
        if (!locks.has(other.id)) occupied.push(i)
        continue
      }
      const together = seated.get(table) ?? 0
      const space = Math.min(8, hall.capacity - (table - 1) * 8) - (used.get(table) ?? 0)
      const score = [
        Number(together + space < groupSize), -together, Number(g.warm && draft(seat) || false),
        Number(!!inherited && inherited.table !== table),
        Number(!!requested && (requested.table !== table || requested.seat !== seat)),
        distance, table, seat,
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

  for (const g of guests) {
    requireThat(locks.has(g.id) || match(g, new Set()), 'No complete match for the reachable chairs, locks and exclusions.')
  }
  return Array.from(occupants, ([i, g]) => chair(event, hall, g.id, places[i].table, places[i].seat, w.revision + 1, locks.has(g.id)))
}

export function evaluate(w: Wedding, event: WeddingEvent, hall: Hall, assignments: Assignment[], cost: number) {
  const guests = new Map(w.guests.map(g => [g.id, g]))
  const old = new Map(w.assignments.filter(a => a.eventId === event.id).map(a => [a.guestId, a]))
  const groups = new Map<string, Set<number>>()
  let drafts = 0, changed = 0, metres = 0
  for (const a of assignments) {
    const g = guests.get(a.guestId)!
    const key = familyOf(g)
    const tables = groups.get(key) ?? new Set()
    tables.add(a.table)
    groups.set(key, tables)
    if (g.warm && draft(a.seat)) drafts++
    if (old.has(g.id) && old.get(g.id)!.table !== a.table) changed++
    metres += walkDistance(hall, a.table, a.seat, g.stepFree)
  }
  const splits = Array.from(groups.values()).reduce((total, tables) => total + tables.size - 1, 0)
  const tradeoffs = assignments.length ? [
    splits ? `${splits} family split${splits === 1 ? '' : 's'}` : 'Families together',
    drafts ? `${drafts} warmer-seat requests unmet` : 'Warmth preferences met',
    changed ? `${changed} guests changing tables` : 'No table changes',
    `${Math.round(metres / assignments.length)} m average walk`,
  ] : ['Open seating']
  return { rank: [splits, drafts, changed, Math.round(metres * 100), cost], tradeoffs }
}
