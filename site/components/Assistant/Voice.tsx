'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Mic, Square, Volume2, X } from 'lucide-react'
import styles from './assistant.module.css'

interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
}
type RecognitionClass = new () => Recognition
function recognition() {
  const host = window as Window & {
    SpeechRecognition?: RecognitionClass
    webkitSpeechRecognition?: RecognitionClass
  }
  return host.SpeechRecognition || host.webkitSpeechRecognition
}
const subscribe = () => () => {}
const unavailable = () => false
const canListen = () => !!recognition() && window.isSecureContext
const canRead = () => !!window.speechSynthesis && !!window.SpeechSynthesisUtterance

type InputProps = { onTranscript: (transcript: string) => void }
export function VoiceInput({ onTranscript }: InputProps) {
  const available = useSyncExternalStore(subscribe, canListen, unavailable)
  const [open, show] = useState(false)
  const [listening, listen] = useState(false)
  const [error, fail] = useState('')
  const current = useRef<Recognition | null>(null)
  const pop = useRef<HTMLDivElement>(null)
  const mic = useRef<HTMLButtonElement>(null)

  function dismiss() {
    const recorder = current.current
    current.current = null
    recorder?.abort()
    listen(false)
    fail('')
    show(false)
  }
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!pop.current?.contains(e.target as Node)) dismiss()
    }
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        dismiss()
        mic.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keys, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keys, true)
    }
  }, [open])
  useEffect(
    () => () => {
      const recorder = current.current
      current.current = null
      recorder?.abort()
    },
    [],
  )
  if (!available) return null
  function start(lang: string) {
    const Recognizer = recognition()
    if (!Recognizer || current.current) return
    fail('')
    try {
      const recorder = new Recognizer()
      recorder.lang = lang
      recorder.continuous = false
      recorder.interimResults = false
      current.current = recorder
      recorder.onresult = (event) => {
        if (recorder !== current.current) return
        const text = Array.from(event.results)
          .map((item) => item[0]?.transcript)
          .join(' ')
          .trim()
        if (!text) return
        current.current = null
        listen(false)
        show(false)
        onTranscript(text)
      }
      recorder.onerror = (event) => {
        if (recorder !== current.current) return
        current.current = null
        listen(false)
        fail(
          ['not-allowed', 'service-not-allowed'].includes(event.error)
            ? 'Allow microphone access in your browser or type your question.'
            : 'Couldn’t hear that. Try again or type your question.',
        )
      }
      recorder.onend = () => {
        if (recorder !== current.current) return
        current.current = null
        listen(false)
        fail('No speech detected. Try again or type your question.')
      }
      listen(true)
      recorder.start()
    } catch {
      current.current = null
      listen(false)
      fail('Voice input is unavailable in this browser. You can still type.')
    }
  }
  return (
    <div className={styles.voice} data-popup>
      <div ref={pop}>
        <button
          ref={mic}
          type="button"
          className={styles.mic}
          aria-label={listening ? 'Finish dictation' : 'Voice input'}
          aria-expanded={open}
          title={listening ? 'Finish dictation' : 'Voice input'}
          onClick={() => (listening ? current.current?.stop() : open ? dismiss() : show(true))}
        >
          {listening ? <Square size={14} fill="currentColor" /> : <Mic size={19} />}
        </button>
        {open && (
          <div className={styles.voiceMenu} role="group" aria-label="Dictation">
            <div>
              <strong>{listening ? 'Listening…' : 'Dictate your question'}</strong>
              <button type="button" aria-label="Close voice input" onClick={dismiss}>
                <X size={16} />
              </button>
            </div>
            {error && <span role="alert">{error}</span>}
            {listening ? (
              <button type="button" onClick={() => current.current?.stop()}>
                Finish dictation
              </button>
            ) : (
              <>
                <span>Your browser may process audio online. Review the text before sending.</span>
                <div>
                  <button type="button" onClick={() => start('en-IN')}>
                    English
                  </button>
                  <button type="button" lang="hi" onClick={() => start('hi-IN')}>
                    हिन्दी
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

let stopPrevious: (() => void) | undefined

export function ReadAloud({ text }: { text: string }) {
  const available = useSyncExternalStore(subscribe, canRead, unavailable)
  const [playing, play] = useState(false)
  const [failure, fail] = useState(false)
  const current = useRef<SpeechSynthesisUtterance | null>(null)
  useEffect(
    () => () => {
      if (current.current) {
        current.current = null
        stopPrevious = undefined
        window.speechSynthesis.cancel()
      }
    },
    [text],
  )
  if (!available) return null
  const label = playing ? 'Stop reading' : 'Read aloud'
  function speak() {
    const synth = window.speechSynthesis
    stopPrevious?.()
    if (playing) return
    const utterance = new SpeechSynthesisUtterance(text)
    const hindi = /[\u0900-\u097F]|\b(aapki|aapka|aapko|hain|hai|baje|aayegi)\b/i.test(text)
    utterance.lang = hindi ? 'hi-IN' : 'en-IN'
    const voice = synth
      .getVoices()
      .find((item) => item.lang.replace('_', '-').toLowerCase() === utterance.lang.toLowerCase())
    if (voice) utterance.voice = voice
    current.current = utterance
    const end = () => {
      if (current.current !== utterance) return
      current.current = null
      stopPrevious = undefined
      play(false)
    }
    stopPrevious = () => {
      end()
      synth.cancel()
    }
    utterance.onend = end
    utterance.onerror = () => {
      if (current.current === utterance) fail(true)
      end()
    }
    fail(false)
    play(true)
    try {
      synth.speak(utterance)
    } catch {
      end()
      fail(true)
    }
  }
  return (
    <>
      <button
        type="button"
        className={styles.read}
        aria-pressed={playing}
        title={label}
        aria-label={label}
        onClick={speak}
      >
        {playing ? <Square size={14} fill="currentColor" /> : <Volume2 size={17} />}
      </button>
      {failure && <small role="status">Read aloud is unavailable for this language.</small>}
    </>
  )
}
