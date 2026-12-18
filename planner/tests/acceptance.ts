// Run against an isolated in-memory wedding. No server, database or side effects.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { approve, propose } from '../../site/server/proposals'
import type { Wedding, PlannerResult } from '../../site/lib/types'

const { wedding, result } = JSON.parse(readFileSync(0, 'utf8')) as {
  wedding: Wedding
  result: PlannerResult
}
const request = { type: 'plan' as const, eventId: 'reception', indoor: true, limit: 5_000_000 }
const forged = structuredClone(result)
forged.assignments[0].seatId = forged.assignments[1].seatId
assert.throws(() => propose(wedding, request, forged))
const { proposalId } = propose(wedding, request, result)
assert.equal(wedding.events.find(e => e.id === request.eventId)?.hallId, 'lawn')
assert.equal(wedding.committed, 294_000_000)
const action = { type: 'approve' as const, proposalId, key: 'local-test' }
approve(wedding, action)
approve(wedding, action)
const assignments = wedding.assignments.filter(a => a.eventId === request.eventId)
assert.equal(new Set(assignments.map(a => a.seatId)).size, 120)
assert.equal(assignments.find(a => a.guestId === 'riya')?.seatId, 'reception:amber:12:4')
assert.equal(wedding.budget - wedding.committed, 2_200_000)
assert.equal(wedding.events.find(e => e.id === 'ceremony')?.hallId, 'lotus')
assert.equal(wedding.reservations.filter(r => r.hallId === 'amber').length, 1)
assert.ok(wedding.history[0].evidence?.some(line => line.includes('Strands')))
