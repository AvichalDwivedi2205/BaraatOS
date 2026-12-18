import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  directions,
  doorKey,
  floor,
  floorGraph,
  landmarkByQR,
  property,
  reachable,
  seatKey,
  shortestPath,
  straightSections,
  walkDistance,
} from '../lib/geometry'
import type { Hall } from '../lib/types'

const amber: Hall = {
  id: 'amber',
  name: 'Amber Hall',
  capacity: 128,
  tables: 16,
  cost: 3800000,
  accessible: 8,
  available: true,
  indoor: true,
  entrance: 'West entrance',
}
const lawn: Hall = { ...amber, id: 'lawn', name: 'Garden Lawn', indoor: false, capacity: 144, tables: 18 }
const lotus: Hall = { ...amber, id: 'lotus', name: 'Lotus Hall' }
const chosen = seatKey(12, 4)
test('Both entrances reach the exact same preferred Amber chair along measured aisle edges', () => {
  const graph = floorGraph(amber),
    model = floor(amber)
  const chair = model.tables[11].chairs[3]
  const lengths: number[] = []
  for (const door of ['east', 'west']) {
    const route = shortestPath(graph, door, chosen, false)
    assert.ok(route)
    assert.equal(route.ids[0], door)
    assert.deepEqual(route.points.at(-1), { x: chair.x, z: chair.z })
    assert.equal(route.ids.at(-1), chosen)
    assert.equal(route.ids.at(-2), 'r12-3')
    assert.ok(route.ids.filter((id) => id.startsWith('r')).every((id) => id.startsWith('r12-')))
    assert.equal(route.stairs, false)
    assert.match(directions(route, true, 'Table 12 · Seat 4').at(-1)!, /Table 12.*Seat 4/)
    const sum = straightSections(route.points).reduce((a, s) => a + s.length, 0)
    assert.ok(Math.abs(sum - route.distance) < 0.01)
    lengths.push(route.distance)
  }
  assert.notEqual(lengths[0], lengths[1])
  assert.equal(walkDistance(amber, 12, 4, false), Math.min(...lengths))
})
test('Walkable edges stay clear of furniture, with no chair as an intermediate point', () => {
  for (const hall of [lawn, amber, { ...lotus, capacity: 17, tables: 3 }]) {
    const model = floor(hall)
    assert.equal(model.tables.flatMap((t) => t.chairs).length, hall.capacity)
    const graph = model.graph
    const degree = new Map<string, number>()
    for (const edge of graph.edges) {
      const a = graph.nodes[edge.from],
        b = graph.nodes[edge.to]
      for (const id of [edge.from, edge.to]) degree.set(id, (degree.get(id) ?? 0) + 1)
      for (const t of model.tables) {
        const dx = b.x - a.x,
          dz = b.z - a.z
        const u = Math.max(0, Math.min(1, ((t.x - a.x) * dx + (t.z - a.z) * dz) / (dx * dx + dz * dz)))
        assert.ok(Math.hypot(t.x - (a.x + dx * u), t.z - (a.z + dz * u)) > 1.22)
      }
    }
    for (const c of model.tables.flatMap((t) => t.chairs)) assert.equal(degree.get(c.id), 1)
  }
})
test('Disconnected chair, malformed goal, missing capacity or excessive accessibility request fails closed', () => {
  const graph = structuredClone(floorGraph(amber))
  graph.edges = graph.edges.filter((e) => e.to !== chosen)
  assert.equal(shortestPath(graph, 'west', chosen, false), null)
  assert.equal(shortestPath(graph, 'bogus', chosen, false), null)
  assert.equal(shortestPath(graph, 'west', '__proto__', false), null)
  assert.equal(reachable(amber, 1, 0, false), false)
  assert.equal(reachable(amber, 17, 1, false), false)
  assert.equal(reachable({ ...amber, capacity: 124 }, 16, 5, false), false)
  assert.equal(reachable({ ...amber, accessible: NaN }, 1, 1, true), false)
  for (let n = 1; n <= 128; n++) {
    const t = Math.ceil(n / 8),
      s = ((n - 1) % 8) + 1
    assert.ok(reachable(amber, t, s, false))
    assert.equal(reachable(amber, t, s, true), n <= 8)
  }
})
test('Step-free approach excludes the welcome steps. Exterior and interior legs join on the same coordinates', () => {
  const site = property([lawn, amber, lotus])
  for (const hall of [lawn, amber, lotus])
    for (const door of ['west', 'east'] as const) {
      const id = doorKey(hall, door)
      const stairs = shortestPath(site.graph, 'drop-off', id, false)
      const ramp = shortestPath(site.graph, 'drop-off', id, true)
      assert.ok(stairs && ramp)
      assert.ok(stairs.stairs && !ramp.stairs)
      assert.ok(stairs.distance < ramp.distance)
      assert.ok(ramp.ids.includes('ramp-top'))
      const room = site.rooms.find((r) => r.hall.id === hall.id)!
      const point = floorGraph(hall).nodes[door]
      assert.ok(Math.abs(room.x + point.x - ramp.points.at(-1)!.x) < 0.0001)
      assert.ok(Math.abs(room.z + point.z - ramp.points.at(-1)!.z) < 0.0001)
    }
  for (const id of ['washrooms', 'buffet', 'welcome', 'west-amber', 'east-lotus'])
    assert.equal(landmarkByQR(site, id)?.id, id)
  for (const id of ['east-other', 'west-amber?guest=riya', 'https://example.com', '__proto__'])
    assert.equal(landmarkByQR(site, id), undefined)
})

test('Changing a reception destination leaves the site, ceremony and dropped-off guest’s start fixed', () => {
  const all = [
    lawn,
    amber,
    { ...amber, id: 'pearl', tables: 12, capacity: 96 },
    { ...amber, id: 'palace', tables: 20, capacity: 160 },
    lotus,
  ]
  function walk(halls: Hall[], reception: Hall) {
    const map = property(halls)
    const ceremony = shortestPath(map.graph, 'drop-off', doorKey(lotus, 'east'), false)
    const receptionLeg = shortestPath(
      map.graph,
      'drop-off',
      doorKey(reception, reception === lawn ? 'east' : 'west'),
      false,
    )
    assert.ok(ceremony && receptionLeg)
    return { map, ceremony, receptionLeg }
  }
  const before = walk(all, lawn)
  const after = walk(
    all.map((h) => ({ ...h, available: h.id !== 'amber', cost: 0 })),
    amber,
  )
  assert.deepEqual(before.map.graph, after.map.graph)
  assert.deepEqual(before.ceremony, after.ceremony)
  assert.deepEqual(before.receptionLeg.points[0], after.receptionLeg.points[0])
  assert.notDeepEqual(before.receptionLeg.points.at(-1), after.receptionLeg.points.at(-1))
})
