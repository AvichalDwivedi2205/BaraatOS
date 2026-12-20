// The hosted demo uses the AWS Strands graph scheduler with deterministic
// tools. No model client, credentials, network call or write tool is supplied.
import { Graph, Node, Status, type MultiAgentInput, type MultiAgentState, type NodeResult } from '@strands-agents/sdk/multiagent'
import { z } from 'zod'
import type { Action, Guest, Hall, PlannerResult, Wedding, WeddingEvent } from '../lib/types'
import { reachable } from '../lib/geometry'
import { allocate, evaluate, order } from './allocator'
import { amount, attendees, blockers, rideConflicts, slotAvailable, verifyAssignments } from './checks'
import { flag, integer, intersects, money, recordById, requireThat } from './rules'
import { SeatConflict } from './seatSolver'

type Request = Extract<Action, { type:'plan' }>
const id = z.string().min(1)
const number = z.number().int()
const scope = z.object({ runId:id, eventId:id, revision:number.nonnegative() }).strict()
const common = {
  scope, evidenceIds:z.array(id).min(1), changes:z.array(id), warnings:z.array(id), unknowns:z.array(id),
}
const quote = z.object({ hallId:id, cost:number, cap:number.nonnegative() }).strict()
const inventory = z.object({ ...common, agent:z.literal('venue'), quotes:z.array(quote) }).strict()
const travel = z.object({ ...common, agent:z.literal('logistics'), reachableHalls:z.array(id) }).strict()
const assignment = z.object({
  guestId:id, eventId:id, hallId:id, seatId:id, table:number.positive(),
  seat:number.min(1).max(8), revision:number.positive(), locked:z.boolean(),
}).strict()
const solution = quote.extend({ assignments:z.array(assignment), rank:z.array(number).length(8) })
const placement = z.object({ ...common, agent:z.literal('seating'), choices:z.array(solution) }).strict()
const report = z.discriminatedUnion('agent', [inventory, travel, placement])
type Report = z.infer<typeof report>
type Scope = z.infer<typeof scope>
type Stage = Report['agent']

// Custom Strands nodes return typed tool output. Graph manages launch order,
// error capture, per-node status and the join of both incoming dependencies.
class Specialist extends Node {
  constructor(stage: Stage, private readonly run: (state: MultiAgentState) => Report) {
    super(stage, {})
  }
  async *handle(_input: MultiAgentInput, state: MultiAgentState) {
    return { structuredOutput: report.parse(this.run(state)) }
  }
}

function output<T extends Stage>(results: NodeResult[], stage: T, expected: Scope) {
  const nodes = results.filter(n => n.nodeId === stage)
  requireThat(nodes.length === 1 && nodes[0].status === Status.COMPLETED, 'A planning check did not finish.')
  const data = report.parse(nodes[0].structuredOutput)
  requireThat(data.agent === stage && data.scope.runId === expected.runId && data.scope.eventId === expected.eventId &&
    data.scope.revision === expected.revision && data.evidenceIds.includes(expected.runId + '/' + stage),
    'The checks belong to different plans. Please retry.')
  return data as Extract<Report, { agent:T }>
}

function venueQuotes(halls: Hall[], events: WeddingEvent[], event: WeddingEvent, request: Request,
  currentCost: number, budget: number, committed: number, count: number, stepFree: number) {
  return halls.flatMap(h => {
    const cost = h.cost - currentCost
    if ((request.hallId && request.hallId !== h.id) || (request.indoor && !h.indoor) ||
        (event.seated && !count) || count > Math.min(h.capacity, h.tables * 8) || stepFree > h.accessible ||
        committed + cost > budget || committed + cost < 0 || !slotAvailable(h, event) ||
        events.some(other => other.id !== event.id && other.hallId === h.id &&
          intersects(other.start, other.end, event.start, event.end))) return []
    // A higher cap is a separate feasibility check, never an approved term.
    return [{ hallId:h.id, cost, cap:Math.max(cost, request.limit) }]
  })
}

function routes(halls: Hall[], seated: boolean, count: number, stepFree: number) {
  return halls.filter(hall => {
    if (!seated) return true
    let all = 0, accessible = 0
    for (let i = 0; i < Math.min(hall.capacity, hall.tables * 8); i++) {
      const table = 1 + Math.floor(i / 8), seat = 1 + (i % 8)
      if (reachable(hall, table, seat, false)) all++
      if (reachable(hall, table, seat, true)) accessible++
      if (all >= count && accessible >= stepFree) return true
    }
    return false
  }).map(h => h.id)
}

function rideFacts(guests: Guest[]): Guest[] {
  return guests.filter(g => g.ride).map(({ rsvp, eventIds, ride, stepFree }, i) => ({
    id:String(i), name:'Guest', rsvp, eventIds, stepFree,
    ride:{ arrival:ride?.arrival, pickup:ride?.pickup, plate:ride?.plate },
  }))
}

export async function hosted(w: Wedding, a: Request): Promise<PlannerResult> {
  const event = recordById(w.events, a.eventId, 'event')
  if (a.hallId != null) recordById(w.halls, a.hallId, 'hall')
  const currentCost = recordById(w.halls, event.hallId, 'current hall').cost
  integer(a.limit, 'a change limit in paise')
  flag(a.indoor, 'whether the venue must be indoors')
  const inputs = { runId:crypto.randomUUID(), eventId:event.id, revision:w.revision }
  const facts = (stage: Stage, change: string) => ({
    scope:inputs, evidenceIds:[inputs.runId + '/' + stage], changes:[change], warnings:[], unknowns:[],
  })
  const { halls, events, budget, committed } = w
  const guests = attendees(w, event)
  const count = guests.length, stepFree = guests.filter(g => g.stepFree).length
  const rides = rideFacts(w.guests)
  const venue = new Specialist('venue', () => {
    const quotes = venueQuotes(halls, events, event, a, currentCost, budget, committed, count, stepFree)
    const within = quotes.filter(q => q.cap === a.limit).length
    return { ...facts('venue', `${halls.length} halls checked · ${within} within limits before seat and route checks`), agent:'venue', quotes }
  })
  const logistics = new Specialist('logistics', () => {
    const conflicts = rideConflicts(rides, event)
    const reachableHalls = conflicts.length ? [] : routes(halls, event.seated, count, stepFree)
    return { ...facts('logistics', `${count} attending · ${stepFree} step-free requests · ${conflicts.length} transport conflicts`),
      agent:'logistics', reachableHalls }
  })

  // The solver is the only tool that reads family groups and chair exclusions.
  // No private contacts or raw wedding snapshot enter the graph or its logs.
  const warnings: string[] = [], unknowns: string[] = []
  const solve = (q: z.infer<typeof quote>) => {
    const hall = recordById(halls, q.hallId, 'eligible hall')
    const locks = w.assignments.filter(s => s.eventId === event.id && s.locked)
    if (locks.some(s => {
      const guest = guests.find(g => g.id === s.guestId)
      return !event.seated || !guest || s.hallId !== hall.id || guest.excludedSeats?.includes(s.seatId) ||
        !reachable(hall, s.table, s.seat, guest.stepFree)
    })) return []
    try {
      const assignments = allocate(w, event, hall)
      const { rank } = evaluate(w, event, hall, assignments, q.cost)
      return [{ ...q, assignments, rank }]
    } catch (error) {
      if (error instanceof SeatConflict) {
        const list = error.exhausted ? unknowns : warnings
        list.push(`${hall.id} · ${error.message}`)
        return []
      }
      throw new Error('The seating tool could not verify a complete matching.')
    }
  }
  const seating = new Specialist('seating', state => {
    const { quotes } = output(state.results, 'venue', inputs)
    const { reachableHalls } = output(state.results, 'logistics', inputs)
    const choices = quotes.filter(q => reachableHalls.includes(q.hallId)).flatMap(solve)
    const matches = choices.filter(c => c.cap === a.limit).length
    return { ...facts('seating', `${matches} feasible at the requested limit · ${choices.length - matches} checked at a higher limit`),
      agent:'seating', choices, warnings, unknowns }
  })
  const graph = new Graph({
    id:'baraatos', nodes:[venue, logistics, seating], edges:[['venue','seating'],['logistics','seating']],
    maxConcurrency:2, maxSteps:3, timeout:5000,
  })
  const run = await graph.invoke(inputs.runId)
  requireThat(run.status === Status.COMPLETED && run.results.length === 3 && w.revision === inputs.revision,
    'The planning checks did not finish on the same revision. Please retry.')
  const reports = [output(run.results,'venue',inputs), output(run.results,'logistics',inputs), output(run.results,'seating',inputs)] as const
  const evidence = [
    `AWS Strands Agents · TypeScript graph · ${run.results.length} checks · run ${inputs.runId} · revision ${inputs.revision}`,
    ...reports.map(r => `${r.agent[0].toUpperCase() + r.agent.slice(1)} · ${r.changes.join(' · ')}`),
  ]
  const reviewed = reports[2].choices
  for (const choice of reviewed) {
    const h = recordById(halls, choice.hallId, 'hall')
    requireThat(choice.cost === amount(w,event,h) && choice.cap === Math.max(choice.cost,a.limit) &&
      !blockers(w,event,h,a.indoor,choice.cap).length, 'A hall failed independent verification.')
    verifyAssignments(w, event, h, choice.assignments)
  }
  const best = reviewed.filter(c => c.cap === a.limit).sort((x,y) => order(x.rank,y.rank) || x.hallId.localeCompare(y.hallId))[0]
  const adjusted = reviewed.filter(c => c.cap > a.limit).sort((x,y) => x.cap - y.cap)[0]
  if (best) evidence.push(`Verifier · ${best.assignments.length} unique chairs · ${money(budget - committed - best.cost)} remaining`)
  else if (adjusted) evidence.push(`Separate feasibility check · ${money(adjusted.cap)} · no increase authorized`)
  const result = {
    mode:'Demo planner · AWS Strands', hallId:best?.hallId ?? null, assignments:best?.assignments ?? [],
    evidence, warnings:reports.flatMap(r => r.warnings.concat(r.unknowns)), revision:inputs.revision,
    status:best ? 'feasible' : reports[2].unknowns.length ? 'timeout' : 'blocked',
    cost:best?.cost ?? null, remaining:best ? budget - committed - best.cost : null,
  }
  return result
}
