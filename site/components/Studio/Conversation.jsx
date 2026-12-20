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
import { ConfirmationNotice, Decision } from './Pending'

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
export function Conversation() {
  const { page, roomId, active, topic } = useDesk()
  return <Thread key={JSON.stringify([roomId, page === 'pending' ? active?.key : topic])} />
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

function Thread() {
  const {
    w,
    page,
    active,
    topic,
    setTopic,
    go,
    menu,
    setMenu,
    updateRoom,
    clearRoom,
    roomsHere,
    handleTicket,
    tickets,
    doIt,
    notice,
    roomId,
    versions,
    user,
    event,
    all,
    list,
    enter,
    confirmation,
    dismissConfirmation,
  } = useDesk()
  const exampleGuest =
    w.guests.find((g) => g.ride?.pickup) || w.guests.find((g) => g.travel?.length) || w.guests[0]
  const suggestion =
    topic === 'Travel' && all
      ? 'How many pickups are confirmed?'
      : topic === 'Seating' && all
        ? 'Where is a guest seated?'
        : ['Travel', 'Seating'].includes(topic) && !exampleGuest
          ? 'How many guests are attending?'
          : topics[topic][3].replace('Riya', () => exampleGuest?.name || '')
  const pending = page === 'pending',
    t = pending ? active : null
  const key = t ? 'case:' + t.key : topic
  const thread = roomsHere[key] || {},
    draft = thread.draft || '',
    messages = thread.messages || []
  const box = useRef(null),
    bottom = useRef(null)
  const [checking, setChecking] = useState(null)
  const [newest, setNewest] = useState(null)
  const asking = !!checking
  const fresh = !pending && !messages.length && !asking
  const rows = checking ? [...messages, checking] : messages
  const ride =
    !all &&
    !pending &&
    w.travelPlans?.find(
      (p) => p.impact && p.revision === w.revision && ['pending', 'failed'].includes(p.status),
    )
  const traveller = ride && w.guests.find((g) => g.id === ride.guestId)
  const comparison =
    traveller &&
    'Which cab gets ' + traveller.name.split(' ')[0] + ' there in time and still lets us move indoors?'
  const starters =
    topic === 'Wedding'
      ? [comparison || suggestion, 'Abhi kya dekhna hai?', 'किस पर ध्यान देना है?']
      : [(topic === 'Travel' && comparison) || suggestion]
  const follow = useCallback(() => {
    if (!document.activeElement?.closest('[data-view]')) bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  function edit(patch) {
    updateRoom(key, (prev) => ({ ...prev, ...patch }))
  }
  const inFlight = useRef(null)
  // A background refresh invalidates cards from an earlier plan.
  const scopeStamp = roomId === 'all' ? JSON.stringify(versions) : versions[roomId]
  useLayoutEffect(
    () => () => {
      inFlight.current?.abort()
    },
    [scopeStamp],
  )
  const turn = useRef(null)
  useLayoutEffect(() => {
    const current = {}
    turn.current = current
    return () => {
      turn.current = null
      inFlight.current?.abort()
    }
  }, [key, roomId])
  async function send(question) {
    const ask = (question ?? draft).trim()
    if (!ask || inFlight.current) return
    const ticket = turn.current
    const controller = new AbortController()
    inFlight.current = controller
    setChecking({ ask, ...emptyProgress, versions })
    setMenu('')
    try {
      const {
        data: { answer },
        tools,
      } = await streamReply(
        '/api/studio',
        {
          type: 'ask',
          wedding: roomId,
          topic: key,
          text: ask,
          previous: messages.at(-1),
        },
        controller,
        (partial) => {
          if (ticket === turn.current) setChecking({ ask, ...partial, versions })
        },
      )
      if (ticket !== turn.current) return
      if (controller.signal.aborted) throw new Error('The plan changed. Ask again for the latest details.')
      let version = versions[w.id]
      if (answer.plan) {
        if (all || roomId !== w.id || answer.plan.type !== 'plan')
          throw new Error('Choose a wedding before planning a change.')
        const result = await doIt(answer.plan)
        version = result.version
        if (answer.newTicket) answer.newTicket.id = result.proposalId
        delete answer.plan
      }
      const row = {
        ask,
        ...answer,
        tools,
        at: w.now,
        versions: roomId === 'all' ? versions : { [w.id]: version },
      }
      setNewest(row)
      if (!t || !answer.newTicket)
        updateRoom(key, (prev) => ({
          ...prev,
          draft: question ? draft : '',
          messages: [...(prev.messages || []), row],
        }))
      if (answer.newTicket) {
        const nextKey = 'case:' + answer.newTicket.key
        if (t) updateRoom(nextKey, (prev) => ({ ...prev, draft: '' }))
        handleTicket(answer.newTicket.key)
      }
    } catch (e) {
      if (ticket === turn.current) notice(e.message || 'Unable to check the wedding. Please try again.')
    } finally {
      inFlight.current = null
      setChecking(null)
    }
  }
  function shortcut(id) {
    setMenu('')
    if (id === 'new') {
      clearRoom(key)
      return
    }
    if (id === 'example') {
      if (t?.kind === 'update') {
        send('Which guest needs help?')
        return
      }
      send(t ? (t.kind === 'trip' ? 'What are the alternatives?' : 'How much will be left?') : suggestion)
      return
    }
    if (id === 'sample') {
      go('sample')
      return
    }
    if (all && !t && ['guest', 'plan'].includes(id)) {
      setMenu(id === 'guest' ? 'pickGuest' : 'pickPlan')
      return
    }
    if (id === 'plan') {
      go('plan')
      return
    }
    if (id === 'guest') {
      go('edit', 'new')
      return
    }
    if (id === 'ask') {
      edit({ draft: draft || 'Where is ' })
      requestAnimationFrame(() => box.current?.focus())
      return
    }
  }
  const editTopic = (next) => {
    setTopic(next)
    setMenu('')
    if (pending) go('home')
  }
  useLayoutEffect(() => {
    if (box.current) {
      box.current.style.height = 'auto'
      box.current.style.height = Math.min(140, box.current.scrollHeight) + 'px'
    }
  }, [draft, key, asking])
  useLayoutEffect(() => {
    if (messages.length || asking) follow()
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [messages.length, key, asking, follow])
  const host = user.name.split(' ')[0]
  if (pending && !t)
    return (
      <div className="chatScene emptyQueue">
        <div className="welcomeGroup">
          <img className="birds" src={birds} alt="" />
          <h1>You’re all caught up.</h1>
          <button className="plainAction" onClick={() => go('home')}>
            Back to chat
          </button>
        </div>
      </div>
    )
  return (
    <div className={'chatScene ' + (fresh ? 'newRoom' : 'working') + (t ? ' hasCase' : '')}>
      <div className="quietWidth roomWrap">
        {fresh ? (
          <div className="welcomeGroup">
            <img className="birds" src={birds} alt="" />
            <h1>
              {topics[topic][0]} <em>{host}?</em>
            </h1>
          </div>
        ) : (
          <>
            {t && <Decision key={t.id} t={t} onSample={send} />}
            {!t && (
              <div className="threadHead">
                <div className="threadTitle">
                  <span>
                    {all ? 'All weddings' : w.couple}
                    {topic === 'Wedding' ? '' : ' · ' + topic}
                  </span>
                  <button
                    className="simpleIcon"
                    title="New chat"
                    aria-label="New chat"
                    onClick={() => shortcut('new')}
                  >
                    <SquarePen size={18} />
                  </button>
                </div>
                {confirmation && <ConfirmationNotice text={confirmation} onDismiss={dismissConfirmation} />}
              </div>
            )}
            <div className={'messages ' + styles.thread} role="log" aria-label="Conversation">
              {rows.map((m, i) => (
                <div className="turn" key={i}>
                  <div className="question">{m.ask}</div>
                  <div className="answer">
                    <Response
                      source={m.mode || 'lookup'}
                      view={m.view?.kind}
                      text={m.text || ''}
                      tools={m.tools}
                      pending={m === checking}
                      animate={m === newest}
                      onResize={
                        i === rows.length - 1 && (m === checking || m === newest) ? follow : undefined
                      }
                      card={<PlanCard row={m} />}
                    >
                      {m.decisions && m.view?.kind !== 'pending' && (
                        <div className="answerCases">
                          {m.decisions.map((d) => {
                            const current = tickets.find((t) => t.uid === d.uid)
                            return current ? (
                              <button key={d.uid} onClick={() => handleTicket(d.uid)}>
                                <VenueArt x={current.owner} />
                                <span>
                                  {d.couple}
                                  <small>{d.title}</small>
                                </span>
                                <time>{clockText(d.due)}</time>
                                <ChevronRight size={16} />
                              </button>
                            ) : null
                          })}
                        </div>
                      )}
                      {m.choose && (
                        <div className="clarify">
                          {list
                            .filter((x) => !m.choices || m.choices.includes(x.id))
                            .map((x) => (
                              <button
                                key={x.id}
                                onClick={() => enter(x, 'home', '', { topic, prompt: m.prompt })}
                              >
                                <VenueArt x={x} />
                                {x.couple}
                                <ChevronRight size={14} />
                              </button>
                            ))}
                        </div>
                      )}
                      {m.link && (
                        <button
                          className="plainAction"
                          onClick={() => {
                            if (all && m.owner) {
                              const owner = by(list, m.owner)
                              if (owner)
                                enter(owner, m.link, m.id || '', {
                                  event: m.forEvent,
                                  focus: m.key ? owner.id + '@' + m.key : '',
                                })
                              return
                            }
                            if (m.forEvent) event(m.forEvent)
                            if (m.link === 'pending' && m.key) handleTicket(m.key)
                            else go(m.link, m.id || '')
                          }}
                        >
                          {m.action || guides[m.link]}
                          <ChevronRight size={15} />
                        </button>
                      )}
                    </Response>
                  </div>
                </div>
              ))}
              <div ref={bottom} />
            </div>
          </>
        )}
        <div className="composerDock">
          <div className="askBox">
            <textarea
              aria-label="Wedding chat"
              readOnly={asking}
              ref={box}
              value={asking ? '' : draft}
              onChange={(e) => edit({ draft: e.target.value })}
              rows={1}
              maxLength={400}
              placeholder={
                t
                  ? 'Ask about this decision…'
                  : all && topic === 'Wedding'
                    ? 'Ask across all weddings…'
                    : topics[topic][1]
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send()
                }
              }}
            />
            <div className={'askControls ' + styles.controls}>
              <div className="attach" data-popup>
                <button
                  className="simpleIcon addButton"
                  aria-label="Chat actions"
                  aria-expanded={menu === 'actions'}
                  onClick={() => setMenu(menu === 'actions' ? '' : 'actions')}
                >
                  <Plus size={21} />
                </button>
                {['pickGuest', 'pickPlan'].includes(menu) && (
                  <PickerList
                    choose={(x) =>
                      enter(x, menu === 'pickGuest' ? 'edit' : 'plan', menu === 'pickGuest' ? 'new' : '')
                    }
                    one
                  />
                )}
                {menu === 'actions' && (
                  <div className="floater actionPop">
                    {[
                      ['example', t ? 'Ask about this plan' : suggestion, MessageCircle],
                      ['ask', 'Find a seat', Armchair],
                      ['guest', 'Add guest', UserPlus],
                      ['plan', 'Plan a change', CalendarClock],
                      ...(messages.length && !t ? [['new', 'New chat', SquarePen]] : []),
                    ].map(([id, title, I]) => (
                      <button key={id} onClick={() => shortcut(id)}>
                        <I size={17} />
                        {title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="attach" data-popup>
                <button
                  className={'topicButton ' + (t ? '' : styles.compact)}
                  aria-label={'Change topic, ' + (t ? t.label : topic)}
                  aria-expanded={menu === 'topics'}
                  onClick={() => setMenu(menu === 'topics' ? '' : 'topics')}
                >
                  <span>{t ? t.label : topic === 'Wedding' ? 'All topics' : topic}</span>
                  {!t && <SlidersHorizontal size={17} className="topicIcon" />}
                  <ChevronDown size={15} />
                </button>
                {menu === 'topics' && (
                  <div className="floater topicsPop">
                    <h4>Switch conversation</h4>
                    {Object.entries(topics).map(([id, [, , I]]) => (
                      <button key={id} onClick={() => editTopic(id)}>
                        <I size={17} />
                        <span>{id === 'Wedding' ? 'All topics' : id}</span>
                        {id === topic && !t && <Check size={16} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {!t && <WeddingPicker composer />}
              {!asking && (
                <VoiceInput
                  onTranscript={(text) => {
                    edit({ draft: [draft.trim(), text].filter(Boolean).join(' ').slice(0, 400) })
                    box.current?.focus()
                  }}
                />
              )}
              <button
                className="goButton"
                aria-label="Send message"
                onClick={() => send()}
                disabled={asking || !draft.trim()}
              >
                {asking ? (
                  <LoaderCircle size={21} className="chatSpin" aria-label="Checking the plan" />
                ) : (
                  <ArrowUp size={22} />
                )}
              </button>
            </div>
          </div>
          {fresh && (
            <div className={styles.starters} data-typing={!!draft} aria-label="Suggested questions">
              {starters.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => send(prompt)}
                  lang={/[\u0900-\u097F]/.test(prompt) ? 'hi' : undefined}
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
