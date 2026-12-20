import React from 'react'
import { ChevronRight, ChevronLeft, ChevronDown, Clock3, DoorOpen } from 'lucide-react'
import { clockText } from '@/lib/studioQueue'
import { guides, icons, useDesk } from './context'

export function Icon({ k, size = 18 }) {
  const I = icons[k] || ChevronRight
  return <I size={size} />
}
export function Clock() {
  const { w, go } = useDesk()
  if (!w.demo) return <span>{clockText(w.now)} IST</span>
  return (
    <button className="clock" onClick={() => go('clock')} aria-label="Rehearsal clock">
      <Clock3 size={16} />
      {clockText(w.now)} IST
      <ChevronDown size={14} />
    </button>
  )
}
export function Label({ children }) {
  return <span className="label">{children}</span>
}
export function Title({ title, sub, back = 'home', action }) {
  const { go, page } = useDesk()
  return (
    <div className="title">
      <div>
        <button className="crumb" onClick={() => go(back)}>
          <ChevronLeft size={15} />
          {back === 'home' ? 'Chat' : guides[back]}
        </button>
        <h1>{title || guides[page]}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  )
}
export function Panel({ children, title, action, cls = '' }) {
  return (
    <section className={'panel ' + cls}>
      {title && (
        <div className="rowHead">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
export function Line({ icon, main, detail, end, onClick, cls = '' }) {
  const Element = onClick ? 'button' : 'div'
  return (
    <Element className={'line ' + cls} onClick={onClick}>
      {icon}
      <span>
        {main}
        {detail && <small>{detail}</small>}
      </span>
      {end && <span className="end">{end}</span>}
      {onClick && <ChevronRight size={17} />}
    </Element>
  )
}
export function Btn({ to, id, children, secondary = false, click, disabled = false }) {
  const { go } = useDesk()
  return (
    <button
      className={'btn ' + (secondary ? 'secondary' : '')}
      disabled={disabled}
      onClick={click || (() => go(to, id))}
    >
      {children || guides[to]}
    </button>
  )
}
export function Couple() {
  const { w } = useDesk()
  return w.couple.split('&').map((part, i) => (
    <React.Fragment key={i}>
      {i > 0 && <em> &amp; </em>}
      {part.trim()}
    </React.Fragment>
  ))
}
export function MenuList({ keys }) {
  const { go } = useDesk()
  return (
    <div className="menuList">
      {keys.map((k) => (
        <Line main={guides[k]} icon={<Icon k={k} />} onClick={() => go(k)} key={k} />
      ))}
    </div>
  )
}
export function Summary({ items }) {
  return (
    <dl className="summary">
      {items.map(([label, value], i) => (
        <div key={i}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
export function SeatMap({ hall, assignments, onTable, selected = 12 }) {
  const cols = hall.tables <= 4 ? 2 : 4
  return (
    <div className="seatmap">
      <div className="stage">STAGE</div>
      <div className="floor" style={{ gridTemplateColumns: 'repeat(' + cols + ',1fr)' }}>
        {Array.from({ length: hall.tables }, (_, i) => {
          const t = i + 1,
            people = assignments.filter((a) => a.table === t)
          return (
            <button
              key={t}
              className={t === selected ? 'chosen' : people.length ? 'used' : 'emptyTable'}
              aria-label={'Table ' + t + ', ' + people.length + ' guests'}
              onClick={() => onTable(t)}
            >
              <svg viewBox="0 0 72 72">
                <circle
                  cx="36"
                  cy="36"
                  r="21.5"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  fill="var(--table)"
                />
                {Array.from({ length: Math.max(0, Math.min(8, hall.capacity - i * 8)) }, (_, j) => (
                  <rect
                    key={j}
                    x="31"
                    y="3"
                    width="10"
                    height="7"
                    rx="2.5"
                    fill={people.find((a) => a.seat === j + 1) ? 'currentColor' : 'transparent'}
                    stroke="currentColor"
                    transform={'rotate(' + j * 45 + ' 36 36)'}
                  />
                ))}
                <text x="36" y="41" textAnchor="middle" fontSize="15" fontWeight="700" fill="currentColor">
                  {t}
                </text>
              </svg>
            </button>
          )
        })}
      </div>
      <div className={'door ' + (hall.entrance.startsWith('West') ? 'west' : 'east')}>
        <DoorOpen size={14} />
        {hall.entrance}
      </div>
    </div>
  )
}
