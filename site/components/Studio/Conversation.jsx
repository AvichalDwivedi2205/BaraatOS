import { useState, useLayoutEffect, useRef, useCallback } from 'react'
import {
  Plus,
  Check,
  ChevronRight,
  ChevronDown,
  UsersRound,
  CalendarDays,
  Armchair,
  CarFront,
  CalendarClock,
  SlidersHorizontal,
  UserPlus,
  Wallet,
  ArrowUp,
  MessageCircle,
  MessagesSquare,
  SquarePen,
  LoaderCircle,
} from 'lucide-react'
import { by, clockText } from '@/lib/studioQueue'
import { money } from '@/lib/format'
import { emptyProgress, streamReply } from '../Assistant/stream'
import { Response } from '../Assistant/Response'
import { VoiceInput } from '../Assistant/Voice'
import { RideAnswer, ScheduleAnswer } from '../AnswerCards'
import styles from '../Assistant/assistant.module.css'
import { guides, useDesk, VenueArt, birds } from './context'
import { PickerList, WeddingPicker } from './Sidebar'
import { Decision } from './Pending'

export const topics = {
  Wedding: ['How can I help,', 'Ask about the wedding…', MessagesSquare, 'What needs my attention?'],
  Guests: ['Who can I help with,', 'Ask about a guest or RSVP…', UsersRound, 'How many people are coming?'],
  Travel: ['Where are we headed,', 'Ask about pickups, trains or stays…', CarFront, 'When is Riya’s pickup?'],
  Seating: ['Who are we seating,', 'Ask about a seat or table…', Armchair, 'Where is Riya seated?'],
  Schedule: ['What’s coming up,', 'Ask about an event or venue…', CalendarDays, 'What’s next?'],
  Budget: [
    'What shall we check,',
    'Ask about costs or spending limits…',
    Wallet,
    'How much do we have left?',
  ],
}
function PlanCard({ row }) {
  const { w, roomId, list, tickets, versions, enter, handleTicket } = useDesk()
  const portfolio = roomId === 'all'
  const current = portfolio
    ? list.every((x) => row.versions?.[x.id] === versions[x.id]) &&
      Object.keys(row.versions || {}).length === list.length
    : row.versions?.[w.id] === versions[w.id]
  if (!current)
    return row.view ? (
      <small className={styles.outdated}>The plan has changed since this answer.</small>
    ) : null
  // Views select already-authorized records. No result from the model can
  // invent a wedding, propose an extra approval or change the selected scope.
  if (row.view?.kind === 'pending') {
    const decisions = tickets.filter((t) => portfolio || t.owner.id === roomId)
    return (
      <div className="answerCases" aria-label="Pending decisions">
        {decisions.map((item) => (
          <button key={item.uid} onClick={() => handleTicket(item.uid)}>
            <VenueArt x={item.owner} />
            <span>
              {item.owner.couple}
              <small>{item.title}</small>
            </span>
            <time>{clockText(item.due)}</time>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    )
  }
  if (row.view?.kind === 'schedule')
    return (
      <ScheduleAnswer
        plans={portfolio ? list : [w]}
        eventId={row.view.eventId}
        select={(index, eventId) => enter(portfolio ? list[index] : w, 'event', eventId, { event: eventId })}
      />
    )
  if (portfolio && row.view?.kind === 'budget') {
    return (
      <div className="answerCases" aria-label="Available by wedding">
        {list.map((x) => (
          <button key={x.id} onClick={() => enter(x, 'settings')}>
            <VenueArt x={x} />
            <span>
              {x.couple}
              <small>Available</small>
            </span>
            <b>{money(x.budget - x.committed)}</b>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    )
  }
  if (portfolio) return null
  return (
    <RideAnswer
      wedding={w}
      question={row.ask}
      answer={row.text}
      current={current}
      impactId={row.impactId || row.view?.impactId}
      display={row.view}
    />
  )
}
