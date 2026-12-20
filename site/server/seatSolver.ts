import { floor } from '../lib/geometry'
import type { Assignment, Guest, Hall, SeatRule } from '../lib/types'

// These messages also cross the hosted graph boundary. Identify a rule or
// constraint without copying guest or family names into specialist reports.
export class SeatConflict extends Error {
  constructor(
    message: string,
    readonly exhausted = false,
  ) {
    super(message)
  }
}

function expand(rules: SeatRule[], guests: Guest[]) {
  const present = new Set(guests.map((g) => g.id))
  return rules.map(({ kind, parties, metres = 0 }) => ({
    kind,
    metres,
    groups: parties.map((p) =>
      'guestId' in p
        ? present.has(p.guestId)
          ? [p.guestId]
          : []
        : guests.filter((g) => g.family === p.family).map((g) => g.id),
    ),
  }))
}

// Only cross-party pairs matter. Two members of the same family need not
// sit apart from each other when their family must avoid another family.
function* across(groups: string[][]) {
  for (let i = 0; i < groups.length; i++)
    for (let j = 0; j < i; j++) for (const a of groups[j]) for (const b of groups[i]) yield [a, b] as const
}

function geometry(hall: Hall) {
  const { tables } = floor(hall)
  const distance = (a: number, b: number) => {
    const x = tables[a - 1],
      y = tables[b - 1]
    return Math.hypot(x.x - y.x, x.z - y.z)
  }
  const depth = (table: number) => tables[table - 1].z - tables[0].z
  return { tables, distance, depth }
}

export function relationshipScore(rules: SeatRule[], guests: Guest[], hall: Hall, seats: Assignment[]) {
  const { distance, depth } = geometry(hall)
  const byId = new Map(seats.map((a) => [a.guestId, a.table]))
  const tradeoffs: string[] = []
  let penalty = 0,
    together = 0,
    caregivers = 0,
    front = 0,
    stage = 0
  let closest = Infinity,
    nearby = 0,
    pairs = 0
  for (const { kind, groups } of expand(rules, guests)) {
    const ids = new Set(groups.flat())
    if (kind === 'stage') {
      for (const id of ids) {
        const d = depth(byId.get(id)!)
        penalty += d
        stage++
        if (!d) front++
      }
    } else if (kind === 'nearby' || kind === 'apart') {
      for (const [a, b] of across(groups)) {
        const d = distance(byId.get(a)!, byId.get(b)!)
        if (kind === 'apart') closest = Math.min(closest, d)
        else {
          nearby += d
          pairs++
        }
      }
    } else if (ids.size > 1) {
      if (kind === 'together') together++
      if (kind === 'caregiver') caregivers++
    }
  }
  if (Number.isFinite(closest)) tradeoffs.push(`Kept apart · ${closest.toFixed(1)} m minimum between tables`)
  if (together) tradeoffs.push(`${together} group${together === 1 ? '' : 's'} seated together`)
  if (caregivers) tradeoffs.push(`${caregivers} caregiver pair${caregivers === 1 ? '' : 's'} side by side`)
  if (pairs) tradeoffs.push(`Nearby requests · ${(nearby / pairs).toFixed(1)} m average between tables`)
  if (stage) tradeoffs.push(`Near the stage · ${front} of ${stage} in the front row`)
  return { penalty: Math.round((penalty + nearby) * 100), tradeoffs }
}

type Domain = Map<string, number[]> // guest -> legal zero-based chair indices
type Finish = (tables: Map<string, number>, chairs: Map<string, number>) => Assignment[] | undefined
type Group = {
  ids: string[]
  options: number[]
  apart: Map<Group, number>
  nearby: Map<Group, number>
  stage: number
  table?: number
}

const tableOf = (i: number) => 1 + Math.floor(i / 8)

// Branch on tables only for rule participants. Together and caregiver links
// form transitive groups. Within a table, only adjacent pairs need branching.
// The allocator can still repair every remaining chair by an augmenting path.
export function solveSeats(
  rules: SeatRule[],
  guests: Guest[],
  hall: Hall,
  old: Map<string, Assignment>,
  domains: Domain,
  finish: Finish,
) {
  const { tables, distance, depth } = geometry(hall)
  const expanded = expand(rules, guests)
  const members = new Map<string, Group>()
  const adjacent = new Map<string, Set<string>>()
  function group(id: string) {
    if (!members.has(id))
      members.set(id, {
        ids: [id],
        options: [],
        apart: new Map(),
        nearby: new Map(),
        stage: 0,
      })
    return members.get(id)!
  }
  const link = (a: string, b: string) => {
    if (!adjacent.has(a)) adjacent.set(a, new Set())
    adjacent.get(a)!.add(b)
  }
  for (const { kind, groups } of expanded) {
    if (kind !== 'together' && kind !== 'caregiver') continue
    const ids = [...new Set(groups.flat())]
    if (kind === 'caregiver') {
      if (groups.some((p) => !p.length)) continue
      if (groups.length !== 2 || ids.length !== 2 || groups.some((p) => p.length !== 1))
        throw new SeatConflict('Choose two individual guests for the caregiver pair.')
      link(ids[0], ids[1])
      link(ids[1], ids[0])
    }
    if (ids.length < 2) continue
    const base = group(ids[0])
    for (const id of ids) {
      const other = group(id)
      if (other === base) continue
      base.ids.push(...other.ids)
      for (const guest of other.ids) members.set(guest, base)
    }
    if (base.ids.length > 8)
      throw new SeatConflict(
        `The linked group of ${base.ids.length} cannot sit together at an eight-seat table. Split the group or revise the links.`,
      )
  }
  for (const { kind, groups, metres } of expanded) {
    if (kind === 'stage') for (const id of new Set(groups.flat())) group(id).stage++
    if (kind !== 'apart' && kind !== 'nearby') continue
    // Visit a whole party before its neighbors. Otherwise a large family
    // can fill the first member's table before their companions get a turn.
    if (groups.filter((p) => p.length).length > 1) for (const id of groups.flat()) group(id)
    for (const [a, b] of across(groups)) {
      const x = group(a),
        y = group(b)
      if (kind === 'apart') {
        if (x === y)
          throw new SeatConflict(
            'The same guests must sit together and apart. Review overlapping groups or caregiver links.',
          )
        const minimum = Math.max(metres, x.apart.get(y) ?? 0)
        x.apart.set(y, minimum)
        y.apart.set(x, minimum)
      } else {
        x.nearby.set(y, (x.nearby.get(y) ?? 0) + 1)
        y.nearby.set(x, x.nearby.get(y)!)
      }
    }
  }

  const groups = [...new Set(members.values())]
  const byId = new Map(guests.map((g) => [g.id, g]))
  const free = tables.map((t) => t.chairs.length)
  const inherited = tables.map(() => 0)
  const familyAt = new Map<string, number[]>()
  const participating = new Map<string, number>()
  for (const g of guests) {
    if (g.family && members.has(g.id)) {
      if (!familyAt.has(g.family))
        familyAt.set(
          g.family,
          tables.map(() => 0),
        )
      participating.set(g.family, (participating.get(g.family) ?? 0) + 1)
    }
    const legal = domains.get(g.id)!
    const only = tableOf(legal[0])
    if (!members.has(g.id) && legal.every((i) => tableOf(i) === only)) {
      free[only - 1]--
      continue
    }
    const a = old.get(g.id)
    if (a && a.table <= tables.length) inherited[a.table - 1]++
  }
  for (const g of groups) {
    const legal = g.ids.map((id) => new Set(domains.get(id)!.map(tableOf)))
    g.options = tables
      .map((t) => t.table)
      .filter((t) => free[t - 1] >= g.ids.length && legal.every((set) => set.has(t)))
    if (!g.options.length)
      throw new SeatConflict(
        'No table can seat this group together. Check seat locks, exclusions, step-free routes and group size.',
      )
    for (const id of g.ids) {
      const neighbors = adjacent.get(id)
      if (!neighbors) continue
      g.options = g.options.filter(
        (t) =>
          neighbors.size <= 2 &&
          domains
            .get(id)!
            .some(
              (i) =>
                tableOf(i) === t &&
                [...neighbors].every((other) =>
                  domains.get(other)!.some((j) => tableOf(j) === t && [1, 7].includes(Math.abs(i - j))),
                ),
            ),
      )
      if (!g.options.length)
        throw new SeatConflict(
          'No adjacent chairs work for the caregiver pair. Check their locks, exclusions and step-free routes.',
        )
    }
  }
  for (const g of groups)
    for (const [other, min] of g.apart) {
      if (!g.options.some((t) => other.options.some((u) => t !== u && distance(t, u) + 1e-9 >= min)))
        throw new SeatConflict(
          `No eligible tables are far enough apart${min ? ' (' + min + ' m)' : ''}. Check locks, adjust the distance or choose a larger floor.`,
        )
    }
  groups.sort(
    (a, b) =>
      a.options.length - b.options.length ||
      b.apart.size - a.apart.size ||
      b.ids.length - a.ids.length ||
      b.stage - a.stage,
  )
  const assigned = new Map<string, number>()
  const exact = new Map<string, number>()
  const taken = new Set<number>()
  let branches = 25_000,
    attempts = 64
  const exhausted = () =>
    new SeatConflict(
      'The seating search reached its limit. Retry with the full planner or review the linked groups and locks.',
      true,
    )

  function chooseTable(index: number): Assignment[] | undefined {
    if (--branches < 0) throw exhausted()
    if (index === groups.length) {
      if (--attempts < 0) throw exhausted()
      return finish(assigned, exact)
    }
    const g = groups[index]
    const choices = g.options.flatMap((t) => {
      if (free[t - 1] < g.ids.length) return []
      for (const [other, min] of g.apart) {
        if (other.table && (t === other.table || distance(t, other.table) + 1e-9 < min)) return []
      }
      let penalty = g.stage * depth(t)
      for (const [other, weight] of g.nearby) if (other.table) penalty += weight * distance(t, other.table)
      const keep = g.ids.filter((id) => old.get(id)?.table === t).length
      const family = g.ids.reduce(
        (sum, id) => sum + (familyAt.get(byId.get(id)!.family ?? '')?.[t - 1] ?? 0),
        0,
      )
      const split = Number(
        g.ids.some((id) => {
          const key = byId.get(id)!.family
          return key && free[t - 1] + familyAt.get(key)![t - 1] < Math.min(8, participating.get(key)!)
        }),
      )
      const requested = g.ids.filter((id) => {
        const p = byId.get(id)!.preference
        return p?.hallId === hall.id && p.table === t
      }).length
      const displaced = Math.max(0, inherited[t - 1] + g.ids.length - keep - free[t - 1])
      return [{ t, penalty: Math.round(penalty * 100), keep, requested, family, split, displaced }]
    })
    choices.sort(
      (a, b) =>
        a.penalty - b.penalty ||
        b.keep - a.keep ||
        b.requested - a.requested ||
        a.split - b.split ||
        b.family - a.family ||
        a.displaced - b.displaced ||
        a.t - b.t,
    )
    const pairs = g.ids.filter((id) => adjacent.has(id))
    for (const { t } of choices) {
      g.table = t
      free[t - 1] -= g.ids.length
      for (const id of g.ids) {
        assigned.set(id, t)
        const family = familyAt.get(byId.get(id)!.family ?? '')
        if (family) family[t - 1]++
        const a = old.get(id)
        if (a && a.table <= tables.length) inherited[a.table - 1]--
      }
      const result = pairs.length ? chooseChair(index, pairs, t) : chooseTable(index + 1)
      if (result) return result
      for (const id of g.ids) {
        assigned.delete(id)
        const family = familyAt.get(byId.get(id)!.family ?? '')
        if (family) family[t - 1]--
        const a = old.get(id)
        if (a && a.table <= tables.length) inherited[a.table - 1]++
      }
      free[t - 1] += g.ids.length
      g.table = undefined
    }
  }

  function chooseChair(index: number, remaining: string[], table: number): Assignment[] | undefined {
    if (--branches < 0) throw exhausted()
    if (!remaining.length) return chooseTable(index + 1)
    const choices = remaining
      .map((id) => {
        const neighbors = adjacent.get(id)!
        const options = domains.get(id)!.filter(
          (i) =>
            tableOf(i) === table &&
            !taken.has(i) &&
            [...neighbors].every((other) => {
              const j = exact.get(other)
              return j === undefined || [1, 7].includes(Math.abs(i - j))
            }),
        )
        return { id, options }
      })
      .sort((a, b) => a.options.length - b.options.length)
    const { id, options } = choices[0]
    const guest = byId.get(id)!,
      pref = guest.preference
    const cost = (i: number) => {
      const seat = (i % 8) + 1
      return (
        (guest.warm && (seat === 1 || seat === 8) ? 4 : 0) -
        (pref?.hallId === hall.id && pref.table === table && pref.seat === seat ? 2 : 0) -
        (old.get(id)?.seat === seat ? 1 : 0)
      )
    }
    for (const i of options.sort((a, b) => cost(a) - cost(b))) {
      exact.set(id, i)
      taken.add(i)
      const result = chooseChair(
        index,
        remaining.filter((other) => other !== id),
        table,
      )
      if (result) return result
      exact.delete(id)
      taken.delete(i)
    }
  }

  const result = chooseTable(0)
  if (result) return result
  if (adjacent.size)
    throw new SeatConflict(
      'No adjacent chairs work for the caregiver pair with these rules. Review locks, exclusions and step-free access.',
    )
  throw new SeatConflict(
    'No complete seating plan satisfies the groups and separation rules. Check table sizes, distances, locks and exclusions.',
  )
}
