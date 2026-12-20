import { useRef } from 'react'
import { floor, primaryDoor, metres } from '@/lib/geometry'
import { members } from './seatRules'
import styles from './Relationships.module.css'

// A to-scale floor plan in metres. The stage is north, as in the 3D guest map.
export function RuleMap({ w, eventId, hall, assignments, rule, check, table, onTable, label }) {
  const f = floor(hall)
  const refs = useRef([])
  const seated = new Map(assignments.map((a) => [a.table + ':' + a.seat, a.guestId]))
  const role = new Map()
  rule?.parties.forEach((p, i) =>
    members(w, eventId, p).forEach((g) => role.set(g.id, rule.kind === 'apart' ? (i ? 'b' : 'a') : 'g')),
  )
  const marked = new Set(check?.tables || [])
  const door = primaryDoor(hall)
  const people = (t) => f.tables[t - 1]?.chairs.filter((c) => seated.has(t + ':' + c.seat)).length || 0
  const focusTable = table || f.tables[0]?.table
  function move(e, t) {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: f.columns, ArrowUp: -f.columns }[e.key]
    if (step) {
      e.preventDefault()
      const next = Math.min(f.tables.length, Math.max(1, t + step))
      refs.current[next]?.focus()
      return
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onTable(t === table ? null : t)
    }
  }
  const mid = check?.span && [(check.span[0] + check.span[2]) / 2, (check.span[1] + check.span[3]) / 2]
  return (
    <figure className={styles.map}>
      <svg
        viewBox={'-0.6 -0.6 ' + (f.width + 1.2) + ' ' + (f.depth + 1.2)}
        role="group"
        aria-label={label + '. ' + f.tables.length + ' tables. Use arrow keys to move between tables.'}
      >
        <rect className={styles.room} x="0" y="0" width={f.width} height={f.depth} rx="0.6" />
        {rule?.kind === 'stage' && (
          <rect className={styles.front} x="0.2" y={f.firstRow} width={f.width - 0.4} height={f.rowPitch} rx="0.4" />
        )}
        <rect className={styles.stage} x={f.width * 0.27} y="0.7" width={f.width * 0.46} height="1.7" rx="0.35" />
        <text className={styles.stageText} x={f.width / 2} y="1.86" textAnchor="middle">
          STAGE
        </text>
        <g className={styles.door}>
          <rect x={door === 'west' ? -0.35 : f.width - 0.35} y={f.doorZ - 1.1} width="0.7" height="2.2" rx="0.2" />
          <text x={door === 'west' ? 0.9 : f.width - 0.9} y={f.depth - 0.25} textAnchor={door === 'west' ? 'start' : 'end'}>
            {hall.entrance}
          </text>
        </g>
        {f.tables.map((t) => {
          const count = people(t.table)
          const chosen = t.table === table
          return (
            <g
              key={t.table}
              ref={(el) => (refs.current[t.table] = el)}
              className={styles.table}
              data-chosen={chosen || undefined}
              data-marked={marked.has(t.table) || undefined}
              role="button"
              tabIndex={t.table === focusTable ? 0 : -1}
              aria-pressed={chosen}
              aria-label={'Table ' + t.table + ', ' + count + ' of ' + t.chairs.length + ' seats filled'}
              onClick={() => onTable(chosen ? null : t.table)}
              onKeyDown={(e) => move(e, t.table)}
            >
              <circle className={styles.ring} cx={t.x} cy={t.z} r="2.05" />
              <circle className={styles.top} cx={t.x} cy={t.z} r="0.86" />
              {t.chairs.map((c) => {
                const guest = seated.get(t.table + ':' + c.seat)
                const kind = guest && role.get(guest)
                return (
                  <circle
                    key={c.seat}
                    className={styles.chair}
                    data-filled={guest ? 'yes' : undefined}
                    data-party={kind}
                    cx={c.x}
                    cy={c.z}
                    r={kind ? 0.42 : 0.33}
                  />
                )
              })}
              <text className={styles.number} x={t.x} y={t.z + 0.33} textAnchor="middle">
                {t.table}
              </text>
            </g>
          )
        })}
        {check?.span && (
          <g className={styles.span} data-state={check.state} aria-hidden="true">
            <line x1={check.span[0]} y1={check.span[1]} x2={check.span[2]} y2={check.span[3]} />
            <rect x={mid[0] - 1.7} y={mid[1] - 0.62} width="3.4" height="1.24" rx="0.62" />
            <text x={mid[0]} y={mid[1] + 0.36} textAnchor="middle">
              {metres(check.gap)}
            </text>
          </g>
        )}
      </svg>
    </figure>
  )
}
