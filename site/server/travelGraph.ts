import {Graph,Node,Status,type MultiAgentInput,type MultiAgentState,type NodeResult} from '@strands-agents/sdk/multiagent'
import {z} from 'zod'
import type {TravelPlan,Wedding} from '../lib/types'
import {recordById,requireThat,shift} from './rules'
import {expectedArrival} from './travelOptions'

const stage=z.enum(['connection','spending','shortlist'])
type Stage=z.infer<typeof stage>
const report=z.object({
  stage,runId:z.string().uuid(),revision:z.number().int(),eligible:z.array(z.string()).max(10),
}).strict()
type Report=z.infer<typeof report>
class TravelCheck extends Node {
  constructor(id:Stage,private readonly check:(state:MultiAgentState)=>Report){super(id,{})}
  async *handle(_input:MultiAgentInput,state:MultiAgentState){
    return {structuredOutput:report.parse(this.check(state))}
  }
}

// A read-only Strands graph independently cross-checks the proposed shortlist.
// Only opaque option IDs and provenance leave a node. No model, payment tool,
// contact information, guest identity or guest manifest enters the graph.
export async function reviewTrip(w:Wedding,p:TravelPlan) {
  const guest=recordById(w.guests,p.guestId,'traveller')
  const start=recordById(w.events,p.eventId,'invitation').start
  const runId=crypto.randomUUID(),revision=p.revision
  const room=Math.min(p.limit,w.budget-w.committed)
  const needsAccess=guest.stepFree, attending=guest.rsvp==='attending'
  const fares=p.options.map(({id,cost})=>({id,cost}))
  const connections=p.options.map(o=>({
    id:o.id,accessible:o.stepFree,arrival:expectedArrival(o.ride),pickup:o.ride?.pickup,
    end:o.arrivalAtVenue,begin:o.departure||o.ride?.pickup||o.stay?.checkIn,
  }))
  const when=p.at
  const result=(stage:Stage,eligible:string[])=>({stage,runId,revision,eligible})
  const read=(nodes:NodeResult[],id:Stage)=>{
    const matching=nodes.filter(n=>n.nodeId===id)
    requireThat(matching.length===1 && matching[0].status===Status.COMPLETED,'Travel check incomplete.')
    const r=report.parse(matching[0].structuredOutput)
    requireThat(r.runId===runId&&r.revision===revision&&r.stage===id,'Travel check is out of date.')
    return r.eligible
  }
  const connection=new TravelCheck('connection',()=>result('connection',connections.filter(x=>
    attending && (!needsAccess||x.accessible) && x.begin && x.begin>when && (!x.end||x.end<=start) &&
    (!x.pickup||!!x.arrival&&shift(x.arrival,10)<=x.pickup)).map(x=>x.id)))
  const spending=new TravelCheck('spending',()=>result('spending',fares.filter(f=>
    Number.isSafeInteger(f.cost)&&f.cost>=0&&f.cost<=room).map(x=>x.id)))
  const inventory=p.options.filter(o=>!o.reasons.length).map(o=>o.id)
  const shortlist=new TravelCheck('shortlist',state=>{
    const timely=read(state.results,'connection'),within=read(state.results,'spending')
    return result('shortlist',inventory.filter(id=>timely.includes(id)&&within.includes(id)))
  })
  const graph=new Graph({id:'booking-review',nodes:[connection,spending,shortlist],
    edges:[['connection','shortlist'],['spending','shortlist']],maxConcurrency:2,maxSteps:3,timeout:5000})
  const run=await graph.invoke(runId)
  requireThat(run.status===Status.COMPLETED && run.results.length===3 && w.revision===revision,'Incomplete travel review.')
  const shortlistIds=read(run.results,'shortlist')
  requireThat(JSON.stringify(shortlistIds)===JSON.stringify(inventory),'Travel checks disagreed. Review the details again.')
  return [
    'AWS Strands Agents · Travel review · '+runId+' · Revision '+revision,
    'Timing and access · '+read(run.results,'connection').length+' suitable',
    'Spending · '+read(run.results,'spending').length+' within both limits',
    'Available after all checks · '+shortlistIds.length,
  ]
}

export async function checkNewTravelPlan(w:Wedding,previousId?:string){
  const plan=w.travelPlans?.[0]
  if(!plan||previousId===plan.id)return
  try {
    const evidence=await reviewTrip(w,plan)
    w.history[0].evidence=[...evidence,...(w.history[0].evidence||[])]
  } catch {
    // A genuine cancellation or guest delay must still reach the other session.
    // A failed check cannot grant authority to reserve.
    plan.status='blocked'
    for(const o of plan.options)o.reasons.push('Travel verification did not finish. Plan again to retry.')
    w.history[0].title='Travel verification incomplete'
    w.history[0].evidence=['No reservation authorized. Retry the travel check.']
  }
}
