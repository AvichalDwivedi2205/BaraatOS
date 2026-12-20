import { useEffect, useId, useState } from 'react'
import {
  Armchair,
  CircleAlert,
  CloudRain,
  HeartHandshake,
  Link2,
  Pencil,
  Plus,
  Ruler,
  Sparkles,
  Theater,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react'
import { hallName } from '@/lib/locations'
import { useDesk } from './context'
import { Panel } from './Elements'
import { RuleMap } from './RuleMap'
import {
  clashes,
  distances,
  examples,
  families,
  incomplete,
  invited,
  kinds,
  measure,
  members,
  moved,
  parseParty,
  partyKey,
  partyName,
  ruleText,
  sameRules,
  savedRules,
} from './seatRules'
import styles from './Relationships.module.css'

export const ruleIcons = {
  apart: Ruler,
  together: UsersRound,
  caregiver: HeartHandshake,
  nearby: Link2,
  stage: Theater,
}

// Unapproved rules survive moving between tools in this tab.
const drafts = new Map()

export function RuleChip({ w, party, tone }) {
  return (
    <span className={styles.chip} data-tone={tone}>
      {partyName(w, party)}
    </span>
  )
}

export function RuleCard({ w, rule, check, index, focused, fresh, clash, onFocus, onEdit, onRemove }) {
  const Icon = ruleIcons[rule.kind]
  const spec = kinds[rule.kind]
  const tone = (i) => (rule.kind === 'apart' ? (i ? 'b' : 'a') : 'g')
  const Main = onFocus ? 'button' : 'div'
  return (
    <li className={styles.rule} data-focused={focused || undefined} data-clash={clash || undefined} data-fresh={fresh || undefined}>
      <Main
        className={styles.ruleMain}
        aria-pressed={onFocus ? !!focused : undefined}
        onClick={onFocus}
        aria-label={onFocus ? ruleText(w, rule) + '. ' + (spec.required ? 'Required' : 'Preferred') + (check ? '. ' + check.detail : '') : undefined}
      >
        <span className={styles.ruleIcon} aria-hidden="true">
          <Icon size={18} />
        </span>
        <span className={styles.ruleBody}>
          <span className={styles.ruleKind}>
            {spec.label}
            <small>{spec.required ? 'Required' : 'Preferred'}</small>
            {fresh && <small className={styles.freshTag}>From your request</small>}
          </span>
          <span className={styles.parties}>
            {rule.parties.map((p, i) => (
              <RuleChip key={partyKey(p) + i} w={w} party={p} tone={tone(i)} />
            ))}
            {rule.kind === 'apart' && (
              <span className={styles.metres}>{rule.metres ? '≥ ' + rule.metres + ' m' : 'Different tables'}</span>
            )}
          </span>
          {check && (
            <span className={styles.status} data-state={check.state}>
              <i aria-hidden="true" />
              {check.state === 'met' ? 'Met' : check.state === 'missed' ? (spec.required ? 'Not met' : 'Not yet') : 'Open'} ·{' '}
              {check.detail}
            </span>
          )}
        </span>
      </Main>
      {onRemove && (
        <div className={styles.ruleActions}>
          <button aria-label={'Edit rule ' + (index + 1) + ': ' + ruleText(w, rule)} onClick={onEdit}>
            <Pencil size={16} />
          </button>
          <button className={styles.remove} aria-label={'Remove rule ' + (index + 1) + ': ' + ruleText(w, rule)} onClick={onRemove}>
            <Trash2 size={16} />
          </button>
        </div>
      )}
    </li>
  )
}

function PartySelect({ w, eventId, value, onChange, guestsOnly, label, taken }) {
  const fams = families(w, eventId)
  const people = [...invited(w, eventId)].sort((a, b) => a.name.localeCompare(b.name))
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">{guestsOnly ? 'Choose a guest' : 'Choose a guest or family'}</option>
        {!guestsOnly && (
          <optgroup label="Families">
            {fams.map((f) => (
              <option key={f.name} value={'f:' + f.name} disabled={taken.includes('f:' + f.name) && value !== 'f:' + f.name}>
                {f.name} family · {f.size}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="Guests">
          {people.map((g) => (
            <option key={g.id} value={'g:' + g.id} disabled={taken.includes('g:' + g.id) && value !== 'g:' + g.id}>
              {g.name}
              {g.stepFree ? ' · step-free' : ''}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  )
}

function Builder({ w, eventId, initial, onAdd, onCancel }) {
  const [kind, setKind] = useState(initial?.kind ?? 'apart')
  const [slots, setSlots] = useState(() => initial?.parties.map(partyKey) ?? ['', ''])
  const [gap, setGap] = useState(initial?.kind === 'apart' ? initial.metres ?? 0 : 8)
  const id = useId()
  const spec = kinds[kind]
  const rule = {
    kind,
    parties: slots.map(parseParty).filter(Boolean),
    ...(kind === 'apart' ? { metres: gap } : {}),
  }
  const ready = !incomplete(rule) && rule.parties.length === slots.length
  const names = {
    apart: ['First guest or family', 'Second guest or family'],
    caregiver: ['Guest', 'Caregiver'],
  }[kind]
  function choose(next) {
    setKind(next)
    const want = Math.max(kinds[next].min, next === 'together' || next === 'nearby' ? 2 : 1)
    setSlots((old) => {
      const kept = old.slice(0, kinds[next].max).map((v) => (kinds[next].guestsOnly && v.startsWith('f:') ? '' : v))
      while (kept.length < want) kept.push('')
      return kept
    })
  }
  return (
    <form
      className={styles.builder}
      aria-labelledby={id}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onCancel()
        }
      }}
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onAdd(rule)
      }}
    >
      <h3 id={id}>{initial ? 'Edit rule' : 'Add a rule'}</h3>
      <fieldset className={styles.kinds}>
        <legend>Rule</legend>
        {Object.entries(kinds).map(([k, s]) => {
          const Icon = ruleIcons[k]
          return (
            <label key={k} data-on={k === kind || undefined}>
              <input type="radio" name={id + 'kind'} value={k} checked={k === kind} onChange={() => choose(k)} />
              <Icon size={17} aria-hidden="true" />
              {s.label}
            </label>
          )
        })}
      </fieldset>
      <p className={styles.hint}>{spec.hint}</p>
      <div className={styles.slots}>
        {slots.map((value, i) => (
          <div className={styles.slot} key={i}>
            <PartySelect
              w={w}
              eventId={eventId}
              value={value}
              guestsOnly={spec.guestsOnly}
              taken={slots}
              label={names?.[i] || (kind === 'together' ? (i ? 'And' : 'Seat together') : i ? 'And' : 'Guest or family')}
              onChange={(v) => setSlots((old) => old.map((x, j) => (j === i ? v : x)))}
            />
            {slots.length > Math.max(spec.min, 1) && (
              <button
                type="button"
                className={styles.dropSlot}
                aria-label={'Remove ' + (value ? partyName(w, parseParty(value)) : 'empty choice')}
                onClick={() => setSlots((old) => old.filter((_, j) => j !== i))}
              >
                <X size={16} />
              </button>
            )}
          </div>
        ))}
        {slots.length < spec.max && spec.max > 2 && (
          <button type="button" className="txt" onClick={() => setSlots((old) => [...old, ''])}>
            <Plus size={16} />
            {kind === 'together' ? 'Add a friend or family' : 'Add another'}
          </button>
        )}
      </div>
      {kind === 'apart' && (
        <fieldset className={styles.distance}>
          <legend>Minimum distance between their tables</legend>
          <div>
            {[...new Set([0, ...distances, initial?.metres ?? 0])].sort((a, b) => a - b).map((m) => (
              <label key={m} data-on={m === gap || undefined}>
                <input type="radio" name={id + 'gap'} checked={m === gap} onChange={() => setGap(m)} />
                {m ? m + ' m' : 'Different tables'}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className={styles.builderActions}>
        <button className="btn" disabled={!ready}>
          {initial ? 'Save rule' : 'Add rule'}
        </button>
        <button type="button" className="txt" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function Request({ w, eventId, eventName, busy, onAsk, error }) {
  const [text, setText] = useState('')
  const id = useId()
  const ask = () => {
    const value = text.trim()
    if (value && !busy) onAsk(value).then((ok) => ok && setText(''))
  }
  return (
    <section className={styles.request} aria-labelledby={id}>
      <h3 id={id}>
        <Sparkles size={17} aria-hidden="true" />
        Ask for a seating change
      </h3>
      <div className={styles.composer}>
        <textarea
          rows={2}
          maxLength={240}
          value={text}
          aria-describedby={id + 'scope'}
          placeholder="e.g. Keep two families at least 8 m apart"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              ask()
            }
            if (e.key === 'Escape' && text) {
              e.stopPropagation()
              setText('')
            }
          }}
        />
        <button className="btn" disabled={busy || !text.trim()} onClick={ask}>
          Preview
        </button>
      </div>
      <p id={id + 'scope'} className={styles.hint}>
        Applies to the {eventName.toLowerCase()} only. Say who and where. Reasons aren’t needed and aren’t saved.
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.examples} role="group" aria-label="Example requests">
        {examples(w, eventId).map((x) => (
          <button key={x} type="button" onClick={() => setText(x)}>
            {x}
          </button>
        ))}
      </div>
    </section>
  )
}

export function Relationships() {
  const { w, ev, hall, doIt, busy, offline, notice } = useDesk()
  const place = hall(ev.hallId)
  const key = w.id + ':' + ev.id
  const saved = savedRules(w, ev.id)
  const stored = drafts.get(key)
  const [draft, setDraft] = useState(stored?.draft ?? saved)
  const [preview, setPreview] = useState(stored?.preview ?? null)
  const [fresh, setFresh] = useState(-1)
  const [focus, setFocus] = useState(0)
  const [table, setTable] = useState(null)
  const [editing, setEditing] = useState(null)
  const adding = editing === -1
  const [error, setError] = useState('')
  const [working, setWorking] = useState('')
  const savedText = JSON.stringify(saved)
  const [seen, setSeen] = useState(savedText)
  // Adopt rules another organizer approved unless this draft has its own edits.
  if (seen !== savedText) {
    setSeen(savedText)
    if (JSON.stringify(draft) === seen) {
      setDraft(saved)
      setEditing(null)
      setPreview(null)
    }
  }
  const dirty = !sameRules(draft, saved)
  useEffect(() => {
    if (dirty || preview) drafts.set(key, { draft, preview })
    else drafts.delete(key)
  }, [key, draft, preview, dirty])
  if (!place) return null
  const current = w.assignments.filter((a) => a.eventId === ev.id && a.hallId === place.id)
  // A preview is read-only; any approved change to the wedding since then makes it stale.
  const outdated = !!preview && preview.revision !== w.revision
  const stale = !!preview && (outdated || !sameRules(preview.rules, draft))
  const live = preview && !stale
  const shown = live ? preview.assignments : current
  const checks = draft.map((rule) => measure(w, ev.id, place, shown, rule))
  const found = clashes(w, ev.id, draft)
  const clashed = new Set(found.flatMap((c) => c.rules))
  const focused = draft[focus] ? focus : -1
  const required = draft.filter((r) => kinds[r.kind].required)
  const missed = draft.filter((r, i) => kinds[r.kind].required && checks[i].state === 'missed').length
  const shift = live ? moved(current, preview.assignments) : 0
  const lock = busy || offline || !!working || editing !== null

  function edit(next, focusAt) {
    setDraft(next)
    setFresh(-1)
    setError('')
    setFocus(focusAt ?? Math.min(focus, next.length - 1))
  }
  async function ask(text) {
    if (lock) return false
    setWorking(text ? 'text' : 'preview')
    setError('')
    try {
      const out = await doIt({ type: 'previewSeats', eventId: ev.id, rules: draft, ...(text ? { text } : {}) }, true)
      const result = out?.seatPreview
      if (!result) throw new Error(out?.message || 'The seating preview did not finish. Try again.')
      const added = result.rules.length > draft.length
      if (text && !added) {
        setError(out.message || 'That request didn’t become a seating rule. Name the guests or families and where they should sit.')
        return false
      }
      setDraft(result.rules)
      setPreview(result)
      setFresh(added ? result.rules.length - 1 : -1)
      if (added) setFocus(result.rules.length - 1)
      return true
    } catch (e) {
      setError(e?.message || 'The seating preview did not finish. Try again.')
      return false
    } finally {
      setWorking('')
    }
  }
  async function approve() {
    if (lock || !live || preview.conflict) return
    setWorking('approve')
    setError('')
    try {
      const out = await doIt(
        {
          type: 'approveSeats',
          eventId: ev.id,
          rules: preview.rules,
          revision: preview.revision,
          assignments: preview.assignments,
        },
        true,
      )
      setPreview(null)
      setFresh(-1)
      drafts.delete(key)
      notice(out?.message || 'Seating approved · ' + shift + ' guest' + (shift === 1 ? '' : 's') + ' moved')
    } catch (e) {
      setError(e?.message || 'Seating was not approved. Preview again to see the latest plan.')
    } finally {
      setWorking('')
    }
  }
  function discard() {
    setDraft(saved)
    setPreview(null)
    setFresh(-1)
    setError('')
    setFocus(0)
    drafts.delete(key)
  }
  const tableGuests = table
    ? shown
        .filter((a) => a.table === table)
        .sort((a, b) => a.seat - b.seat)
        .map((a) => ({ ...a, g: w.guests.find((g) => g.id === a.guestId) }))
    : []
  const rule = draft[focused]
  const tone = (guestId) => {
    if (!rule) return undefined
    const i = rule.parties.findIndex((p) => members(w, ev.id, p).some((g) => g.id === guestId))
    return i < 0 ? undefined : rule.kind === 'apart' ? (i ? 'b' : 'a') : 'g'
  }
  const conflict = live && preview.conflict
  return (
    <div className={styles.layout} inert={working === 'approve' || undefined}>
      <Panel cls={styles.editor}>
        <Request
          w={w}
          eventId={ev.id}
          eventName={ev.name}
          busy={lock}
          error={working ? '' : error}
          onAsk={(text) => ask(text)}
        />
        <div className={styles.rulesHead}>
          <h3>
            Rules for the {ev.name.toLowerCase()}
            <small>
              {draft.length
                ? required.length + ' required · ' + (draft.length - required.length) + ' preferred'
                : 'No rules yet'}
            </small>
          </h3>
          {!adding && (
            <button className="txt" onClick={() => setEditing(-1)} disabled={lock}>
              <Plus size={17} />
              Add rule
            </button>
          )}
        </div>
        {adding && (
          <Builder
            w={w}
            eventId={ev.id}
            onCancel={() => setEditing(null)}
            onAdd={(r) => {
              edit([...draft, r], draft.length)
              setEditing(null)
            }}
          />
        )}
        {draft.length > 0 ? (
          <ol className={styles.rules} aria-label="Seating rules">
            {draft.map((r, i) => editing === i ? (
              <li key={i}>
                <Builder
                  w={w}
                  eventId={ev.id}
                  initial={r}
                  onCancel={() => setEditing(null)}
                  onAdd={(next) => {
                    edit(draft.map((item, j) => j === i ? next : item), i)
                    setEditing(null)
                  }}
                />
              </li>
            ) : (
              <RuleCard
                key={i + ':' + JSON.stringify(r)}
                w={w}
                rule={r}
                index={i}
                check={checks[i]}
                focused={i === focused}
                fresh={i === fresh}
                clash={clashed.has(i)}
                onFocus={() => setFocus(i)}
                onEdit={() => setEditing(i)}
                onRemove={lock ? undefined : () => edit(draft.filter((_, j) => j !== i))}
              />
            ))}
          </ol>
        ) : (
          !adding && (
            <p className={styles.empty}>
              Add who should sit together, apart or close to someone. Rules stay with the organizers. Guests only see
              their own table.
            </p>
          )
        )}
        <p className={styles.rain}>
          <CloudRain size={17} aria-hidden="true" />
          <span>
            These rules stay with the {ev.name.toLowerCase()}. If rain moves it indoors, BaraatOS rechecks
            every rule in the new hall before you approve the move.
          </span>
        </p>
      </Panel>
      <Panel cls={styles.preview}>
        <div className={styles.previewHead}>
          <div>
            <span className="label">{live ? 'Preview · Not saved' : dirty ? 'Current seating · Rules changed' : 'Current seating'}</span>
            <h2>{hallName(place)}</h2>
          </div>
          {live && (
            <span className={styles.moves}>
              <Armchair size={16} aria-hidden="true" />
              {shift} moved
            </span>
          )}
        </div>
        {(found.length > 0 || conflict) && (
          <div className={styles.conflict} role="alert">
            <CircleAlert size={19} aria-hidden="true" />
            <div>
              <strong>These rules can’t all be met</strong>
              {conflict && <p>{conflict}</p>}
              {found.map((c) => (
                <p key={c.rules.join()}>{c.text}</p>
              ))}
              <div className={styles.fixes}>
                {[...new Set(found.flatMap((c) => c.rules))].map((i) => (
                  <button key={i} className="txt" onClick={() => edit(draft.filter((_, j) => j !== i))} disabled={lock}>
                    Remove “{ruleText(w, draft[i])}”
                  </button>
                ))}
                {conflict && fresh >= 0 && !found.length && (
                  <button className="txt" onClick={() => edit(draft.filter((_, j) => j !== fresh))} disabled={lock}>
                    Remove the rule from your request
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        <RuleMap
          w={w}
          eventId={ev.id}
          hall={place}
          assignments={shown}
          rule={rule}
          check={checks[focused]}
          table={table}
          onTable={setTable}
          label={(live ? 'Preview of ' : 'Current seating in ') + place.name}
        />
        <div className={styles.legend} aria-hidden="true">
          {rule?.kind === 'apart' ? (
            <>
              <span data-tone="a">{partyName(w, rule.parties[0])}</span>
              <span data-tone="b">{partyName(w, rule.parties[1])}</span>
            </>
          ) : rule ? (
            <span data-tone="g">{kinds[rule.kind].label}</span>
          ) : null}
          <span data-tone="seat">Seated guest</span>
        </div>
        {table ? (
          <div className={styles.inspector} aria-live="polite">
            <div className={styles.inspectorHead}>
              <strong>Table {table}</strong>
              <button className="txt" onClick={() => setTable(null)}>
                Close <X size={15} />
              </button>
            </div>
            {tableGuests.length ? (
              <ul>
                {tableGuests.map((a) => (
                  <li key={a.guestId} data-tone={tone(a.guestId)}>
                    <span>{a.seat}</span>
                    {a.g?.name || 'Guest'}
                    {a.g?.stepFree && <small>Step-free</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No one seated here.</p>
            )}
          </div>
        ) : (
          <p className={styles.mapHint}>Select a table to see who sits there. Choose a rule to show it on the plan.</p>
        )}
        {live && preview.tradeoffs.length > 0 && (
          <div className={styles.tradeoffs}>
            <h3>Trade-offs</h3>
            <ul>
              {preview.tradeoffs.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        )}
        <div className={styles.decide}>
          {stale && (
            <p className={styles.staleNote} role="status">
              {outdated
                ? 'The wedding changed after this preview. Preview again before approving.'
                : 'Rules changed after this preview.'}
            </p>
          )}
          {live && !conflict && !found.length && (
            <p className={styles.summaryLine} data-warn={missed > 0 || undefined}>
              {shift} guest{shift === 1 ? '' : 's'} change seats ·{' '}
              {missed
                ? missed + ' required rule' + (missed === 1 ? '' : 's') + ' not met here. Approval rechecks every rule.'
                : required.length
                  ? 'All required rules met'
                  : 'No required rules'}
            </p>
          )}
          <div className={styles.decideActions}>
            {live ? (
              <button className="btn" onClick={approve} disabled={lock || !!conflict || found.length > 0}>
                {working === 'approve' ? 'Approving…' : 'Approve seating'}
              </button>
            ) : (
              <button className="btn" onClick={() => ask()} disabled={lock || found.length > 0 || draft.some(incomplete)}>
                {working === 'preview' || working === 'text' ? 'Checking seats…' : preview ? 'Preview again' : 'Preview seating'}
              </button>
            )}
            {(dirty || preview) && (
              <button className="txt" onClick={discard} disabled={lock}>
                Discard changes
              </button>
            )}
          </div>
          <small>Nothing changes until you approve. Guests see only their own table and seat.</small>
        </div>
      </Panel>
    </div>
  )
}

// Rule checks for a proposed plan, such as an indoor move on a rainy evening.
export function RuleSummary({ w, eventId, hall, assignments }) {
  const rules = savedRules(w, eventId)
  if (!rules.length || !hall) return null
  const checks = rules.map((r) => measure(w, eventId, hall, assignments, r))
  const kept = checks.filter((c, i) => c.state === 'met' || !kinds[rules[i].kind].required).length
  return (
    <section className={styles.summary} aria-label={'Seating rules in ' + hall.name}>
      <div className={styles.rulesHead}>
        <h3>
          Seating rules in {hall.name}
          <small>
            {kept} of {rules.length} kept · Rechecked after the move
          </small>
        </h3>
      </div>
      <ol className={styles.rules}>
        {rules.map((r, i) => (
          <RuleCard key={i} w={w} rule={r} index={i} check={checks[i]} />
        ))}
      </ol>
    </section>
  )
}

export function ruleTally(w, eventId, hall, assignments) {
  const rules = savedRules(w, eventId)
  if (!rules.length || !hall) return null
  const checks = rules.map((r) => measure(w, eventId, hall, assignments, r))
  const required = rules.filter((r) => kinds[r.kind].required)
  const met = rules.filter((r, i) => kinds[r.kind].required && checks[i].state === 'met').length
  return { rules: rules.length, required: required.length, met }
}

export function tallyText(t) {
  if (!t) return ''
  const preferred = t.rules - t.required
  return t.required
    ? t.met + ' of ' + t.required + ' kept' + (preferred ? ' · ' + preferred + ' preferred' : '')
    : preferred + ' preference' + (preferred === 1 ? '' : 's') + ' rechecked'
}
