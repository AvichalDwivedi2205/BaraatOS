'use client'

import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import {
  Accessibility,
  ArrowRight,
  Box,
  ChevronDown,
  DoorOpen,
  Footprints,
  LocateFixed,
  Map,
  Minus,
  Plus,
  RotateCcw,
  ScanLine,
  SquareDashedMousePointer,
} from 'lucide-react'
import type { Hall, Assignment } from '../lib/types'
import {
  directions,
  doorKey,
  floorGraph,
  landmarkByQR,
  metres,
  primaryDoor,
  property,
  reachable,
  seatKey,
  shortestPath,
  type Door,
  type Property,
  type Route,
} from '../lib/geometry'
import { FloorMap, VenueMap } from './NavigationMaps'
import type { CameraAction, HallHandle } from './HallScene'
import s from './Navigation.module.css'

type Props = {
  hall: Hall
  assignment?: Assignment
  halls: Hall[]
  stepFree?: boolean
  mode?: 'overview' | 'seat' | 'preview'
  onHall?: (id: string) => void
}
type Layer = 'venue' | 'plan' | 'model'

function Scan({ map, choose }: { map: Property; choose: (id: string) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function decode(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target,
      blob = input.files?.[0]
    input.value = ''
    if (!blob) return
    setBusy(true)
    let bitmap: ImageBitmap | undefined
    try {
      if (blob.size > 15_000_000) throw new Error()
      const { default: jsQR } = await import('jsqr')
      bitmap = await createImageBitmap(blob)
      const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error()
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const code = jsQR(data.data, data.width, data.height)
      if (!code) throw new Error()
      const landmark = landmarkByQR(map, code.data)
      if (!landmark)
        setMessage('This code doesn’t match a landmark at this venue. Choose a starting point above.')
      else {
        choose(landmark.id)
        setMessage('Start set to ' + landmark.name + '.')
      }
    } catch {
      setMessage('We couldn’t read the code. Take a clearer photo or select a starting point.')
    } finally {
      bitmap?.close()
      setBusy(false)
    }
  }
  return (
    <div className={s.scan}>
      <input
        ref={file}
        hidden
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Photo of landmark QR code"
        onChange={decode}
      />
      <button disabled={busy} type="button" onClick={() => file.current?.click()}>
        <ScanLine size={17} aria-hidden />
        {busy ? 'Reading…' : 'Scan QR'}
      </button>
      {message && (
        <p role="status" className={s.hint}>
          {message}
        </p>
      )}
    </div>
  )
}

function Cutaway({
  hall,
  assignment,
  route,
  door,
  fail,
}: {
  hall: Hall
  assignment?: Assignment
  route: Route | null
  door: Door
  fail: () => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const handle = useRef<HallHandle | null>(null)
  const latest = useRef({ hall, assignment, route, fail })
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    latest.current = { hall, assignment, route, fail }
  })
  // The parent keys this island by physical destination. Polls carrying
  // unchanged data must not reset the guest's camera or WebGL context.
  useEffect(() => {
    let live = true
    import('./HallScene')
      .then(({ mountHall }) => {
        if (!live || !viewport.current) return
        handle.current = mountHall(viewport.current, latest.current, () => {
          if (live) latest.current.fail()
        })
        setLoaded(true)
      })
      .catch(() => {
        if (live) latest.current.fail()
      })
    return () => {
      live = false
      handle.current?.dispose()
      handle.current = null
    }
  }, [])
  function act(key: CameraAction) {
    handle.current?.action(key)
  }
  return (
    <>
      <div className={s.viewport} data-ready={loaded}>
        {!loaded && <FloorMap hall={hall} route={route} assignment={assignment} door={door} />}
        <div ref={viewport} className={s.canvas} style={{ visibility: loaded ? 'visible' : 'hidden' }} />
        {loaded && (
          <div className={s.zoom}>
            <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => act('in')}>
              <Plus size={19} />
            </button>
            <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => act('out')}>
              <Minus size={19} />
            </button>
          </div>
        )}
      </div>
      <div className={s.camera}>
        {loaded ? (
          <>
            {assignment && route && (
              <button type="button" className={s.locate} onClick={() => act('seat')}>
                <LocateFixed size={16} aria-hidden />
                My seat
              </button>
            )}
            <button type="button" onClick={() => act('top')}>
              <SquareDashedMousePointer size={16} aria-hidden />
              Top-down
            </button>
            <button type="button" aria-label="Reset view" onClick={() => act('reset')}>
              <RotateCcw size={15} aria-hidden />
              Reset
            </button>
          </>
        ) : (
          <span role="status">Loading the 3D hall · 2D directions are ready</span>
        )}
      </div>
      {loaded && <p className={s.hint}>Drag to orbit, pinch to zoom, or use arrow keys and + / −.</p>}
    </>
  )
}

function Guide({
  route,
  place,
  indoor,
  stepFree,
  from,
}: {
  route: Route | null
  place: string
  indoor: boolean
  stepFree: boolean
  from: string
}) {
  if (!route)
    return (
      <p className={s.help} role="alert">
        No verified route from here. Ask the staffed welcome desk for an escort.
      </p>
    )
  const steps = directions(route, indoor, place)
  return (
    <section className={s.guide} aria-label="Walking directions">
      <div className={s.guideTitle}>
        <h3>Directions</h3>
        <span>
          {stepFree ? <Accessibility size={15} aria-hidden /> : <Footprints size={15} aria-hidden />}
          {metres(route.distance)} ·{' '}
          {route.stairs ? 'Steps' : indoor && !stepFree ? 'Level aisles' : 'Step-free'}
        </span>
      </div>
      <p aria-live="polite" className={s.from}>
        {from} <ArrowRight size={13} aria-label="to" /> {place}
      </p>
      <ol>
        {steps.map((step, i) => (
          <li key={i}>
            <span aria-hidden>{i + 1}</span>
            <div>{step}</div>
          </li>
        ))}
      </ol>
    </section>
  )
}

function RoutePanel({ hall, assignment, halls, mode = 'overview', stepFree = false, onHall }: Props) {
  const preview = mode === 'preview'
  const [layer, setLayer] = useState<Layer>(preview ? 'plan' : mode === 'seat' ? 'model' : 'venue')
  const [door, setDoor] = useState<Door>(primaryDoor(hall))
  const [start, setStart] = useState('drop-off')
  const [destination, setDestination] = useState(doorKey(hall, primaryDoor(hall)))
  const [level, setLevel] = useState(stepFree)
  const [noGL, setNoGL] = useState(false)
  const uid = useId()
  const all = halls.some((h) => h.id === hall.id) ? halls : [hall, ...halls]
  const map = property(all)
  const outside = layer === 'venue'
  const startName = landmarkByQR(map, start)?.name
  const endName = landmarkByQR(map, destination)?.name
  const goal = assignment ? seatKey(assignment.table, assignment.seat) : 'stage'
  const invalid =
    assignment &&
    (assignment.hallId !== hall.id || !reachable(hall, assignment.table, assignment.seat, stepFree))
  const route = invalid ? null : shortestPath(floorGraph(hall), door, goal, level)
  const exterior = shortestPath(map.graph, start, destination, level)
  const target = all.find((h) => doorKey(h, 'east') === destination || doorKey(h, 'west') === destination)
  const seat = assignment ? 'Table ' + assignment.table + ' · Seat ' + assignment.seat : 'Stage'
  const selected = target?.id === hall.id
  function chooseDestination(id: string) {
    setDestination(id)
    if (id === doorKey(hall, 'east')) setDoor('east')
    if (id === doorKey(hall, 'west')) setDoor('west')
  }
  function scan(id: string) {
    setStart(id)
    if (id === doorKey(hall, 'east') || id === doorKey(hall, 'west')) chooseDestination(id)
  }
  function webGLFailed() {
    setNoGL(true)
    setLayer('plan')
  }
  function enter() {
    if (!selected && target && onHall) {
      onHall(target.id)
      return
    }
    setLayer(noGL ? 'plan' : 'model')
  }
  return (
    <div className={s.shell}>
      <div className={s.switcher} role="group" aria-label="Map view">
        {!preview && (
          <button type="button" aria-pressed={outside} onClick={() => setLayer('venue')}>
            <Map size={16} aria-hidden />
            Venue map
          </button>
        )}
        <button type="button" aria-pressed={layer === 'plan'} onClick={() => setLayer('plan')}>
          2D plan
        </button>
        <button
          type="button"
          disabled={noGL}
          aria-pressed={layer === 'model'}
          onClick={() => setLayer('model')}
        >
          <Box size={16} aria-hidden />
          3D hall
        </button>
      </div>
      {outside ? (
        <div className={s.layout}>
          <div className={s.pick}>
            <div className={s.fields}>
              <label className={s.field} htmlFor={uid + '-start'}>
                From
                <span>
                  <select id={uid + '-start'} value={start} onChange={(e) => setStart(e.target.value)}>
                    {map.landmarks.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden size={15} />
                </span>
              </label>
              <Scan map={map} choose={scan} />
              <label className={s.field} htmlFor={uid + '-to'}>
                To
                <span>
                  <select
                    id={uid + '-to'}
                    value={destination}
                    onChange={(e) => chooseDestination(e.target.value)}
                  >
                    {map.landmarks.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden size={15} />
                </span>
              </label>
            </div>
            <p className={s.hint}>Choose your landmark or photograph its QR. No live tracking.</p>
          </div>
          <div className={s.drawing}>
            <div className={s.venueFrame}>
              <VenueMap map={map} destination={destination} route={exterior} select={chooseDestination} />
            </div>
            <p className={s.legend}>
              W · West entrance <span /> E · East entrance
            </p>
          </div>
          <div className={s.turns}>
            <label className={s.level}>
              <input
                type="checkbox"
                checked={level}
                disabled={stepFree}
                onChange={(e) => setLevel(e.target.checked)}
              />
              Step-free route
            </label>
            {target && exterior && (selected || onHall) && (
              <button type="button" className={s.enter} onClick={enter}>
                {selected && assignment ? 'Find my seat' : 'View ' + target.name}{' '}
                <ArrowRight size={17} aria-hidden />
              </button>
            )}
            <Guide
              route={exterior}
              place={endName ?? 'destination'}
              indoor={false}
              stepFree={level}
              from={startName ?? 'Starting point'}
            />
          </div>
        </div>
      ) : (
        <div className={preview ? s.preview : s.layout}>
          {!preview && (
            <div className={s.entry}>
              <DoorOpen size={17} aria-hidden />
              <label htmlFor={uid + '-door'}>From</label>
              <span>
                <select
                  id={uid + '-door'}
                  value={door}
                  aria-label="Hall entrance"
                  onChange={(e) => chooseDestination(doorKey(hall, e.target.value as Door))}
                >
                  <option value="west">West entrance</option>
                  <option value="east">East entrance</option>
                </select>
                <ChevronDown size={16} aria-hidden />
              </span>
            </div>
          )}
          <div className={s.drawing}>
            <div className={s.floorFrame}>
              <div className={s.mapCaption}>
                <span>{hall.name}</span>
                <strong>{assignment ? seat : hall.tables + ' tables'}</strong>
              </div>
              {layer === 'model' && !invalid ? (
                <Cutaway
                  key={door}
                  hall={hall}
                  assignment={assignment}
                  door={door}
                  route={route}
                  fail={webGLFailed}
                />
              ) : (
                <FloorMap
                  hall={hall}
                  assignment={invalid ? undefined : assignment}
                  door={door}
                  route={preview && !assignment ? null : route}
                />
              )}
            </div>
            {noGL && (
              <p role="status" className={s.help}>
                3D unavailable on this device. The 2D plan shows the same route.
              </p>
            )}
          </div>
          {(!preview || assignment) && (
            <Guide
              route={route}
              place={seat}
              indoor
              stepFree={level}
              from={door === 'west' ? 'West entrance' : 'East entrance'}
            />
          )}
        </div>
      )}
    </div>
  )
}

export default function Navigation(props: Props) {
  const { hall, assignment, mode, stepFree } = props
  const revision = [
    mode,
    hall.id,
    hall.name,
    hall.tables,
    hall.capacity,
    hall.accessible,
    hall.entrance,
    assignment?.eventId,
    assignment?.seatId,
    assignment?.table,
    assignment?.seat,
    stepFree,
  ].join('|')
  return <RoutePanel key={revision} {...props} />
}
