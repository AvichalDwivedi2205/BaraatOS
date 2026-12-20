'use client'
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { WeddingForm } from '@/components/WeddingForm'
import { usePortfolio } from './usePortfolio'
import { Desk } from './Desk'

function Welcome({ user, mutate, busy }) {
  const [create, setCreate] = useState(
    () => new URLSearchParams(location.search).get('screen') === 'create',
  )
  const [error, fail] = useState('')
  const [copied, setCopied] = useState(false)
  return (
    <main className="app D host wrap startStudio">
      <div className="welcome">
        <div className="welcomeCopy">
          <div className="chatLogo">
            Baraat<span>OS</span>
          </div>
          {create ? (
            <div>
              <h1>Create a wedding</h1>
              <WeddingForm act={(action) => mutate('', action)} busy={busy} done={() => {}} />
              <button className="txt space" onClick={() => setCreate(false)}>
                Back
              </button>
            </div>
          ) : (
            <div>
              <span className="label">Private wedding workspace</span>
              <h1>Welcome, {user.name.split(' ')[0]}.</h1>
              <p>Create your first wedding or explore four sample celebrations with your own rehearsal.</p>
              <div className="inline">
                <button className="btn" disabled={busy} onClick={() => setCreate(true)}>
                  <Plus size={18} />
                  Create wedding
                </button>
                <button
                  className="btn secondary"
                  disabled={busy}
                  onClick={async () => {
                    try {
                      await mutate('', { type: 'rehearse', scene: 'several' }, 'weddings')
                    } catch (e) {
                      fail(e.message)
                    }
                  }}
                >
                  Explore sample weddings
                </button>
              </div>
              {error && <p role="alert">{error}</p>}
            </div>
          )}
          <div className="organizerIdentity">
            <p>To join a wedding, share your organizer ID with its owner.</p>
            <button
              className="txt"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(user.id)
                  setCopied(true)
                } catch {
                  window.prompt('Copy your organizer ID', user.id)
                }
              }}
            >
              {copied ? 'Copied' : 'Copy my organizer ID'}
            </button>
          </div>
        </div>
        <img className="art" src="/studio/procession.webp" alt="" />
      </div>
    </main>
  )
}

export default function Studio() {
  const { workspace, error, busy, offline, mutate, refresh } = usePortfolio()
  if (!workspace)
    return (
      <main className="studioLoading" role="status">
        <img src="/studio/parakeets.webp" width="118" alt="" />
        <h1>{error ? 'Couldn’t open your workspace' : 'BaraatOS'}</h1>
        {error && (
          <>
            <p>{error}</p>
            <button className="btn" onClick={() => refresh(true)}>
              Try again
            </button>
          </>
        )}
      </main>
    )
  if (!workspace.data.list.length) return <Welcome user={workspace.data.user} mutate={mutate} busy={busy} />
  return (
    <Desk key={workspace.generation} workspace={workspace} busy={busy} offline={offline} mutate={mutate} />
  )
}
