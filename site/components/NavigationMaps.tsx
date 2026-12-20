import { useId } from 'react'
import type { Assignment, Hall } from '../lib/types'
import { doorKey, floor, type Door, type Point, type Property, type Route } from '../lib/geometry'
import styles from './Navigation.module.css'

const wine = 'var(--brand)',
  ink = 'var(--ink)',
  gold = 'var(--cartGold, #c9a56d)',
  paper = 'var(--surface)',
  sage = '#d7e2cb'

function Path({ points, weight }: { points: Point[]; weight: number }) {
  const list = points.map((p) => p.x + ',' + p.z).join(' ')
  const a = points[0]
  return (
    <g strokeLinejoin="round" strokeLinecap="round" fill="none">
      <polyline stroke={paper} strokeWidth={weight * 2.3} points={list} />
      <polyline stroke={wine} strokeWidth={weight} points={list} />
      {points.map((p, i) => {
        const next = points[i + 1]
        if (!next || Math.hypot(next.x - p.x, next.z - p.z) < weight * 5) return null
        return (
          <path
            key={i}
            transform={`translate(${(p.x + next.x) / 2} ${(p.z + next.z) / 2}) rotate(${(Math.atan2(next.z - p.z, next.x - p.x) * 180) / Math.PI}) scale(${weight})`}
            stroke={wine}
            strokeWidth=".95"
            d="M-1 -1 L0 0 L-1 1"
          />
        )
      })}
      <circle cx={a.x} cy={a.z} r={weight * 1.5} fill={paper} stroke={wine} strokeWidth={weight * 0.6} />
      <circle cx={a.x} cy={a.z} r={weight * 0.65} fill={wine} />
    </g>
  )
}

function Tree({ x, z, r = 1.3 }: { x: number; z: number; r?: number }) {
  return (
    <g transform={`translate(${x} ${z}) scale(${r})`}>
      <circle r="1.1" fill="#d1d5bd" />
      <circle cy="-.23" r=".97" fill="#a3b699" stroke="#73876b" strokeWidth=".09" />
      <path
        d="M0 .6V-.98M0 0L-.56-.52M0 .28L.6-.25M0-.35L.38-.7"
        stroke="#697958"
        fill="none"
        strokeWidth=".095"
        strokeLinecap="round"
      />
    </g>
  )
}

function Marquee({ x, z, width, height }: { x: number; z: number; width: number; height: number }) {
  return (
    <g transform={`translate(${x} ${z}) scale(${width} ${height})`}>
      <path
        fill={wine}
        d="M0 1V.3Q0 .16 .055 .16H.31C.445 .16 .45 .01 .5 .01S.555 .16 .69 .16H.945Q1 .16 1 .3V1Z"
      />
      <path
        stroke={gold}
        strokeWidth=".015"
        fill="none"
        d="M.022 .92V.32Q.022 .24 .058 .24H.31C.445 .24 .45 .09 .5 .09S.555 .24 .69 .24H.942Q.978 .24 .978 .32V.92Z"
      />
    </g>
  )
}

type VenueMapProps = {
  map: Property
  destination: string
  route: Route | null
  select: (id: string) => void
}
export function VenueMap({ map, destination, route, select }: VenueMapProps) {
  const { width, depth, middle, arrivalZ, rooms, graph } = map
  const pattern = useId().replace(/[^A-Za-z0-9]/g, '')
  const boxWidth = width + 4,
    boxDepth = depth + 6
  return (
    <div className={styles.venueDrawing} style={{ aspectRatio: boxWidth + '/' + boxDepth }}>
      <svg
        role="img"
        aria-label="Venue plan. North is up. W and E mark west and east entrances."
        className={styles.svg}
        viewBox={`-2 -3 ${boxWidth} ${boxDepth}`}
        textAnchor="middle"
        fill={ink}
      >
        <defs>
          <pattern id={pattern} patternUnits="userSpaceOnUse" width="2.5" height="2.5">
            <path d="M.2 1.25H2.3M1.25 .2V2.3" stroke="#c3b69b" strokeOpacity=".3" strokeWidth=".1" />
          </pattern>
        </defs>
        <rect width={boxWidth} height={boxDepth} x="-2" y="-3" fill="var(--mapGround,#ebebde)" />
        <rect width={boxWidth} height={boxDepth} x="-2" y="-3" fill={`url(#${pattern})`} />
        {graph.edges.map((e, i) => {
          const a = graph.nodes[e.from],
            b = graph.nodes[e.to]
          return (
            <line
              key={i}
              stroke="#fffdf6"
              strokeWidth="3"
              strokeLinecap="round"
              x1={a.x}
              y1={a.z}
              x2={b.x}
              y2={b.z}
            />
          )
        })}
        {[1, 2, 3, 4].map((i) => (
          <path key={i} d={`M${middle - 1.4} ${arrivalZ + 3 + i}h2.8`} stroke="#b5a78d" strokeWidth=".34" />
        ))}
        {rooms.map(({ x, z, width: w, depth: d, hall }) => {
          const selected = destination === doorKey(hall, 'west') || destination === doorKey(hall, 'east')
          return (
            <g key={hall.id} transform={`translate(${x} ${z})`}>
              <rect
                width={w}
                height={d}
                fill={hall.indoor ? (selected ? 'var(--tint)' : 'var(--surface)') : sage}
                stroke={selected ? wine : '#afa385'}
                strokeWidth={selected ? 0.53 : 0.25}
                rx="1"
              />
              <rect
                x=".75"
                y=".75"
                width={w - 1.5}
                height={d - 1.5}
                stroke="#c4a979"
                strokeWidth=".16"
                fill="none"
                rx=".6"
              />
              <Marquee x={w / 2 - 6} z={1} width={12} height={3.9} />
              <text x={w / 2} y="4" fontSize="2" letterSpacing=".2" fontWeight="600" fill={paper}>
                STAGE
              </text>
              {[2.5, w - 2.5].map((dx) => (
                <g key={dx}>
                  <Tree x={dx} z={3} r={1.25} />
                  {d > 21 && <Tree x={dx} z={d - 7} r={1.15} />}
                </g>
              ))}
              {d > 19 && (
                <path
                  d={`M${w / 2 - 3} ${d * 0.5 + 3} h6 m-3 -.8 l.8 .8 -.8 .8 -.8 -.8Z`}
                  stroke={gold}
                  strokeWidth=".18"
                  fill={gold}
                />
              )}
            </g>
          )
        })}
        {rooms.length % 2 === 1 &&
          (() => {
            const last = rooms[rooms.length - 1]
            return (
              <g aria-hidden transform={`translate(${middle + 17} ${last.z + last.depth / 2})`}>
                <path d="M-10 -10 H10 V10 H-10 Z M-9 -9 V9 H9 V-9Z" fill="#d6d7ba" />
                <path d="M-8 0H8 M0 8V-8" stroke="#fff9ec" strokeWidth="2.6" />
                <circle r="6" fill="#f8f0e0" stroke="#ceba8b" strokeWidth=".35" />
                <circle r="4.9" fill="#aac7be" stroke="#809e98" strokeWidth=".2" />
                <circle r="3.1" fill="none" stroke="#d7e7da" strokeWidth=".44" />
                <circle r="1.25" fill="#f8f0e0" stroke="#ceba8b" strokeWidth=".26" />
                {[-6.5, 6.5].map((x) => [-6.5, 6.5].map((z) => <Tree key={x + '-' + z} x={x} z={z} r={2.2} />))}
              </g>
            )
          })()}
        {[4, 8, width - 4, width - 8].map((x) => (
          <Tree key={x} x={x} z={arrivalZ + 7} />
        ))}
        {[1.7, width - 1.7].map((x) => (
          <Tree key={x} x={x} z={arrivalZ + 1} r={1.45} />
        ))}
        <g transform={`translate(${width - 3} -1)`}>
          <path d="M0 -1.5L-1.1 1.4L0 .9L1.1 1.4Z" fill={ink} />
          <text x="-3" y=".95" fontSize="2.25" fontWeight="700">
            N
          </text>
        </g>
        {route && <Path points={route.points} weight={0.79} />}
        {rooms.flatMap(({ hall }) =>
          (['west', 'east'] as const).map((side) => {
            const id = doorKey(hall, side),
              p = graph.nodes[id],
              active = id === destination
            return (
              <g key={id}>
                <circle cx={p.x} cy={p.z} r="1.9" fill={active ? wine : paper} stroke={wine} strokeWidth=".3" />
                <text x={p.x} y={p.z + 0.78} fontSize="2.25" fontWeight="700" fill={active ? paper : wine}>
                  {side.slice(0, 1).toUpperCase()}
                </text>
              </g>
            )
          }),
        )}
      </svg>
      {rooms.map(({ x, z, width: w, depth: d, hall }) => {
        const near = doorKey(hall, x < middle ? 'east' : 'west')
        const selected = destination === doorKey(hall, 'east') || destination === doorKey(hall, 'west')
        return (
          <button
            type="button"
            key={hall.id}
            className={styles.roomLabel}
            style={{
              left: ((x + w / 2 + 2) / boxWidth) * 100 + '%',
              top: ((z + d * 0.5 + 3) / boxDepth) * 100 + '%',
              width: (w / boxWidth) * 100 + '%',
              height: ((d - 3) / boxDepth) * 100 + '%',
            }}
            aria-label={'Directions to ' + hall.name}
            aria-pressed={selected}
            onClick={() => select(near)}
          >
            <span>{hall.name}</span>
          </button>
        )
      })}
      {map.landmarks
        .filter((l) => ['buffet', 'washrooms', 'drop-off', 'welcome'].includes(l.id))
        .map((l) => {
          const p = graph.nodes[l.id]
          return (
            <button
              type="button"
              key={l.id}
              aria-pressed={destination === l.id}
              className={styles.place}
              style={{ left: ((p.x + 2) / boxWidth) * 100 + '%', top: ((p.z + 3) / boxDepth) * 100 + '%' }}
              onClick={() => select(l.id)}
            >
              <span>{l.id === 'welcome' ? 'Welcome' : l.name}</span>
            </button>
          )
        })}
    </div>
  )
}

export function FloorMap({
  hall,
  assignment,
  route,
  door,
}: {
  hall: Hall
  assignment?: Assignment
  route: Route | null
  door: Door
}) {
  const f = floor(hall),
    { width: w, depth: d, doorZ, firstRow } = f
  const pad = 1.35,
    scale = w < 18 ? 0.76 : 1
  const name = assignment ? `Table ${assignment.table}, Seat ${assignment.seat}` : 'open seating'
  const pattern = useId().replace(/[^A-Za-z0-9]/g, '')
  return (
    <svg
      className={styles.floorMap}
      viewBox={`${-pad} -1 ${w + 2 * pad} ${d + 4.3}`}
      textAnchor="middle"
      fill={ink}
      role="img"
      aria-label={`${hall.name} floor plan, stage at top, ${door} entrance to ${name}`}
    >
      <defs>
        <pattern patternUnits="userSpaceOnUse" width="1.6" height="1.6" id={pattern}>
          <path
            fill="#d1b994"
            opacity=".2"
            d="M.27 0L0 .27V0ZM1.33 0L1.6 .27V0ZM.27 1.6L0 1.33V1.6ZM1.33 1.6L1.6 1.33V1.6Z"
          />
        </pattern>
      </defs>
      <rect
        width={w}
        height={d}
        rx=".35"
        fill={hall.indoor ? 'var(--surface)' : '#e6eddc'}
        stroke="#b49d76"
        strokeWidth=".17"
      />
      <rect width={w} height={d} fill={`url(#${pattern})`} />
      <rect x={w / 2 - 0.77} y="2" width="1.54" height={d - 2} fill="#ecdbca" />
      <path d={`M${w / 2 - 0.64} 3V${d}M${w / 2 + 0.64} 3V${d}`} stroke="#b79771" strokeWidth=".08" />
      <text
        fill="#62482e"
        fontSize=".8"
        fontWeight="600"
        letterSpacing=".17"
        transform={`translate(${w / 2 + 0.28} ${firstRow + 2.8}) rotate(-90)`}
      >
        AISLE
      </text>
      <Marquee x={w / 2 - 5.4 * scale} z={0.1} width={10.8 * scale} height={2.9} />
      <text x={w / 2} y="2.17" fontSize={1.15 * scale} letterSpacing=".18" fill={paper}>
        STAGE
      </text>
      {[0.9, w - 0.9].map((x) => (
        <Tree key={x} x={x} z={1} r={0.55} />
      ))}
      <path d={`M0 ${doorZ - 0.8}v1.6M${w} ${doorZ - 0.8}v1.6`} stroke={paper} strokeWidth=".36" />
      {f.tables.map((t) => {
        const selected = assignment?.table === t.table
        return (
          <g key={t.table}>
            {t.chairs.map((c) => (
              <g key={c.seat} transform={`translate(${c.x} ${c.z}) rotate(${(c.angle * 180) / Math.PI})`}>
                <rect
                  x="-.24"
                  y="-.25"
                  width=".48"
                  height=".5"
                  rx=".1"
                  fill="#d6b98e"
                  stroke="#9a7546"
                  strokeWidth=".05"
                />
                <path d="M-.25 -.16 Q0 -.35 .25 -.16" stroke="#805536" strokeWidth=".09" fill="none" />
              </g>
            ))}
            <circle
              cx={t.x}
              cy={t.z}
              r=".86"
              fill={selected ? wine : paper}
              stroke={selected ? wine : '#bea379'}
              strokeWidth=".12"
            />
            <text x={t.x} y={t.z + 0.35} fontSize=".98" fontWeight="600" fill={selected ? paper : ink}>
              {t.table}
            </text>
          </g>
        )
      })}
      {route && <Path points={route.points} weight={0.24} />}
      {assignment &&
        route &&
        (() => {
          const p = route.points[route.points.length - 1]
          return (
            <g>
              <circle
                cx={p.x}
                cy={p.z}
                r=".83"
                stroke={wine}
                strokeWidth=".12"
                fill="none"
                className={styles.pulse}
              />
              <circle cx={p.x} cy={p.z} r=".58" fill={wine} stroke={paper} strokeWidth=".12" />
              <text x={p.x} y={p.z + 0.28} fontSize=".86" fontWeight="700" fill="white">
                {assignment.seat}
              </text>
            </g>
          )
        })()}
      <text
        x="0"
        y={d + 1.82}
        fontSize={1.08 * scale}
        fontWeight={door === 'west' ? 700 : 450}
        textAnchor="start"
        fill={door === 'west' ? wine : ink}
      >
        West entrance
      </text>
      <text
        x={w}
        y={d + 1.82}
        fontSize={1.08 * scale}
        fontWeight={door === 'east' ? 700 : 450}
        textAnchor="end"
        fill={door === 'east' ? wine : ink}
      >
        East entrance
      </text>
    </svg>
  )
}
