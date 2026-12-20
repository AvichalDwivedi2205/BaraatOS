import { z } from 'zod'
import type { ActionResult, Wedding } from '../lib/types'
import { log } from './proposals'
import { recordById, requireThat } from './rules'
import { nextInvitation } from './travelOptions'
import { perform, type Planner } from './workflow'

const common = {
  version: z.literal(1),
  weddingId: z.string().regex(/^wedding-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
  revision: z
    .number()
    .int()
    .positive()
    .max(2 ** 31 - 1),
  observedAt: z.number().int().positive(),
  incidentId: z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
}
const disruption = z.discriminatedUnion('kind', [
  z
    .object({ ...common, kind: z.literal('train.delay'), minutes: z.number().int().min(1).max(1440) })
    .strict(),
  z.object({ ...common, kind: z.literal('cab.cancelled') }).strict(),
  z.object({ ...common, kind: z.literal('rain.alert') }).strict(),
])

// One simulated arrival and one reception per rehearsal. Resolve both subjects
// here, never from queue-supplied guest IDs, prices, actions or URLs.
export async function ingest(
  w: Wedding,
  raw: unknown,
  planner: Planner,
  now = Math.floor(Date.now() / 1000),
): Promise<{ changed: boolean; result: ActionResult }> {
  const parsed = disruption.safeParse(raw)
  requireThat(parsed.success, 'Invalid disruption event.')
  const d = parsed.data
  requireThat(
    w.demo && w.code === 'mira' && w.id === d.weddingId,
    'This alert belongs to a different rehearsal.',
  )
  const ignored = (outcome: 'duplicate' | 'stale') => ({ changed: false, result: { outcome } })
  const previous = w.disruptions || []
  if (previous.some((x) => x.incidentId === d.incidentId)) return ignored('duplicate')
  if (
    d.revision !== w.revision ||
    now - d.observedAt > 900 ||
    d.observedAt > now + 30 ||
    previous.some((x) => x.kind === d.kind && x.observedAt >= d.observedAt)
  )
    return ignored('stale')

  // Discard this copy on any error. The host persists the proposals and
  // receipt in a single membership- and version-guarded write.
  const draft = structuredClone(w)
  let proposalId: string, status: string
  if (d.kind === 'rain.alert') {
    const event = recordById(draft.events, 'reception', 'reception')
    if (event.end <= draft.now || recordById(draft.halls, event.hallId, 'hall').indoor)
      return ignored('stale')
    const prior = draft.proposals.find(
      (p) => p.eventId === event.id && ['pending', 'blocked', 'failed'].includes(p.status),
    )
    await perform(
      draft,
      {
        type: 'plan',
        eventId: event.id,
        indoor: true,
        limit: Math.min(prior?.limit ?? draft.limit, draft.limit),
        hallId: prior?.request?.hallId,
        reason: 'Rain forecast',
        guided: true,
      },
      planner,
    )
    const plan = draft.proposals[0]
    proposalId = plan.id
    status = plan.status
  } else {
    const guest = recordById(draft.guests, 'riya', 'arrival')
    if (
      guest.rsvp !== 'attending' ||
      !guest.ride?.arrival ||
      !guest.ride.pickup ||
      !nextInvitation(draft, guest, draft.now)
    )
      return ignored('stale')
    const prior = draft.travelPlans?.find(
      (p) =>
        p.kind === 'cab' && p.guestId === guest.id && ['pending', 'blocked', 'failed'].includes(p.status),
    )
    draft.arrivalAlert = {
      ...draft.arrivalAlert,
      ...(d.kind === 'train.delay' ? { minutes: d.minutes } : { cancelled: true }),
    }
    await perform(
      draft,
      { type: 'travelPlan', kind: 'cab', guestId: guest.id, limit: Math.min(50_000, prior?.limit ?? 50_000) },
      planner,
    )
    const plan = draft.travelPlans![0]
    proposalId = plan.id
    status = plan.status
  }
  draft.disruptions = [
    { incidentId: d.incidentId, observedAt: d.observedAt, kind: d.kind, proposalId },
    ...previous,
  ].filter((x) => now - x.observedAt <= 900)
  requireThat(draft.disruptions.length <= 128, 'Too many alerts. Retry later.')
  log(draft, 'Disruption reviewed', d.kind + ' · ' + status + ' · No booking changed.', {
    evidence: ['Alert ' + d.incidentId, 'Proposal ' + proposalId],
  })
  Object.assign(w, draft)
  return { changed: true, result: { proposalId, outcome: status } }
}
