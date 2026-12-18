import assert from 'node:assert/strict'
import { dirname } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Graph, Status, type MultiAgentResult } from '@strands-agents/sdk/multiagent'
import { apply, sampleWedding } from './engine'
import { hosted } from './hosted'

const request = { type:'plan', eventId:'reception', indoor:true, limit:5_000_000 } as const

test('AWS Strands runs two sources and a dependent seating node with matching provenance', async t => {
  const spy = t.mock.method(Graph.prototype, 'invoke')
  const w = sampleWedding()
  const before = JSON.stringify(w)
  const output = await hosted(w, request)
  assert.equal(JSON.stringify(w), before)
  assert.equal(spy.mock.callCount(), 1)
  const graph = spy.mock.calls[0].this
  assert.ok(graph instanceof Graph)
  const result: MultiAgentResult = await spy.mock.calls[0].result!
  assert.equal(graph.config.maxConcurrency, 2)
  assert.deepEqual(graph.edges.map(e => [e.source.id, e.target.id]), [['venue','seating'],['logistics','seating']])
  assert.equal(result.status, Status.COMPLETED)
  assert.deepEqual(result.results.slice(0,2).map(n => n.nodeId).sort(), ['logistics','venue'])
  assert.equal(result.results[2].nodeId, 'seating')
  for (const node of result.results) {
    const data = node.structuredOutput as { agent:string; scope:{ runId:string; revision:number; eventId:string }; evidenceIds:string[] }
    assert.equal(data.agent, node.nodeId)
    assert.equal(node.status, Status.COMPLETED)
    assert.equal(data.scope.eventId, request.eventId)
    assert.equal(data.scope.revision, w.revision)
    assert.ok(output.evidence[0].includes(data.scope.runId))
    assert.deepEqual(data.evidenceIds, [data.scope.runId + '/' + node.nodeId])
  }
  assert.doesNotMatch(JSON.stringify(result.results), /Riya Shah|RJ 14 KB 0707|Haveli Kesar|\+91 00000/)
  assert.equal(output.mode, 'Demo planner · AWS Strands')
  assert.equal(output.hallId, 'amber')
  assert.equal(new Set(output.assignments.map(a => a.seatId)).size, 120)
  assert.equal(output.assignments.find(a => a.guestId === 'riya')?.seatId, 'reception:amber:12:4')
  const {proposalId} = apply(w, request, output)
  assert.equal(w.committed, 294_000_000)
  apply(w, {type:'approve', proposalId:proposalId!, key:'hosted-approval'})
  assert.equal(w.budget - w.committed, 2_200_000)
  assert.ok(w.history[0].evidence?.includes(output.evidence[0]))
})

test('a higher-cap feasibility check never promotes a blocked result', async () => {
  const w = sampleWedding()
  const low = { ...request, limit:3_000_000 }
  const result = await hosted(w, low)
  assert.equal(result.hallId, null)
  assert.equal(result.assignments.length, 0)
  assert.match(result.evidence.join(' '), /₹38,000/)
  apply(w, low, result)
  assert.equal(w.proposals[0].suggestedLimit, 3_800_000)
  assert.equal(w.proposals[0].status, 'blocked')
})

test('withdrawal, late ride, physical lock and exhausted candidates each block seating', async () => {
  for (const variant of ['withdrawn','late','locked','excluded']) {
    const w = sampleWedding()
    const riya = w.guests.find(g => g.id === 'riya')!
    if (variant === 'withdrawn') w.halls.find(h => h.id === 'amber')!.available = false
    if (variant === 'late') riya.ride!.pickup = w.events[1].start
    if (variant === 'locked') w.assignments.find(a => a.eventId === request.eventId)!.locked = true
    if (variant === 'excluded') riya.excludedSeats = Array.from({ length:128 }, (_, i) =>
      'reception:amber:' + (Math.floor(i / 8) + 1) + ':' + (i % 8 + 1))
    const result = await hosted(w, request)
    assert.equal(result.hallId, null, variant)
    assert.deepEqual(result.assignments, [])
  }
})

test('a changed revision or an invalid node report fails closed', async t => {
  const w = sampleWedding()
  const pending = hosted(w, request)
  w.revision++
  await assert.rejects(pending, /same revision/)
  const real = Graph.prototype.invoke
  t.mock.method(Graph.prototype, 'invoke', async function(this:Graph, input:string) {
    const run = await real.call(this, input)
    const output = run.results[0].structuredOutput as { scope:{revision:number} }
    output.scope.revision++
    return run
  })
  await assert.rejects(hosted(w, request), /different plans/)
  assert.equal(w.proposals.length, 0)
})

test('the hosted bundle executes inside workerd without any outbound request', async () => {
  const { build } = await import('esbuild')
  const { Miniflare } = await import('miniflare')
  const bundle = await build({
    stdin:{
      resolveDir:dirname(fileURLToPath(import.meta.url)),
      contents:`import { hosted } from './hosted'
        import { sampleWedding } from './fixtures'
        export default { async fetch() {
          const result = await hosted(sampleWedding(), ${JSON.stringify(request)})
          return Response.json([result.mode, result.hallId, result.assignments.length])
        } }`,
    },
    write:false, bundle:true, platform:'browser', conditions:['worker','workerd','browser'],
    external:['node:*'], format:'esm', target:'es2022', minify:true,
  })
  let outbound = 0
  const worker = new Miniflare({
    modules:true, script:bundle.outputFiles[0].text,
    compatibilityDate:'2026-05-15', compatibilityFlags:['nodejs_compat'],
    outboundService:() => { outbound++; return new Response('No network', { status:403 }) },
  })
  try {
    const response = await worker.dispatchFetch('http://localhost/')
    assert.deepEqual(await response.json(), ['Demo planner · AWS Strands', 'amber', 120])
    assert.equal(outbound, 0)
  } finally {
    await worker.dispose()
  }
})
