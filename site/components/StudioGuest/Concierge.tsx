import { ArrowRight, ArrowUp, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { GuestView } from '@/lib/types'
import { Modal } from './Parts'
import type { Go } from './itinerary'
import {
  AssistantError,
  emptyProgress,
  streamReply,
  type Progress,
  type AssistantView,
  type Tool,
} from '../Assistant/stream'
import { Response } from '../Assistant/Response'
import { VoiceInput } from '../Assistant/Voice'
import { TripAnswer } from '../AnswerCards'
import styles from './guest.module.css'

const destinations = {
  venue: 'View location & seat',
  events: 'Open schedule',
  today: 'View my day',
  delay: 'Report a delay',
  rsvp: 'Update RSVP',
  contact: 'Contact host',
}
type Answer = {
  view?: AssistantView
  text: string
  link?: keyof typeof destinations
  eventId?: string
  mode: string
}
type Turn = { question: string; answer?: Answer; tools?: Tool[]; error?: string }

type Props = {
  w: GuestView
  preview?: string
  version: number
  offline?: boolean
  open: boolean
  close: () => void
  go: Go
  contact: () => void
  refresh?: () => void
}

// Mounted once per invitation and revision. Nothing from this conversation
// goes into a URL, browser storage or a different guest's session.
export default function Concierge({
  w,
  preview,
  version,
  open,
  close,
  go,
  contact,
  offline,
  refresh,
}: Props) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [progress, show] = useState<Progress>()
  const input = useRef<HTMLInputElement>(null)
  const history = useRef<HTMLDivElement>(null)
  const controller = useRef<AbortController | null>(null)
  const pending = !!progress
  const first = w.guest.name.split(' ')[0]
  const cabQuestion = 'Meri cab kab aayegi?'
  const seatQuestion = 'मेरी सीट कहाँ है?'
  const starters = [
    w.guest.stay && 'Do I go to my hotel first?',
    w.guest.ride && 'Where is my pickup?',
    'How do I get to my table?',
    w.guest.ride && cabQuestion,
    seatQuestion,
    'When is the next event?',
    'How do I contact my host?',
  ]
    .filter((s): s is string => !!s)
    .slice(0, 5)

  const follow = useCallback(() => {
    if (history.current && !document.activeElement?.closest('[data-view]'))
      history.current.scrollTop = history.current.scrollHeight
  }, [])
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(follow, [follow, turns, open])

  async function ask(value: string) {
    const text = value.trim()
    if (!text || pending || offline || controller.current) return
    const previous = [...turns].reverse().find((t) => t.answer)?.question
    const request = new AbortController()
    controller.current = request
    show(emptyProgress)
    setDraft('')
    const prior = turns.slice(-19)
    setTurns([...prior, { question: text }])
    try {
      const body = preview
        ? { type: 'guest', wedding: preview, guestId: w.guest.id, text, previous }
        : { version, invitationKey: w.invitationKey, action: { type: 'ask', text, previous } }
      const { data: answer, tools } = await streamReply<Answer>(
        preview ? '/api/studio' : '/api/guest',
        body,
        request,
        show,
      )
      if (typeof answer.text !== 'string' || !answer.text.trim()) throw new Error()
      setTurns([...prior, { question: text, answer, tools }])
    } catch (error) {
      if (!request.signal.aborted) refresh?.()
      setTurns([
        ...prior,
        {
          question: text,
          error:
            error instanceof AssistantError ? error.message : 'I couldn’t check your plan. Please try again.',
        },
      ])
    } finally {
      controller.current = null
      show(undefined)
    }
  }

  if (!open) return null
  return (
    <Modal cls={styles.chat} title="Ask BaraatOS" subtitle={w.couple} onClose={close}>
      <div className={styles.history} ref={history} role="log" aria-live="polite">
        {!turns.length && (
          <>
            <div className={styles.answer}>
              <Sparkles size={19} aria-hidden />
              <p>Hi {first}, what would you like to know about your day?</p>
            </div>
            <div className={styles.prompts}>
              {starters.map((question) => (
                <button
                  key={question}
                  disabled={offline}
                  lang={question === seatQuestion ? 'hi' : undefined}
                  onClick={() => ask(question)}
                >
                  {question}
                  <ArrowRight size={15} />
                </button>
              ))}
            </div>
          </>
        )}
        {turns.map(({ question, answer, error, tools }, i) => {
          const link = answer?.link
          const latest = i === turns.length - 1
          const display = answer?.view || (latest ? progress?.view : undefined)
          return (
            <div className={styles.turn} key={i}>
              <p className={styles.question}>{question}</p>
              <div className={styles.answer}>
                {error ? (
                  <div>
                    <p>{error}</p>
                    <button className="txt" disabled={offline || pending} onClick={() => ask(question)}>
                      Try again
                    </button>
                  </div>
                ) : (
                  <Response
                    source={answer?.mode || 'lookup'}
                    view={display?.kind}
                    text={answer?.text || progress?.text || ''}
                    tools={tools || progress?.tools}
                    pending={!answer}
                    animate={latest}
                    onResize={latest ? follow : undefined}
                    after={
                      latest &&
                      answer &&
                      display?.kind === 'trip' &&
                      w.guest.ride &&
                      !turns.some((t) => t.question === cabQuestion) && (
                        <button
                          className={styles.followup}
                          disabled={offline}
                          onClick={() => ask(cabQuestion)}
                        >
                          {cabQuestion}
                          <ArrowRight size={15} />
                        </button>
                      )
                    }
                    card={
                      (answer || display) && (
                        <TripAnswer
                          view={w}
                          question={question}
                          answer={answer?.text || ''}
                          display={display}
                          open={(eventId?: string) => {
                            close()
                            if (eventId) go('venue', eventId)
                            else go('today')
                          }}
                        />
                      )
                    }
                  >
                    {link && (
                      <button
                        className="txt"
                        onClick={() => {
                          close()
                          if (link === 'contact') contact()
                          else go(link, answer.eventId)
                        }}
                      >
                        {destinations[link]}
                        <ArrowRight size={16} />
                      </button>
                    )}
                  </Response>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <form
        className={styles.composer}
        onSubmit={(e) => {
          e.preventDefault()
          void ask(draft)
        }}
      >
        <input
          ref={input}
          maxLength={400}
          value={draft}
          aria-label="Ask BaraatOS"
          autoComplete="off"
          placeholder={
            offline ? 'Waiting for a connection…' : turns.length ? 'Ask a follow-up…' : 'Ask about your day…'
          }
          onChange={(e) => setDraft(e.target.value)}
        />
        {!pending && !offline && (
          <VoiceInput
            onTranscript={(text) => {
              setDraft((current) => [current.trim(), text].filter(Boolean).join(' ').slice(0, 400))
              input.current?.focus()
            }}
          />
        )}
        <button type="submit" aria-label="Send question" disabled={pending || offline || !draft.trim()}>
          <ArrowUp size={20} />
        </button>
      </form>
    </Modal>
  )
}
