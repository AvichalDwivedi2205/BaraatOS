import { useState } from 'react'
import { Copy } from 'lucide-react'
import { useDesk } from './context'
import { Title, Panel, Btn } from './Elements'

export function Organizers() {
  const { w, members, owners, user, run, busy } = useDesk()
  const owner = owners.includes(w.id)
  const [id, setId] = useState('')
  const [remove, confirm] = useState('')
  if (user.id.startsWith('demo:')) return <p>Organizer assignments are available in a signed-in workspace.</p>
  return (
    <section className="studioMembers">
      <h2>Organizers</h2>
      <p className="hint">
        {owner
          ? 'You own this wedding. Assigned organizers can edit plans, issue guest links and approve changes.'
          : 'You’re an assigned organizer. Only the owner can manage access.'}
      </p>
      <div className="organizerIdentity">Your ID · {user.id}</div>
      {owner && (
        <>
          {(members[w.id] || []).map((userId) => (
            <div className="memberLine" key={userId}>
              <span>{userId}</span>
              {remove === userId ? (
                <div className="inline">
                  <button
                    type="button"
                    disabled={busy}
                    className="txt"
                    onClick={async () => {
                      await run({ type: 'member', userId, remove: true })
                      confirm('')
                    }}
                  >
                    Confirm removal
                  </button>
                  <button type="button" className="txt" onClick={() => confirm('')}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" className="txt" onClick={() => confirm(userId)}>
                  Remove
                </button>
              )}
            </div>
          ))}
          <form
            className="fields"
            onSubmit={async (e) => {
              e.preventDefault()
              if (await run({ type: 'member', userId: id.trim(), remove: false })) setId('')
            }}
          >
            <label>
              Organizer ID
              <input value={id} onChange={(e) => setId(e.target.value)} required maxLength={256} />
            </label>
            <p className="hint">Ask them to copy their ID from the organizer menu or welcome screen.</p>
            <button disabled={busy || !id.trim()} className="btn secondary">
              Assign organizer
            </button>
          </form>
        </>
      )}
    </section>
  )
}

export function InviteAccess({ children }) {
  const { g, run, busy, notice, user } = useDesk()
  const [url, setUrl] = useState('')
  const [confirm, ask] = useState(false)
  const [revoked, setRevoked] = useState(false)
  return (
    <>
      <Title title={g.name + '’s invitation'} back="people" />
      <div className="two">
        <Panel title={revoked ? 'Access revoked' : 'Private invitation'}>
          <p>
            Anyone with the link can view and update {g.name}’s invitation. Share it only with this guest.
          </p>
          {url ? (
            <div className="fields space">
              <label>
                Private invitation link
                <input readOnly value={url} onFocus={(e) => e.target.select()} />
              </label>
              <div className="inline">
                <Btn
                  click={async () => {
                    try {
                      await navigator.clipboard.writeText(url)
                      notice('Private link copied')
                    } catch {
                      window.prompt('Copy the private link', url)
                    }
                  }}
                >
                  <Copy size={16} />
                  Copy link
                </Btn>
                <a className="btn secondary" href={url} target="_blank" rel="noopener noreferrer">
                  Open private link
                </a>
              </div>
            </div>
          ) : (
            <div className="inline space">
              <Btn
                disabled={busy}
                click={async () => {
                  const result = await run({ type: 'invite', guestId: g.id })
                  if (result?.invitation) {
                    setUrl(location.origin + result.invitation)
                    setRevoked(false)
                  }
                }}
              >
                Create private link
              </Btn>
            </div>
          )}
          <p className="hint space">
            {user.id.startsWith('demo:')
              ? 'This link expires with your demo.'
              : 'Links expire after seven days.'}{' '}
            Copy this link before leaving the page.
          </p>
          <div className="inline space">
            <Btn secondary to="invite" id={g.id}>
              Open invitation
            </Btn>
            <Btn secondary to="today" id={g.id}>
              Preview today
            </Btn>
          </div>
          {!revoked && (
            <details open={confirm} onToggle={(e) => ask(e.currentTarget.open)}>
              <summary>Revoke access</summary>
              <p>This closes all existing links and active guest sessions for {g.name}.</p>
              <button
                className="btn space"
                disabled={busy}
                onClick={async () => {
                  if (await run({ type: 'revoke', guestId: g.id })) {
                    ask(false)
                    setUrl('')
                    setRevoked(true)
                  }
                }}
              >
                Confirm revocation
              </button>
            </details>
          )}
        </Panel>
        {children}
      </div>
    </>
  )
}
