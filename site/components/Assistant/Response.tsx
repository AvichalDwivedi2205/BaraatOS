'use client'
import { useEffect, useState, type ReactNode } from 'react'
import { Check, CircleAlert, LoaderCircle } from 'lucide-react'
import { ReadAloud } from './Voice'
import type { Tool } from './stream'
import styles from './assistant.module.css'

// Smooth a burst of tokens without cutting a Hindi syllable or waiting for
// the rest of the stream. Keep motion off for stored replies and reduced motion.
function useRevealedText(text: string, animate: boolean) {
  const [shown, setShown] = useState(() => (animate ? '' : text))
  useEffect(() => {
    if (!animate || !text || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame = 0
    function paint() {
      setShown((current) => {
        if (!text.startsWith(current)) return text
        const remainder = text.slice(current.length)
        return current + (remainder.match(/^\s*\S+\s*/u)?.[0] || remainder)
      })
      frame++
      if (frame >= 24) {
        clearInterval(handle)
        setShown(text)
      }
    }
    const handle = setInterval(paint, 32)
    paint()
    return () => clearInterval(handle)
  }, [text, animate])
  if (
    !animate ||
    !text ||
    !text.startsWith(shown) ||
    (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  )
    return text
  return shown || text.match(/^\s*\S+\s*/u)?.[0] || text
}

type Props = {
  source?: string
  text: string
  tools?: Tool[]
  pending?: boolean
  animate?: boolean
  children?: ReactNode
  after?: ReactNode
  card?: ReactNode
  view?: string
  onResize?: () => void
}
export function Response({
  source = 'lookup',
  text,
  tools = [],
  pending = false,
  animate = false,
  children,
  after,
  card,
  view,
  onResize,
}: Props) {
  const visible = useRevealedText(text, animate || pending)
  const complete = !pending && visible === text
  // A verified view stays in place even as more wording arrives beneath it.
  const resizeKey = view || visible
  useEffect(() => {
    onResize?.()
  }, [resizeKey, complete, tools.length, onResize])
  return (
    <div
      className={styles.response}
      data-view={view}
      data-source={complete ? source : undefined}
      data-answer={complete ? 'complete' : text ? 'streaming' : 'checking'}
      aria-busy={!complete}
    >
      {tools.length > 0 && (
        <ul className={styles.activity} aria-label="Plan checks">
          {tools.map(({ name, label, status }, index) => (
            <li key={name + '-' + index} data-tool={name} data-status={status}>
              {status === 'running' ? (
                <LoaderCircle size={16} className={styles.spin} aria-label="Checking" />
              ) : status === 'done' ? (
                <Check size={16} strokeWidth={2.4} aria-label="Done" />
              ) : (
                <CircleAlert size={16} aria-label="Unavailable" />
              )}
              {label}
            </li>
          ))}
        </ul>
      )}
      {!text && !tools.length && pending && (
        <div className={styles.wait}>
          <LoaderCircle size={16} className={styles.spin} aria-hidden />
          Checking the plan…
        </div>
      )}
      {card}
      {view === 'schedule'
        ? complete && (
            <details className={styles.scheduleText}>
              <summary>Read schedule</summary>
              <p dir="auto">{visible}</p>
            </details>
          )
        : visible && (
            <p className={complete ? '' : styles.streaming} dir="auto">
              {visible}
            </p>
          )}
      {complete && (
        <>
          <div className={styles.footer}>
            {children}
            <ReadAloud text={text} />
          </div>
          {after}
        </>
      )}
    </div>
  )
}
