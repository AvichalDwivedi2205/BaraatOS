// UI checks for relationship seating: the organizer's examples must be
// requests the server accepts, and the editor's measurements must agree with
// the server's own checks of the same plan.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clashes, examples, kinds, measure, ruleText } from '../components/Studio/seatRules'
import { project, updateConsent } from '../lib/guest-view'
import type { SeatRule, Wedding } from '../lib/types'
import { hosted } from '../server/hosted'
import { rehearsal } from '../server/rehearsal'
import { parseSeatRule, seatReview } from '../server/seating'
import { perform } from '../server/workflow'

const reasons = /\b(because|hate|dislike|fight|feud|never|avoid)\b/i
const preview = (w: Wedding, eventId: string, rules: SeatRule[]) =>
  seatReview(w, { type: 'previewSeats', eventId, rules } as never).seatPreview!

test('every example request parses into one rule without a reason', async () => {
  const list = await rehearsal('rain', hosted)
  for (const w of list)
    for (const event of w.events.filter((e) => e.seated)) {
      const asked = examples(w, event.id)
      assert.ok(asked.length >= 4, w.couple + ' ' + event.id + ' offers examples')
      for (const text of asked) {
        assert.doesNotMatch(text, reasons)
        const rule = parseSeatRule(w, event.id, text)
        assert.ok(kinds[rule.kind], text)
        assert.ok(rule.parties.length >= kinds[rule.kind].min, text)
      }
    }
})

test('a longer caregiver name stays in the second field when editing a request', async () => {
  const [w] = await rehearsal('rain', hosted)
  const rule = parseSeatRule(w, 'reception', 'Seat Riya Shah next to caregiver Aarav Mehta')
  assert.deepEqual(rule.parties[0], { guestId: 'riya' })
})

test('required rules the planner keeps are shown as met, with the server distance', async () => {
  const [w] = await rehearsal('rain', hosted)
  for (const text of examples(w, 'reception')) {
    const rule = parseSeatRule(w, 'reception', text)
    if (!kinds[rule.kind].required) continue
    const plan = preview(w, 'reception', [rule])
    assert.equal(plan.conflict, undefined, text)
    const hall = w.halls.find((h) => h.id === plan.assignments[0].hallId)!
    const check = measure(w, 'reception', hall, plan.assignments, plan.rules[0])
    assert.equal(check.state, 'met', ruleText(w, rule) + ': ' + check.detail)
    if (rule.kind === 'apart') {
      const kept = plan.tradeoffs.find((t) => t.startsWith('Kept apart'))
      const server = kept?.match(/([\d.]+) m/)?.[1]
      assert.ok(server, 'the server reports the separation')
      assert.ok(check.detail.includes(server + ' m'), check.detail + ' matches ' + kept)
    }
  }
})

test('rules that contradict each other are flagged before preview', async () => {
  const [w] = await rehearsal('rain', hosted)
  const one = w.guests.find((g) => g.rsvp === 'attending' && g.family)!
  const two = w.guests.find((g) => g.rsvp === 'attending' && g.family && g.family !== one.family)!
  const apart: SeatRule = {
    kind: 'apart',
    parties: [{ family: one.family! }, { family: two.family! }],
    metres: 8,
  }
  const friends: SeatRule = { kind: 'together', parties: [{ guestId: one.id }, { guestId: two.id }] }
  const crowd: SeatRule = { kind: 'together', parties: [{ family: one.family! }, { family: two.family! }] }
  assert.deepEqual(clashes(w, 'reception', [apart]), [])
  assert.deepEqual(clashes(w, 'reception', [friends]), [])
  assert.equal(clashes(w, 'reception', [apart, friends]).length, 1, 'apart families cannot share a table')
  assert.ok(clashes(w, 'reception', [crowd]).length, 'two families of eight cannot fit one table')
  assert.ok(
    clashes(w, 'reception', [
      { kind: 'apart', parties: [{ family: one.family! }, { family: one.family! }], metres: 5 },
    ]).length,
  )
})

test('approved rules survive the rain move and guests see only their table', async () => {
  const [w] = await rehearsal('rain', hosted)
  const rules = examples(w, 'reception')
    .slice(0, 3)
    .map((text) => parseSeatRule(w, 'reception', text))
  const plan = preview(w, 'reception', rules)
  assert.equal(plan.conflict, undefined)
  // Through the workflow, as the Studio does, so open proposals are replanned with the rules.
  await perform(
    w,
    {
      type: 'approveSeats',
      eventId: 'reception',
      rules: plan.rules,
      revision: plan.revision,
      assignments: plan.assignments,
    } as never,
    hosted,
  )
  const move = w.proposals.find((p) => p.status === 'pending' && p.eventId === 'reception')!
  await perform(w, { type: 'approve', proposalId: move.id, key: 'move' } as never, hosted)
  const event = w.events.find((e) => e.id === 'reception')!
  const hall = w.halls.find((h) => h.id === event.hallId)!
  assert.equal(hall.indoor, true, 'the reception moved indoors')
  const seats = w.assignments.filter((a) => a.eventId === 'reception' && a.hallId === hall.id)
  for (const rule of w.seatRules!.reception)
    assert.equal(measure(w, 'reception', hall, seats, rule).state, 'met', ruleText(w, rule))
  const view = project(w, 'riya', 'test')!
  const table = view.tables?.find((t) => t.eventId === 'reception')
  assert.ok(table, 'Riya sees her approved table')
  assert.equal(table.left, (table.seat % 8) + 1)
  assert.equal(table.right, ((table.seat + 6) % 8) + 1)
  assert.equal(table.places.find((p) => p.seat === table.seat)?.name, undefined)
  assert.equal(view.assignments.find((a) => a.eventId === 'reception')?.hallId, hall.id)
  assert.doesNotMatch(JSON.stringify(view), /seatRules|"metres"|"parties"/)
  // Sharing is the guest's choice and reaches tablemates only.
  updateConsent(w, 'riya', 'reception', true)
  const mate = w.assignments.find(
    (a) =>
      a.eventId === 'reception' && a.table === table.table && a.guestId !== 'riya' && a.hallId === hall.id,
  )
  if (mate) {
    const theirs = project(w, mate.guestId, 'test')!.tables?.find((t) => t.eventId === 'reception')
    assert.equal(
      theirs?.places.find((p) => p.seat === table.seat)?.name,
      w.guests.find((g) => g.id === 'riya')!.name,
    )
  }
})

test('a pending preview, malformed approval, manual swap and stale revision cannot publish an invalid table', async () => {
  const [w] = await rehearsal('quiet', hosted)
  const rule = parseSeatRule(w, 'reception', 'Seat Diya Mehta next to caregiver Neha Mehta')
  const plan = preview(w, 'reception', [rule])
  const approve = {
    type: 'approveSeats' as const,
    eventId: 'reception',
    revision: plan.revision,
    rules: plan.rules,
    assignments: plan.assignments,
  }
  assert.deepEqual(project(w, 'guest-002', 'test')?.tables, [])
  assert.throws(() => updateConsent(w, 'guest-002', 'reception', true), /confirmed seat/)
  await assert.rejects(perform(w, { ...approve, assignments: plan.assignments.slice(1) }, hosted), /Preview/)
  await assert.rejects(perform(w, { ...approve, revision: plan.revision - 1 }, hosted), /Preview/)
  await perform(w, approve, hosted)
  const helper = w.assignments.find((a) => a.eventId === 'reception' && a.guestId === 'guest-005')!
  const target = w.assignments.find((a) => a.eventId === 'reception' && a.table === 2)!
  const before = structuredClone(w)
  await assert.rejects(
    perform(
      w,
      {
        type: 'seat',
        eventId: 'reception',
        guestId: helper.guestId,
        swapGuestId: target.guestId,
        table: target.table,
        seat: target.seat,
        locked: false,
      },
      hosted,
    ),
    /adjacent/,
  )
  assert.deepEqual(w, before)
  const conflict = preview(w, 'reception', [rule, { kind: 'apart', parties: rule.parties, metres: 3 }])
  assert.ok(conflict.conflict)
  assert.deepEqual(conflict.assignments, [])
  for (const text of [
    'Keep the Shah and Rao families apart because of a feud',
    'Put Riya Shah with Nobody Missing',
    'Seat Diya Mehta and Neha Mehta together and apart',
  ])
    assert.throws(() => parseSeatRule(w, 'reception', text))
})

test('consent is per event, survives only unchanged display names and can be withdrawn without changing a booking', async () => {
  const [w] = await rehearsal('quiet', hosted)
  for (const eventId of ['ceremony', 'reception']) {
    const { rules, revision, assignments } = preview(w, eventId, [])
    await perform(w, { type: 'approveSeats', eventId, rules, revision, assignments }, hosted)
  }
  const revision = w.revision
  const first = w.guests.find((g) => g.id === 'guest-001')!
  const display = (guest: string, event: string) =>
    project(w, guest, 'test')!.tables!.find((t) => t.eventId === event)!
  assert.equal(updateConsent(w, first.id, 'reception', true), true)
  assert.equal(updateConsent(w, first.id, 'reception', true), false)
  const peer = display('guest-008', 'reception')
  assert.equal(peer.left, 1)
  assert.equal(display(first.id, 'reception').right, 8)
  assert.deepEqual(peer.places[0], { seat: 1, name: first.name })
  assert.ok(!JSON.stringify(display('guest-009', 'reception')).includes(first.name))
  assert.ok(!JSON.stringify(display('guest-008', 'ceremony')).includes(first.name))
  updateConsent(w, first.id, 'reception', false)
  assert.deepEqual(display('guest-008', 'reception').places[0], { seat: 1 })
  assert.equal(w.revision, revision)
  updateConsent(w, first.id, 'reception', true)
  await perform(
    w,
    { type: 'guest', guest: { ...first, name: 'New display name', sharedEvents: ['reception', 'ceremony'] } },
    hosted,
  )
  assert.deepEqual(display('guest-008', 'reception').places[0], { seat: 1 })
})
