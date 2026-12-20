import type { Action, ActionResult, PlannerResult, Wedding } from '../lib/types'
import { seatReview } from './seating'
import { apply, parseCommand } from './engine'
import { refreshImpacts, verifyImpact } from './impact'
import { at, propose, withdrawHall } from './proposals'
import { money, recordById, requireThat } from './rules'
import { checkNewTravelPlan } from './travelGraph'
import { nextInvitation } from './travelOptions'

type Request = Extract<Action,{type:'plan'}>
export type Planner = (w:Wedding,request:Request)=>Promise<PlannerResult|undefined>
const outstanding = (p:{status:string})=>['pending','blocked','failed'].includes(p.status)

// Keep the alert after a cancellation or revision change even if the planner
// times out or returns invalid evidence. A failed request cannot be approved.
async function plan(w:Wedding,request:Request,planner:Planner,recover:boolean){
  try {
    const verified=await planner(w,request)
    requireThat(verified,'Planning checks did not finish.')
    return propose(w,request,verified)
  } catch (error) {
    if(!recover)throw error
    return propose(w,request,{
      mode:'Planning interrupted',status:'unavailable',hallId:null,assignments:[],
      warnings:['Planning checks could not finish. Compare alternatives again.'],
      evidence:['Verification incomplete. No reservation authorized.'],
    })
  }
}

async function checkedAction(w:Wedding,action:Action){
  const previousId=w.travelPlans?.[0]?.id
  const result=apply(w,action)
  // A delay report may have generated a quote. Verify it before another
  // plan can be inserted ahead of this plan and its corresponding audit.
  await checkNewTravelPlan(w,previousId)
  return result
}

/** One authoritative workflow for host actions, private guest edits and rehearsals.
 * The caller persists the final document only once, conditioned on its old version. */
export async function perform(w:Wedding,action:Action,planner:Planner):Promise<{result:ActionResult;changed:boolean}> {
  if(action.type==='previewSeats')return {result:seatReview(w,action),changed:false}
  if(action.type==='command'){
    const parsed=parseCommand(w,action.text)
    if(!('type' in parsed))return {result:parsed,changed:false}
    action=parsed
  }
  // A repeated cancellation delivery must not create another request or
  // overwrite a user's selected cap. The HTTP version also fences old reports
  // after a replacement is booked.
  if(action.type==='travelIncident'){
    const {guestId,kind}=action
    const g=recordById(w.guests,guestId,'traveller')
    if(g.travel?.some(n=>n.kind===kind&&n.status==='cancelled')){
      if(kind==='cab'&&action.minutes&&action.minutes!==g.ride?.delay)
        action={type:'delay',guestId,minutes:action.minutes}
      else return {result:{message:'This cancellation is already recorded.'},changed:false}
    }
  }
  if(action.type==='hallIncident'){
    const event=recordById(w.events,action.eventId,'event')
    if(event.venuePending&&event.hallId===action.hallId)
      return {result:{message:'This cancellation is already recorded.'},changed:false}
  }
  const revision=w.revision
  const venues=w.proposals.filter(outstanding)
  const trips=(w.travelPlans||[]).filter(outstanding)
  const withdrawal=action.type==='hallIncident'
  if(action.type==='hallIncident')action=withdrawHall(w,action)
  const scope=action.type==='travelApprove'?await verifyImpact(w,action,planner):undefined
  const result=action.type==='plan'
    ?await plan(w,action,planner,withdrawal)
    :await checkedAction(w,action)
  if(w.revision===revision){
    if(action.type==='travelPlan'||action.type==='plan'||action.type==='reject'||action.type==='travelApprove')
      await refreshImpacts(w,planner)
    return {result,changed:action.type!=='delay'&&action.type!=='rsvp'}
  }
  if(scope){
    const receipt=w.history[0]
    const audit=scope.options.flatMap(o=>o.evidence?[o.provider+' · '+o.evidence]:[])
    receipt.evidence=[...(receipt.evidence||[]),'Rechecked '+scope.hallName+' · '+money(scope.hallCost)+
      ' proposed · '+money(w.budget-w.committed)+' available · Separate approval required',...audit]
  }

  // advance() marks open requests stale. Recreate only unresolved requests,
  // using their original constraints and the latest balances, routes and clock.
  for(const p of venues){
    if(p.status!=='stale'||w.proposals.some(x=>outstanding(x)&&x.eventId===p.eventId))continue
    if(!w.events.some(e=>e.id===p.eventId&&e.end>at(w)))continue
    await plan(w,{...p.request,type:'plan',eventId:p.eventId,indoor:p.indoor,limit:p.limit,reason:p.reason},planner,true)
  }
  for(const p of trips){
    if(p.status!=='stale'||w.travelPlans?.some(x=>outstanding(x)&&x.guestId===p.guestId&&x.kind===p.kind))continue
    const guest=recordById(w.guests,p.guestId,'traveller')
    if(!nextInvitation(w,guest,at(w)))continue
    await checkedAction(w,{type:'travelPlan',guestId:p.guestId,kind:p.kind,origin:p.origin,limit:p.limit})
  }
  await refreshImpacts(w,planner)
  return {result,changed:true}
}
