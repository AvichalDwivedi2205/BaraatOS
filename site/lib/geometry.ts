// The only coordinate system in the maps. Units are metres. Positive x is
// east, positive z is south, and the stage is at the north end of a hall.
import type { Hall } from './types'

export type Point = { x: number; z: number }
export type Edge = { from: string; to: string; distance: number; stairs?: boolean }
export type Graph = { nodes: Record<string, Point>; edges: Edge[] }
export type Route = { ids: string[]; points: Point[]; distance: number; stairs: boolean }
export type Door = 'west' | 'east'
export type Chair = Point & { angle: number; seat: number; table: number; id: string }
export type Table = Point & { table: number; chairs: Chair[] }
export type Floor = {
  width: number
  depth: number
  doorZ: number
  firstRow: number
  rowPitch: number
  tables: Table[]
  columns: number
  rows: number
  graph: Graph
}

const newGraph = (): Graph => ({ nodes: Object.create(null), edges: [] })
function place(graph: Graph, id: string, x: number, z: number) {
  graph.nodes[id] = { x: +x.toFixed(4), z: +z.toFixed(4) }
  return id
}
function link(graph: Graph, from: string, to: string, stairs = false) {
  const a = graph.nodes[from],
    b = graph.nodes[to]
  const distance = +Math.hypot(a.x - b.x, a.z - b.z).toFixed(4)
  graph.edges.push(stairs ? { from, to, distance, stairs } : { from, to, distance })
}

export const seatKey = (table: number, seat: number) => `seat-${table}-${seat}`
export const primaryDoor = (hall: Hall): Door => (/east/i.test(hall.entrance) ? 'east' : 'west')

// Each table has four paired approaches, one per main aisle. The approach
// to a pair of chairs is a dead end, never a shortcut between aisles.
function makeFloor(count: number, capacity: number): Floor {
  const graph = newGraph()
  const columns = count <= 4 ? 2 : 4,
    rows = Math.max(1, Math.ceil(count / columns))
  const pitch = 5.6,
    rowPitch = 5.6,
    middle = 1.6,
    width = pitch * columns + middle + 2
  const firstRow = 4.6,
    doorZ = firstRow + rows * rowPitch,
    depth = doorZ + 1.3
  const X = (col: number) =>
    1 + col * pitch + (col === columns / 2 ? middle / 2 : col > columns / 2 ? middle : 0)
  const Z = (row: number) => firstRow + row * rowPitch
  const center = (col: number) => 1 + (col + 0.5) * pitch + (col >= columns / 2 ? middle : 0)
  const coord = (col: number, row: number) => `a${col * 2}-${row * 2}`
  const tables: Table[] = []
  for (let row = 0; row <= rows; row++)
    for (let col = 0; col <= columns; col++) {
      const here = place(graph, coord(col, row), X(col), Z(row))
      if (row > 0) {
        const mid = place(graph, coord(col, row - 0.5), X(col), Z(row - 0.5))
        link(graph, coord(col, row - 1), mid)
        link(graph, mid, here)
      }
      if (col > 0) {
        const mid = place(graph, coord(col - 0.5, row), center(col - 1), Z(row))
        link(graph, coord(col - 1, row), mid)
        link(graph, mid, here)
      }
    }
  link(graph, place(graph, 'west', 0, doorZ), coord(0, rows))
  link(graph, place(graph, 'east', width, doorZ), coord(columns, rows))
  link(graph, place(graph, 'stage', width / 2, 3.2), coord(columns / 2, 0))
  for (let i = 0; i < count; i++) {
    const col = i % columns,
      row = Math.floor(i / columns)
    const x = center(col),
      z = Z(row + 0.5),
      table = i + 1
    const chairs: Chair[] = []
    const ring = (j: number) => `r${table}-${j}`
    const joins = [
      coord(col + 0.5, row),
      coord(col + 1, row + 0.5),
      coord(col + 0.5, row + 1),
      coord(col, row + 0.5),
    ]
    for (let j = 0; j < 8; j++) {
      const angle = (j * Math.PI) / 4,
        dx = Math.sin(angle),
        dz = -Math.cos(angle)
      place(graph, ring(j), x + 2.08 * dx, z + 2.08 * dz)
      if (j % 2 === 0) link(graph, ring(j), joins[j / 2])
      else link(graph, ring(j - 1), ring(j))
      if (i * 8 + j < capacity) {
        const id = place(graph, seatKey(table, j + 1), x + 1.29 * dx, z + 1.29 * dz)
        chairs.push({ ...graph.nodes[id], angle, seat: j + 1, table, id })
        link(graph, ring(j), id)
      }
    }
    tables.push({ table, x, z, chairs })
  }
  return { width, depth, doorZ, firstRow, rowPitch, tables, columns, rows, graph }
}

type Tree = { cost: Map<string, number>; previous: Map<string, string> }
function dijkstra(graph: Graph, source: string, stepFree: boolean): Tree {
  const neighbors = new Map<string, [string, number][]>()
  for (const key of Object.keys(graph.nodes)) neighbors.set(key, [])
  for (const edge of graph.edges) {
    if (
      (stepFree && edge.stairs) ||
      !Number.isFinite(edge.distance) ||
      edge.distance <= 0 ||
      !neighbors.has(edge.from) ||
      !neighbors.has(edge.to)
    )
      continue
    neighbors.get(edge.from)!.push([edge.to, edge.distance])
    neighbors.get(edge.to)!.push([edge.from, edge.distance])
  }
  const cost = new Map<string, number>(),
    previous = new Map<string, string>()
  const queue = new Set<string>()
  if (neighbors.has(source)) {
    cost.set(source, 0)
    queue.add(source)
  }
  while (queue.size) {
    let node = '',
      minimum = Infinity
    for (const id of queue)
      if (cost.get(id)! < minimum) {
        node = id
        minimum = cost.get(id)!
      }
    queue.delete(node)
    for (const [other, distance] of neighbors.get(node)!) {
      const next = minimum + distance
      if (next < (cost.get(other) ?? Infinity)) {
        cost.set(other, next)
        previous.set(other, node)
        queue.add(other)
      }
    }
  }
  return { cost, previous }
}
export function shortestPath(graph: Graph, source: string, target: string, stepFree: boolean): Route | null {
  const { cost, previous } = dijkstra(graph, source, stepFree)
  const distance = cost.get(target)
  if (distance === undefined) return null
  const ids = [target]
  while (ids[0] !== source) {
    const parent = previous.get(ids[0])
    if (!parent) return null
    ids.unshift(parent)
  }
  const stairs = graph.edges.some(
    (e) =>
      e.stairs &&
      ids.some((id, i) => (id === e.from && ids[i + 1] === e.to) || (id === e.to && ids[i + 1] === e.from)),
  )
  return { ids, distance: +distance.toFixed(2), points: ids.map((id) => graph.nodes[id]), stairs }
}

// Seat admission is repeatedly evaluated inside the solver. Keep only
// anonymous physical templates and the shortest-path trees for this shape.
const floors = new Map<string, Floor>()
const distances = new WeakMap<Graph, Map<string, Tree>>()
export function floor(hall: Hall): Floor {
  const count = Number.isInteger(hall.tables) ? Math.max(0, Math.min(64, hall.tables)) : 0
  const capacity = Number.isInteger(hall.capacity) ? Math.max(0, Math.min(count * 8, hall.capacity)) : 0
  const key = count + '-' + capacity
  let model = floors.get(key)
  if (!model) {
    model = makeFloor(count, capacity)
    if (floors.size >= 16) floors.delete(floors.keys().next().value!)
    floors.set(key, model)
  }
  return model
}
export function floorGraph(hall: Hall): Graph {
  return floor(hall).graph
}

export function walkDistance(hall: Hall, table: number, seat: number, stepFree = false): number {
  if (
    !Number.isInteger(table) ||
    !Number.isInteger(seat) ||
    table < 1 ||
    seat < 1 ||
    seat > 8 ||
    (stepFree && (!Number.isInteger(hall.accessible) || (table - 1) * 8 + seat > hall.accessible))
  )
    return Infinity
  const graph = floorGraph(hall)
  const trees = distances.get(graph) ?? new Map<string, Tree>()
  distances.set(graph, trees)
  let length = Infinity
  for (const door of ['west', 'east']) {
    const name = door + (stepFree ? 'Level' : '')
    if (!trees.has(name)) trees.set(name, dijkstra(graph, door, stepFree))
    length = Math.min(length, trees.get(name)!.cost.get(seatKey(table, seat)) ?? Infinity)
  }
  return +length.toFixed(2)
}
export function reachable(hall: Hall, table: number, seat: number, stepFree = false): boolean {
  return Number.isFinite(walkDistance(hall, table, seat, stepFree))
}

export type Landmark = { id: string; name: string }
export type Room = Point & { hall: Hall; width: number; depth: number; doorZ: number }
export type Property = {
  rooms: Room[]
  graph: Graph
  landmarks: Landmark[]
  width: number
  depth: number
  arrivalZ: number
  middle: number
}

export const doorKey = (hall: Hall, door: Door) => door + '-' + hall.id

// The two banks of rooms face a shared garden walk. Its accessible ramp
// and stairs are different physical edges. External and interior walks join
// at the exact same door point on the cutaway.
export function property(halls: Hall[]): Property {
  const rooms: Room[] = [],
    graph = newGraph(),
    landmarks: Landmark[] = []
  const span = Math.max(24, ...halls.map((h) => floor(h).width))
  const middle = span + 9,
    width = 2 * middle
  let top = 3,
    previousPath = ''
  for (let i = 0; i < halls.length; i += 2) {
    const pair = halls.slice(i, i + 2)
    const rowDepth = Math.max(...pair.map((h) => floor(h).depth))
    const rowZ = top + rowDepth - 1.3
    const cross = place(graph, 'walk-' + i, middle, rowZ)
    if (previousPath) link(graph, cross, previousPath)
    const shared = place(graph, 'courtyard-' + i, middle, top + rowDepth + 2.8)
    link(graph, cross, shared)
    previousPath = shared
    for (let col = 0; col < pair.length; col++) {
      const hall = pair[col],
        f = floor(hall)
      const x = col === 0 ? middle - 4 - f.width : middle + 4,
        z = rowZ - f.doorZ
      rooms.push({ hall, x, z, width: f.width, depth: f.depth, doorZ: f.doorZ })
      const near: Door = col === 0 ? 'east' : 'west',
        far: Door = col === 0 ? 'west' : 'east'
      for (const d of ['west', 'east'] as const) {
        const id = place(graph, doorKey(hall, d), d === 'west' ? x : x + f.width, rowZ)
        landmarks.push({ id, name: hall.name + ' · ' + (d === 'west' ? 'West' : 'East') + ' entrance' })
      }
      link(graph, cross, doorKey(hall, near))
      const outside = place(graph, 'side-' + (i + col), col === 0 ? x - 2 : x + f.width + 2, rowZ)
      const corner = place(graph, 'bend-' + (i + col), graph.nodes[outside].x, graph.nodes[shared].z)
      link(graph, shared, corner)
      link(graph, corner, outside)
      link(graph, outside, doorKey(hall, far))
    }
    top += rowDepth + 6.4
  }
  const arrivalZ = top + 4,
    depth = arrivalZ + 15
  function mark(id: string, name: string, x: number, z: number) {
    landmarks.push({ id, name })
    return place(graph, id, x, z)
  }
  const welcome = mark('welcome', 'Welcome desk', middle, arrivalZ)
  if (previousPath) link(graph, welcome, previousPath)
  link(graph, welcome, mark('buffet', 'Buffet', middle + 18, arrivalZ))
  link(graph, welcome, mark('washrooms', 'Washrooms', middle - 18, arrivalZ))
  const dropOff = mark('drop-off', 'Drop-off', middle, arrivalZ + 11)
  link(graph, welcome, dropOff, true)
  const topRamp = place(graph, 'ramp-top', middle + 5, arrivalZ + 2.5)
  const bottomRamp = place(graph, 'ramp-bottom', middle + 5, arrivalZ + 9)
  link(graph, welcome, topRamp)
  link(graph, topRamp, bottomRamp)
  link(graph, bottomRamp, dropOff)
  return { rooms, graph, landmarks, width, depth, middle, arrivalZ }
}

// Public marker payloads are exact allowlisted IDs. No URLs, guest IDs,
// coordinates or arbitrary labels are accepted from a QR code.
export function landmarkByQR(map: Property, payload: string): Landmark | undefined {
  return map.landmarks.find((place) => place.id === payload)
}

export type Segment = { start: Point; end: Point; length: number }
export function straightSections(points: Point[]): Segment[] {
  const result: Segment[] = []
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1],
      end = points[i],
      dx = end.x - start.x,
      dz = end.z - start.z
    const previous = result[result.length - 1]
    const length = Math.hypot(dx, dz)
    if (previous) {
      const px = previous.end.x - previous.start.x,
        pz = previous.end.z - previous.start.z
      if (Math.abs(dx * pz - dz * px) < 1e-6 && dx * px + dz * pz > 0) {
        previous.end = end
        previous.length += length
        continue
      }
    }
    result.push({ start, end, length })
  }
  return result
}
export const metres = (value: number) => (Math.round(value * 10) / 10).toLocaleString('en-IN') + ' m'

function bearing({ start, end }: Segment) {
  return Math.round((Math.atan2(end.z - start.z, end.x - start.x) * 4) / Math.PI + 8) % 8
}
export function directions(route: Route, indoor: boolean, finish: string): string[] {
  if (route.points.length === 1) return ['Your selected start and destination are both ' + finish + '.']
  const end = route.ids.findIndex((i) => /^r\d+-/.test(i))
  const section = straightSections(end < 0 ? route.points : route.points.slice(0, end + 1))
  const headings = indoor
    ? [
        'toward the east side',
        'diagonally away from the stage',
        'away from the stage',
        'diagonally away from the stage',
        'toward the west side',
        'diagonally toward the stage',
        'toward the stage',
        'diagonally toward the stage',
      ]
    : ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast']
  const steps: string[] = []
  for (let i = 0; i < section.length; i++) {
    const s = section[i],
      angle = bearing(s)
    const turn = i ? (8 + angle - bearing(section[i - 1])) % 8 : 0
    const action = !i
      ? 'Walk'
      : turn === 0
        ? 'Continue'
        : turn === 1
          ? 'Bear right'
          : turn < 4
            ? 'Turn right'
            : turn === 7
              ? 'Bear left'
              : 'Turn left'
    const target = route.ids[route.points.indexOf(s.end)]
    const path =
      target === 'welcome'
        ? ' to the welcome desk'
        : target === 'ramp-bottom' || target === 'ramp-top'
          ? ' to the ramp landing'
          : ''
    const stair =
      route.stairs && ((target === 'welcome' && route.ids[0] === 'drop-off') || target === 'drop-off')
    const join = action.startsWith('Turn') ? ' and walk ' : action.startsWith('Bear') ? ' for ' : ' '
    steps.push(
      action + join + metres(s.length) + ' ' + headings[angle] + path + (stair ? ' via the steps' : '') + '.',
    )
  }
  if (end >= 0) {
    const spots = route.ids.slice(end, -1).map((id) => Number(id.split('-')[1]) + 1)
    const first = spots[0],
      last = spots[spots.length - 1]
    const around = spots.length > 1 ? (spots[1] === (first % 8) + 1 ? 'clockwise' : 'anticlockwise') : ''
    const side = ['stage', 'north-east', 'east', 'south-east', 'rear', 'south-west', 'west', 'north-west'][
      last - 1
    ]
    const remaining = straightSections(route.points.slice(end)).reduce((n, s) => n + s.length, 0)
    const table = route.ids[end].slice(1).split('-')[0]
    const destination = finish.includes(' · ') ? finish.split(' · ').pop() : finish
    steps.push(
      'At Table ' +
        table +
        ', walk ' +
        metres(remaining) +
        (around ? ' ' + around + ' from Seat ' + first : '') +
        ' to ' +
        destination +
        ' on the ' +
        side +
        ' side.',
    )
  } else if (steps.length)
    steps[steps.length - 1] = steps[steps.length - 1].slice(0, -1) + '. Arrive at ' + finish + '.'
  if (!indoor && route.stairs && !steps.some((t) => t.includes('steps')))
    steps.unshift('This route uses the welcome steps.')
  return steps
}
