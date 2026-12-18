// This entire module, including Three, is fetched only when the 3D view is requested.
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { floor, type Floor, type Point, type Route } from '../lib/geometry'
import type { Assignment, Hall } from '../lib/types'
import styles from './Navigation.module.css'

export type CameraAction = 'in' | 'out' | 'reset' | 'top' | 'seat' | 'left' | 'right' | 'up' | 'down'
export type HallHandle = { action: (key: CameraAction) => void; dispose: () => void }
type Settings = { hall: Hall; assignment?: Assignment; route: Route | null }
const wine = '#78283c',
  rose = '#b46562',
  gold = '#c79b54',
  cream = '#fff0d7',
  wood = '#8f5541',
  leaf = '#57735b'
const pi = Math.PI

function archShape() {
  const s = new T.Shape()
  s.moveTo(-1, 0)
  s.lineTo(-1, 0.6)
  s.bezierCurveTo(-1, 0.75, -0.88, 0.78, -0.77, 0.78)
  s.bezierCurveTo(-0.77, 0.87, -0.61, 0.91, -0.46, 0.91)
  s.bezierCurveTo(-0.24, 0.91, -0.12, 0.97, 0, 1.03)
  s.bezierCurveTo(0.12, 0.97, 0.24, 0.91, 0.46, 0.91)
  s.bezierCurveTo(0.61, 0.91, 0.77, 0.87, 0.77, 0.78)
  s.bezierCurveTo(0.88, 0.78, 1, 0.75, 1, 0.6)
  s.lineTo(1, 0)
  s.closePath()
  return new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 5 })
}

// Repeating objects are grouped by geometry. The renderer submits an entire
// room's chairs in a handful of instanced draws, including the fabric colours.
function buildRoom(scene: T.Scene, f: Floor, settings: Settings) {
  const { hall, assignment, route } = settings
  const { width: w, depth: d, doorZ } = f
  const box = new T.BoxGeometry(),
    tub = new T.CylinderGeometry(0.5, 0.5, 1, 20)
  const rod = new T.CylinderGeometry(0.5, 0.5, 1, 7),
    orb = new T.IcosahedronGeometry(0.5, 1)
  const loop = new T.TorusGeometry(0.46, 0.04, 5, 16)
  const arch = archShape(),
    frieze = new T.CylinderGeometry(0.44, 0.5, 1, 12)
  const batches = new Map<T.BufferGeometry, { m: T.Matrix4; c: T.Color }[]>()
  const dummy = new T.Object3D()
  function piece(
    shape: T.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    ry = 0,
    rx = 0,
    rz = 0,
  ) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(rx, ry, rz, 'YXZ')
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    if (!batches.has(shape)) batches.set(shape, [])
    batches.get(shape)!.push({ m: dummy.matrix.clone(), c: new T.Color(color) })
  }
  function flower(x: number, y: number, z: number, size: number) {
    piece(orb, leaf, x, y, z, size * 1.4, size * 0.85, size)
    for (let i = 0; i < 6; i++) {
      const a = (i * pi) / 3
      piece(
        orb,
        [rose, '#e9a855', wine, '#f9dec2'][i % 4],
        x + Math.cos(a) * size * 0.48,
        y + 0.24 * size,
        z + Math.sin(a) * size * 0.44,
        size * 0.54,
        size * 0.52,
        size * 0.54,
      )
    }
    piece(orb, '#ebbd6c', x, y + size * 0.51, z, size * 0.7, size * 0.53, size * 0.7)
  }
  function planter(x: number, z: number, size: number) {
    piece(frieze, '#ad6c48', x, size * 0.27, z, size * 0.73, size * 0.55, size * 0.73)
    piece(tub, gold, x, size * 0.56, z, size * 0.72, size * 0.08, size * 0.72)
    piece(rod, wood, x, size * 0.79, z, size * 0.14, size * 0.65, size * 0.14)
    piece(orb, '#476952', x, size * 1.28, z, size * 1.21, size * 1.44, size * 1.21)
    piece(orb, '#66865e', x - 0.26 * size, size * 1.58, z - 0.13 * size, size * 0.84, size * 0.8, size * 0.84)
    piece(orb, '#83975f', x + 0.19 * size, size * 1.63, z + 0.16 * size, size * 0.84, size * 0.96, size * 0.84)
  }
  function post(x: number, z: number, height: number, width = 0.32) {
    piece(box, '#edd3ac', x, height / 2, z, width, height, width)
    for (const y of [0.12, height - 0.14]) {
      piece(box, '#d09d61', x, y, z, width * 1.48, 0.24, width * 1.48)
      piece(box, cream, x, y + (y > 0.13 ? -0.15 : 0.15), z, width * 1.28, 0.08, width * 1.28)
    }
    piece(orb, gold, x, height + 0.13, z, width * 0.88, width * 1.05, width * 0.88)
  }
  // Ivory sandstone plinth, inlaid edge, paved or grass floor and aisle rug.
  piece(box, '#ad7f56', w / 2, -0.42, d / 2, w + 0.48, 0.34, d + 0.48)
  piece(box, '#edcf9c', w / 2, -0.25, d / 2, w + 0.64, 0.13, d + 0.64)
  piece(box, hall.indoor ? '#f2dbb8' : '#9fb17f', w / 2, -0.095, d / 2, w + 0.4, 0.19, d + 0.4)
  const nx = Math.ceil(w / 2.25),
    nz = Math.ceil(d / 2.25)
  for (let x = 0; x < nx; x++)
    for (let z = 0; z < nz; z++) {
      const shade = hall.indoor ? ['#f6e6cc', '#f0dec1'] : ['#a6b989', '#a9bd8c']
      piece(
        box,
        shade[(x + z) % 2],
        ((x + 0.5) * w) / nx,
        0.002,
        ((z + 0.5) * d) / nz,
        w / nx - 0.014,
        0.008,
        d / nz - 0.014,
      )
    }
  piece(box, '#d99e84', w / 2, 0.014, d / 2, 1.75, 0.014, d)
  for (const sign of [-1, 1]) {
    piece(box, '#fbe5b1', w / 2 + sign * 0.72, 0.024, d / 2, 0.085, 0.018, d)
    piece(box, '#a86350', w / 2 + sign * 0.82, 0.024, d / 2, 0.043, 0.018, d)
  }
  for (let z = 4; z < d; z += 1.36) piece(box, '#ecc490', w / 2, 0.025, z, 0.42, 0.014, 0.42, pi / 4)
  // Cutaway perimeter. Both entrance gaps line up with graph door nodes.
  for (const x of [0, w]) {
    if (hall.indoor) {
      piece(box, '#ebc598', x, 0.39, (doorZ - 1.2) / 2, 0.21, 0.78, doorZ - 1.2)
      piece(box, '#be8855', x, 0.8, (doorZ - 1.2) / 2, 0.27, 0.085, doorZ - 1.2)
    }
    for (let z = 1; z < doorZ - 2.6; z += 4.7) {
      if (hall.indoor) post(x, z, 1.22, 0.23)
      else planter(x + (x === 0 ? -0.16 : 0.16), z, 1.36)
    }
    post(x, doorZ - 1.22, 1.45, 0.23)
    post(x, doorZ + 1.19, 1.45, 0.23)
    piece(box, '#b87f5a', x, 0.02, doorZ, 0.54, 0.03, 2.4)
  }
  const mid = w / 2,
    L = Math.min(w - 3, 12.4)
  if (hall.indoor) {
    piece(box, '#e7bf8e', mid, 1.95, 0, w, 0.1 + 3.8, 0.24)
    for (let i = 0; i < 7; i++) {
      const x = (w * (i + 0.5)) / 7
      piece(arch, '#f9e2bb', x, 0.34, 0.12, w / 17, 3.12, 0.14)
      piece(arch, '#cc8e6b', x, 0.35, 0.26, w / 20, 2.95, 0.08)
      piece(arch, '#f7dfb3', x, 0.36, 0.34, w / 22.5, 2.78, 0.05)
    }
    piece(box, gold, mid, 3.88, 0, w + 0.22, 0.21, 0.38)
    piece(box, cream, mid, 4.05, 0, w + 0.36, 0.16, 0.53)
  }
  // Raised wedding stage. The apron ends before the stage landmark.
  piece(box, '#bd8559', mid, 0.13, 1.58, L + 0.55, 0.26, 3.12)
  piece(box, cream, mid, 0.28, 1.55, L + 0.29, 0.11, 3.04)
  piece(box, wine, mid, 0.34, 1.58, L - 0.15, 0.06, 2.86)
  for (let i = -2; i <= 2; i++) {
    const x = mid + (i * L) / 5,
      h = i === 0 ? 4.61 : Math.abs(i) === 1 ? 3.97 : 3.48
    piece(arch, gold, x, 0.37, 0.49, L / 9.75, h, 0.15)
    piece(arch, i === 0 ? wine : '#a4474c', x, 0.38, 0.65, L / 10.7, h - 0.21, 0.1)
    if (!i) piece(arch, '#9c3a49', x, 0.4, 0.78, L / 12.3, h - 0.46, 0.08)
    for (let j = -3; j <= 3; j++) {
      const dx = (j * L) / 35
      const drop = 0.53 + 0.33 * (1 - (j / 3) ** 2)
      piece(orb, j % 2 === 0 ? '#f4bc73' : '#f5dfa7', x + dx, h - drop, 1, 0.16, 0.19, 0.15)
    }
    flower(x, 0.67, 1.24, 0.55)
  }
  for (const sign of [-1, 1]) {
    post(mid + sign * L * 0.45, 2.62, 3.07)
    flower(mid + sign * L * 0.45, 3.35, 2.62, 1.14)
    planter(mid + sign * (L / 2 + 0.77), 1.34, 1.25)
    for (let i = 0; i < 4; i++) flower(mid + sign * (1.96 + i * 0.88), 0.57, 2.86, 0.57)
  }
  piece(box, '#b2874a', mid, 0.65, 2.02, 2.96, 0.55, 0.97)
  piece(box, '#fff4de', mid, 0.91, 2.07, 2.83, 0.21, 0.98)
  piece(orb, '#ffebcc', mid, 1.25, 1.62, 2.92, 1.08, 0.42)
  for (const x of [mid - 1.4, mid + 1.4]) piece(orb, '#f2d6ac', x, 1.1, 2.06, 0.32, 0.54, 1.01)
  for (const t of f.tables) {
    const selected = assignment?.table === t.table
    piece(tub, hall.indoor ? '#d0b88f' : '#78895e', t.x, 0.016, t.z, 1.94, 0.02, 1.94)
    piece(frieze, selected ? '#80354a' : '#e5cba7', t.x, 0.41, t.z, 1.74, 0.77, 1.74)
    piece(tub, gold, t.x, 0.8, t.z, 1.78, 0.1, 1.78)
    piece(tub, selected ? '#903149' : cream, t.x, 0.862, t.z, 1.78, 0.055, 1.78)
    piece(tub, gold, t.x, 1.024, t.z, 0.28, 0.31, 0.28)
    flower(t.x, 1.26, t.z, 0.46)
    for (const c of t.chairs) {
      const chosen = selected && assignment?.seat === c.seat
      const a = c.angle,
        dx = Math.sin(a),
        dz = -Math.cos(a)
      const fabric = chosen ? wine : '#f6dfbe',
        frame = chosen ? wine : '#bd884d'
      piece(tub, selected ? '#f2ddbd' : '#e1bd84', t.x + dx * 0.654, 0.906, t.z + dz * 0.654, 0.31, 0.032, 0.31)
      piece(tub, cream, t.x + dx * 0.654, 0.925, t.z + dz * 0.654, 0.245, 0.014, 0.245)
      for (const lateral of [-0.175, 0.175])
        for (const back of [-0.17, 0.17]) {
          const height = back > 0 ? 0.77 : 0.44
          piece(
            rod,
            frame,
            c.x + back * dx - lateral * dz,
            height / 2,
            c.z + back * dz + lateral * dx,
            0.04,
            height,
            0.04,
          )
        }
      piece(tub, frame, c.x, 0.43, c.z, 0.51, 0.075, 0.51)
      piece(tub, fabric, c.x, 0.49, c.z, 0.5, 0.08, 0.5)
      piece(loop, frame, c.x + dx * 0.223, 0.79, c.z + dz * 0.223, 0.52, 0.54, 0.47, -a)
      piece(orb, fabric, c.x + dx * 0.223, 0.79, c.z + dz * 0.223, 0.437, 0.445, 0.07, -a)
    }
  }
  const material = new T.MeshStandardMaterial({ roughness: 0.82, metalness: 0.04 })
  for (const [geometry, items] of batches) {
    const mesh = new T.InstancedMesh(geometry, material, items.length)
    items.forEach(({ m, c }, i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, c)
    })
    mesh.castShadow = true
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  let pulse: T.Mesh | undefined
  if (route && assignment) {
    const white = new T.MeshBasicMaterial({ color: '#fffdf4' }),
      red = new T.MeshBasicMaterial({ color: '#731332' })
    function routeBand(p: Point, q: Point, thickness: number, y: number, mat: T.Material) {
      const length = Math.hypot(q.x - p.x, q.z - p.z)
      const band = new T.Mesh(box, mat)
      band.position.set((p.x + q.x) / 2, y, (p.z + q.z) / 2)
      band.rotation.y = -Math.atan2(q.z - p.z, q.x - p.x)
      band.scale.set(length + 0.014, 0.021, thickness)
      scene.add(band)
      const cap = new T.Mesh(tub, mat)
      cap.position.set(p.x, y, p.z)
      cap.scale.set(thickness, 0.021, thickness)
      scene.add(cap)
    }
    route.points.slice(1).forEach((q, i) => {
      routeBand(route.points[i], q, 0.4, 0.063, white)
      routeBand(route.points[i], q, 0.225, 0.086, red)
    })
    const p = route.points.at(-1)!
    for (const [mat, r1, r2, y] of [
      [white, 0.36, 0.65, 0.086],
      [red, 0.41, 0.575, 0.11],
    ] as const) {
      const ring = new T.Mesh(new T.RingGeometry(r1, r2, 40), mat)
      ring.rotation.x = -pi / 2
      ring.position.set(p.x, y, p.z)
      scene.add(ring)
      if (mat === red) pulse = ring
    }
  }
  return pulse
}

export function mountHall(wrapper: HTMLDivElement, settings: Settings, failed: () => void): HallHandle {
  const { hall, assignment, route } = settings
  const f = floor(hall)
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
  const canvas = renderer.domElement
  canvas.tabIndex = 0
  canvas.setAttribute('role', 'img')
  canvas.setAttribute(
    'aria-label',
    '3D cutaway of ' + hall.name + '. Arrow keys rotate, plus and minus zoom, Home resets.',
  )
  wrapper.appendChild(canvas)
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 250)
  const controls = new OrbitControls(camera, canvas)
  controls.minPolarAngle = 0.006
  controls.maxPolarAngle = 1.29
  controls.minZoom = 0.75
  controls.maxZoom = 7.5
  controls.enableDamping = false
  controls.enablePan = true
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const light = new T.DirectionalLight(0xfff0db, 2.05)
  light.position.set(f.width * 0.5 - 12, 24, f.depth * 0.5 + 9)
  light.target.position.set(f.width / 2, 0, f.depth / 2)
  light.castShadow = true
  light.shadow.mapSize.set(1536, 1536)
  light.shadow.normalBias = 0.023
  light.shadow.bias = -0.00025
  Object.assign(light.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 0.1, far: 80 })
  light.shadow.camera.updateProjectionMatrix()
  const sky = new T.HemisphereLight(0xfff9f1, 0xdad2c8, 1.85)
  scene.add(light, light.target, sky)
  const pulse = buildRoom(scene, f, settings)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const marker = assignment && route ? route.points.at(-1) : undefined
  const center = new T.Vector3(f.width / 2, 0, f.depth / 2)
  const flatness = 0.006,
    angle = -0.25,
    tilt = 0.7
  const labels: { node: HTMLSpanElement; point: T.Vector3; priority: number }[] = []
  function label(value: string, x: number, y: number, z: number, priority = 0) {
    const node = document.createElement('span')
    node.className = priority === 3 ? styles.chairMarker : styles.roomMarker
    node.textContent = value
    node.setAttribute('aria-hidden', 'true')
    wrapper.appendChild(node)
    labels.push({ node, point: new T.Vector3(x, y, z), priority })
  }
  if (marker && assignment) label('Seat ' + assignment.seat, marker.x, 1.05, marker.z, 3)
  label('Stage', f.width / 2, 4.7, 1, 2)
  label('West', 0, 0.48, f.doorZ, 1)
  label('East', f.width, 0.48, f.doorZ, 1)
  label('Aisle', f.width / 2, 0.12, f.firstRow + f.rowPitch, 0)
  let width = 0,
    height = 0,
    stopped = false,
    animation = 0
  let visible = true
  function paint() {
    if (!width || !height || stopped || !visible) return
    renderer.render(scene, camera)
    const occupied: { x: number; y: number }[] = []
    for (const { node, point, priority } of labels) {
      const v = point.clone().project(camera)
      let x = ((v.x + 1) * width) / 2,
        y = ((1 - v.y) * height) / 2
      const hide = x < 0 || x > width || y < 0 || y > height
      x = Math.min(width - 32, Math.max(x, 32))
      y = Math.min(height - 4, Math.max(y, priority === 3 ? 34 : 24))
      if (hide || occupied.some((o) => Math.abs(x - o.x) < 57 && Math.abs(y - o.y) < 33)) {
        node.hidden = true
        continue
      }
      occupied.push({ x, y })
      node.hidden = false
      node.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,-100%)'
    }
  }
  const spherical = new T.Spherical()
  function setPose(position: T.Vector3, yaw: number, pitch: number, zoom: number) {
    controls.target.copy(position)
    camera.position.setFromSpherical(spherical.set(60, pitch, yaw)).add(controls.target)
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    controls.update()
    paint()
  }
  function resize() {
    width = wrapper.clientWidth
    height = wrapper.clientHeight
    if (!width || !height) return
    renderer.setSize(width, height, false)
    const frame = Math.max(f.depth + 6, ((f.width + 7.5) * height) / width)
    camera.left = (-frame * width) / height / 2
    camera.right = -camera.left
    camera.top = frame / 2
    camera.bottom = -frame / 2
    camera.updateProjectionMatrix()
    paint()
  }
  type Flight = {
    from: T.Vector3
    to: T.Vector3
    zoom: number
    endZoom: number
    angle: number
    endAngle: number
    tilt: number
    endTilt: number
    start: number
  }
  let flight: Flight | null = null,
    last = 0
  function tick(now: number) {
    animation = 0
    if (!visible || stopped) return
    if (pulse && !reduced.matches && now - last > 50) {
      pulse.scale.setScalar(1 + 0.12 * Math.sin(now / 310))
      last = now
      if (!flight) paint()
    }
    if (flight) {
      const t = Math.min(1, (now - flight.start) / 760),
        ease = t * t * (3 - 2 * t)
      const value = (a: number, b: number) => a + (b - a) * ease
      const dest = flight.from.clone().lerp(flight.to, ease)
      setPose(
        dest,
        value(flight.angle, flight.endAngle),
        value(flight.tilt, flight.endTilt),
        value(flight.zoom, flight.endZoom),
      )
      if (t === 1) flight = null
    }
    if (flight || (pulse && !reduced.matches)) animation = requestAnimationFrame(tick)
  }
  function restart() {
    if (!animation && !stopped && visible) animation = requestAnimationFrame(tick)
  }
  function cancel() {
    flight = null
  }
  function action(key: CameraAction) {
    cancel()
    const yaw = controls.getAzimuthalAngle(),
      pitch = controls.getPolarAngle()
    let newAngle = yaw,
      newTilt = pitch,
      newZoom = camera.zoom,
      position = controls.target.clone()
    switch (key) {
      case 'in':
        newZoom = Math.min(controls.maxZoom, camera.zoom * 1.34)
        break
      case 'out':
        newZoom = Math.max(controls.minZoom, camera.zoom / 1.34)
        break
      case 'reset':
        position = center
        newAngle = angle
        newTilt = tilt
        newZoom = 1
        break
      case 'top':
        position = center
        newAngle = 0
        newTilt = flatness
        newZoom = 1
        break
      case 'seat':
        if (marker) {
          position = new T.Vector3(marker.x, 0.4, marker.z)
          newAngle = angle
          newTilt = 0.89
          newZoom = 3.8
        }
        break
      case 'left':
        newAngle -= 0.2
        break
      case 'right':
        newAngle += 0.2
        break
      case 'up':
        newTilt = Math.max(flatness, pitch - 0.14)
        break
      case 'down':
        newTilt = Math.min(controls.maxPolarAngle, pitch + 0.14)
        break
    }
    if (!reduced.matches && ['reset', 'top', 'seat'].includes(key)) {
      flight = {
        from: controls.target.clone(),
        to: position,
        zoom: camera.zoom,
        endZoom: newZoom,
        angle: yaw,
        endAngle: newAngle,
        tilt: pitch,
        endTilt: newTilt,
        start: performance.now(),
      }
      restart()
    } else setPose(position, newAngle, newTilt, newZoom)
  }
  function keydown(event: KeyboardEvent) {
    if (event.altKey || event.metaKey || event.ctrlKey) return
    const keys: Record<string, CameraAction> = {
      ArrowLeft: 'left',
      ArrowRight: 'right',
      ArrowDown: 'down',
      ArrowUp: 'up',
      '+': 'in',
      '=': 'in',
      '-': 'out',
      Home: 'reset',
    }
    if (Object.hasOwn(keys, event.key)) {
      event.preventDefault()
      action(keys[event.key])
    }
  }
  function loss(e: Event) {
    e.preventDefault()
    if (!stopped) failed()
  }
  function preference() {
    if (reduced.matches) {
      cancel()
      pulse?.scale.setScalar(1)
      paint()
    } else restart()
  }
  controls.addEventListener('start', cancel)
  controls.addEventListener('change', paint)
  canvas.addEventListener('keydown', keydown)
  canvas.addEventListener('webglcontextlost', loss)
  reduced.addEventListener('change', preference)
  setPose(center, angle, tilt, 1)
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(wrapper)
  const viewport = new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting
    if (visible) {
      paint()
      restart()
    }
  })
  viewport.observe(wrapper)
  restart()
  return {
    action,
    dispose() {
      stopped = true
      cancelAnimationFrame(animation)
      controls.removeEventListener('start', cancel)
      controls.removeEventListener('change', paint)
      canvas.removeEventListener('keydown', keydown)
      canvas.removeEventListener('webglcontextlost', loss)
      reduced.removeEventListener('change', preference)
      observer.disconnect()
      viewport.disconnect()
      controls.dispose()
      const materials = new Set<T.Material>(),
        geometries = new Set<T.BufferGeometry>()
      scene.traverse((o) => {
        if (o instanceof T.Mesh) {
          geometries.add(o.geometry)
          if (Array.isArray(o.material)) o.material.forEach((m) => materials.add(m))
          else materials.add(o.material)
        }
        if (o instanceof T.InstancedMesh) o.dispose()
      })
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      light.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
      labels.forEach((l) => l.node.remove())
    },
  }
}
