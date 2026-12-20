'use client'
import { useState } from 'react'
import { CalendarDays, MailOpen } from 'lucide-react'
import { readPortfolio, request, writeWedding } from './Studio/api'
import style from './DemoEntry.module.css'

export default function DemoEntry({ signIn }: { signIn: string }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  async function enter(role: 'guest' | 'host') {
    if (busy) return
    setError('')
    setBusy(role)
    try {
      const launch = await request<{ signedIn?: boolean }>('/api/demo', {})
      if (launch.signedIn || role === 'host') {
        location.assign('/organizer?screen=weddings&wedding=all')
        return
      }
      const data = await readPortfolio()
      if ('unchanged' in data) throw Error()
      const mira = data.list.find((w) => w.demo && w.code === 'mira')
      if (!mira) throw Error()
      const { result } = await writeWedding(data, mira.id, { type: 'invite', guestId: 'riya' })
      if (!result?.invitation) throw Error()
      location.assign(result.invitation)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Could not open the demo. Please try again.')
      setBusy('')
    }
  }
  return (
    <main className={style.entry}>
      <div className={style.intro}>
        <div className={style.birds} aria-hidden="true" />
        <h1>
          Baraat<span>OS</span>
        </h1>
        <p className={style.kicker}>Jaipur &ensp; · &ensp; Four weddings &ensp; · &ensp; One afternoon</p>
        <p className={style.story}>
          Riya’s train is late. Rain is on the way.
          <br />
          Can you get her to Mira and Arjun’s wedding by five?
        </p>
        <div className={style.actions}>
          <button disabled={!!busy} onClick={() => enter('host')}>
            <CalendarDays size={19} />
            {busy === 'host' ? 'Opening weddings…' : 'Try as organizer'}
          </button>
          <button disabled={!!busy} onClick={() => enter('guest')}>
            <MailOpen size={19} />
            {busy === 'guest' ? 'Opening invitation…' : 'Open Riya’s invitation'}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <p className={style.note}>Private six-hour demo · Use sample data only</p>
        <a href={signIn} target="_top">
          Sign in with ChatGPT for your own workspace
        </a>
      </div>
      <div className={style.art} aria-hidden="true" />
    </main>
  )
}
