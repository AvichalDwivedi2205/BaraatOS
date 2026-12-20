import { Fragment, useState, type CSSProperties } from 'react'
import { ArrowRight, RotateCcw } from 'lucide-react'
import type { GuestView } from '@/lib/types'
import { local } from '@/lib/format'
import { clockText, type Go } from './itinerary'

const fullDate = (d: string) =>
  new Date(d + 'T12:00:00+05:30').toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  })
export function VenueArt({ x, cls = '' }: { x: GuestView; cls?: string }) {
  const n = x.paint || 0
  return (
    <span aria-hidden="true" className={'venueArt ' + cls}>
      <i
        style={{
          backgroundImage: 'url(/studio/places.webp)',
          backgroundPosition: (n % 2 ? '99.8%' : '0.2%') + ' ' + (n < 2 ? '0.2%' : '99.8%'),
        }}
      />
    </span>
  )
}
function Couple({ w }: { w: GuestView }) {
  return w.couple.split('&').map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <em> &amp; </em>}
      {part.trim()}
    </Fragment>
  ))
}
// Hand-drawn ogee and cusps frame the venue miniature. Two hinged leaves use separate axes.
const archPath =
  'M.02 .98 L.02 .42 Q.015 .34 .09 .315 Q.07 .235 .18 .222 Q.17 .134 .29 .142 C.345 .062 .435 .117 .5 .015 C.565 .117 .655 .062 .71 .142 Q.83 .134 .82 .222 Q.93 .235 .91 .315 Q.985 .34 .98 .42 L.98 .98 Z'
export function Lotus({ size = 56 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      viewBox="0 0 80 42"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    >
      <path d="M40 39 C24 21 37 13 40 3 C43 13 56 21 40 39 Z" fill="currentColor" fillOpacity=".17" />
      {[false, true].map((reverse) => (
        <g key={String(reverse)} transform={reverse ? 'translate(80 0) scale(-1 1)' : ''}>
          <path d="M40 39 Q18 33 18 11 Q29 14 33 20 M40 39 Q12 42 3 24 Q16 24 24 29 M40 39 Q29 31 25 23" />
          <path d="M35 39 Q22 40 17 35" strokeWidth="2" />
          <circle cx={11} cy={16} r={1.5} fill="currentColor" />
        </g>
      ))}
    </svg>
  )
}
function Shutter({ right = false }) {
  const id = right ? 'gateR' : 'gateL'
  return (
    <div className={'shutter ' + (right ? 'rightGate' : 'leftGate')}>
      <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 220 490" preserveAspectRatio="none">
        <defs>
          <pattern id={id} x="0" y="0" width="54" height="54" patternUnits="userSpaceOnUse">
            <path
              d="M0 0 Q27 2 27 27 Q2 27 0 0 M54 0 Q52 27 27 27 Q27 2 54 0 M54 54 Q27 52 27 27 Q52 27 54 54 M0 54 Q2 27 27 27 Q27 52 0 54Z"
              stroke="currentColor"
              strokeWidth="1"
              fill="none"
            />
            <circle cx="27" cy="27" r="3" fill="currentColor" />
          </pattern>
        </defs>
        <g transform={right ? 'translate(220 0) scale(-1 1)' : ''}>
          <rect width="220" height="490" fill={'url(#' + id + ')'} opacity=".34" />
          {[13, 23, 205, 213].map((x) => (
            <path key={x} d={'M' + x + ' 0V490'} stroke="currentColor" strokeWidth={x === 205 ? 3 : 1.25} />
          ))}
          {[451, 461].map((y) => (
            <path key={y} d={'M0 ' + y + 'H220'} stroke="currentColor" />
          ))}
          <g transform="translate(220 264)">
            <circle r="80" fill="var(--gate)" stroke="currentColor" strokeWidth="2" />
            <circle r="74" fill="none" stroke="currentColor" />
            {Array.from({ length: 12 }, (_, i) => (
              <path
                key={i}
                transform={'rotate(' + i * -15 + ')'}
                d="M0 -34 Q-16 -47 0 -68 Q16 -47 0 -34Z"
                fill="none"
                stroke="currentColor"
              />
            ))}
            <circle r="28" fill="none" stroke="currentColor" strokeWidth="4" />
            <circle r="7" fill="currentColor" />
          </g>
        </g>
      </svg>
    </div>
  )
}
function WindowScene({ x }: { x: GuestView }) {
  return (
    <div className="windowScene" aria-hidden="true">
      <svg width="0" height="0" className="clipping">
        <defs>
          <clipPath id="palaceCut" clipPathUnits="objectBoundingBox">
            <path d={archPath} />
          </clipPath>
        </defs>
      </svg>
      <div className="painting">
        <VenueArt cls="panelArt" x={x} />
        <div className="petals">
          {Array.from({ length: 20 }, (_, i) => (
            <i
              key={i}
              style={
                {
                  '--px': ((13 + i * 43) % 96) + '%',
                  '--s': 5 + (i % 6) + 'px',
                  '--t': (i % 8) * 0.13 + 0.72 + 's',
                  '--fall': 2.1 + (i % 5) * 0.32 + 's',
                  '--drift': i % 2 ? '-52px' : '43px',
                } as CSSProperties
              }
            />
          ))}
        </div>
        <Shutter />
        <Shutter right />
      </div>
      <svg className="windowLine" viewBox="0 0 1 1" preserveAspectRatio="none" fill="none">
        <path d={archPath} stroke="var(--gold)" strokeWidth=".006" />
        <path d={archPath} stroke="var(--foil)" strokeWidth=".002" />
        <path
          d={archPath}
          stroke="var(--gold)"
          transform="translate(-.008 -.01) scale(1.016 1.02)"
          strokeWidth=".002"
        />
      </svg>
    </div>
  )
}
export default function Invitation({ w, go }: { w: GuestView; go: Go }) {
  const g = w.guest
  const [serial, replay] = useState(0)
  const event = w.events[0]
  const confirmed = g.rsvp === 'attending'
  return (
    <article className="postcard">
      <div className="sceneColumn">
        <WindowScene key={serial} x={w} />
        <button
          onClick={() => replay(serial + 1)}
          aria-label="Replay invitation"
          className="replay"
          title="Replay invitation"
        >
          <RotateCcw size={16} />
        </button>
      </div>
      <div className="letter">
        <div className="scrollwork">
          <span />
          <Lotus size={48} />
          <span />
        </div>
        <p className="addressee">Dear {g.name.split(' ')[0]},</p>
        <p className="welcomeNote">Please join us for the wedding of</p>
        <h1>
          <Couple w={w} />
        </h1>
        <div className="invitePlace">
          <strong>
            {fullDate(event ? local(event.start).slice(0, 10) : w.date)}{' '}
            {event ? local(event.start).slice(0, 4) : w.date.slice(0, 4)}
          </strong>
          <p>
            {event && clockText(event.start) + ' · '}
            {w.venue}, {w.city}
          </p>
        </div>
        <div className="inviteBtns">
          <button className="mainAction" onClick={() => go(confirmed ? 'today' : 'rsvp')}>
            {confirmed ? 'View my day' : 'Reply to invitation'}
            <ArrowRight size={17} />
          </button>
          <button className="plainAction" onClick={() => go(confirmed ? 'rsvp' : 'events')}>
            {confirmed ? 'Change RSVP' : 'See schedule'}
          </button>
        </div>
      </div>
    </article>
  )
}
