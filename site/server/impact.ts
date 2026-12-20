import type { Action, RideImpact, RideOutcome, TravelPlan, Wedding } from '../lib/types'
import { clockText } from '../lib/studioQueue'
import { hosted } from './hosted'
import { at, propose } from './proposals'
import { money, recordById, requireThat } from './rules'
import { quoteSnapshot } from './travel'
import { nextInvitation, quotes } from './travelOptions'
import type { Planner } from './workflow'

const liveCab=(w:Wedding,p:TravelPlan)=>p.kind==='cab'&&p.revision===w.revision&&
  (p.status==='pending'||p.status==='failed')

/** Compare each independently eligible ride against the next pending indoor
 * move. A projection has no provider call, receipt, published change or charge. */
export async function compareImpact(w:Wedding,planner:Planner=hosted,planId?:string):Promise<RideImpact|undefined>{
  const trip=w.travelPlans?.find(p=>liveCab(w,p)&&(!planId||p.id===planId))
  if(!trip)return
  const now=at(w)
  const venue=w.proposals.filter(p=>p.status==='pending'&&p.revision===w.revision&&p.hallId&&
    w.halls.some(h=>h.id===p.hallId&&h.indoor)&&
    w.events.some(e=>e.id===p.eventId&&e.hallId!==p.hallId&&e.end>now))
    .sort((a,b)=>a.deadline.localeCompare(b.deadline))[0]
  if(!venue?.hallId)return
  const hall=recordById(w.halls,venue.hallId,'hall')
  const guest=recordById(w.guests,trip.guestId,'traveller')
  const event=nextInvitation(w,guest,now)
  if(!event||event.id!==trip.eventId)return
  const current=quotes(w,guest,trip,event,now)
  const options:RideOutcome[]=[]
  // Reconstruct in inventory order so past recommendations never change the
  // baseline. Only evaluate offers which passed the independent travel graph.
  for(const offer of current){
    const saved=trip.options.find(o=>o.id===offer.id)
    if(!saved||saved.reasons.length)continue
    const balance=w.budget-w.committed-offer.cost-venue.cost
    const outcome:RideOutcome={optionId:offer.id,provider:offer.provider,cost:offer.cost,
      pickup:offer.ride?.pickup,arrivalAtVenue:offer.arrivalAtVenue,balance,preserves:false}
    options.push(outcome)
    if(offer.reasons.length||quoteSnapshot(saved)!==quoteSnapshot(offer)){
      outcome.reason=offer.reasons[0]||'The quote changed. Compare rides again.'
      continue
    }
    const projected=structuredClone(w)
    projected.committed+=offer.cost
    recordById(projected.guests,guest.id,'traveller').ride={...offer.ride}
    const request={...venue.request,type:'plan' as const,eventId:venue.eventId,hallId:hall.id,
      limit:venue.limit,indoor:venue.indoor,reason:venue.reason}
    try{
      const result=await planner(projected,request)
      requireThat(result,'Planning incomplete.')
      // Apply the same independent chair, timing and budget checks used by a
      // real proposal. Never accept a cheaper substitute for the reviewed hall.
      propose(projected,request,result)
      const p=projected.proposals[0]
      outcome.evidence=p.evidence[0]
      outcome.preserves=p.status==='pending'&&p.hallId===hall.id&&p.cost===venue.cost
      if(!outcome.preserves)outcome.reason=balance<0?money(-balance)+' short for '+hall.name:
        (p.warnings[0]||hall.name+' could not be verified.')
    }catch{
      outcome.reason='Could not verify '+hall.name+'. Compare rides again.'
    }
  }
  if(!options.length)return
  const best=options.find(o=>o.preserves)
  const risk=options.find(o=>!o.preserves)
  const margin=best?.arrivalAtVenue?Math.round((Date.parse(event.start)-Date.parse(best.arrivalAtVenue))/60000):0
  const timing=best?.pickup&&best.arrivalAtVenue?
    ' Pickup at '+clockText(best.pickup)+', arrival at '+clockText(best.arrivalAtVenue)+
      (margin>0?' ('+margin+' min before the '+event.name.toLowerCase()+').':'.'):''
  const text=best
    ? 'Choose '+best.provider+' for '+money(best.cost)+'.'+timing+' That leaves '+money(best.balance+venue.cost)+
      ' for '+hall.name+(best.balance===0?'.':' ('+money(venue.cost)+' to move indoors).')
    : 'No verified ride keeps '+hall.name+' available. Review the hall or compare new rides before approving.'
  const warning=risk?(risk.balance<0?' '+risk.provider+' at '+money(risk.cost)+' would leave you '+money(-risk.balance)+' short.':
    ' '+risk.provider+' · '+risk.reason):''
  return {planId:trip.id,guestId:guest.id,proposalId:venue.id,hallName:hall.name,eventId:venue.eventId,
    hallCost:venue.cost,recommendedId:best?.optionId,options,text:text+warning}
}

export async function refreshImpacts(w:Wedding,planner:Planner){
  for(const trip of w.travelPlans||[]){
    if(!liveCab(w,trip))continue
    if(trip.impact)trip.options.sort((a,b)=>a.id.localeCompare(b.id))
    delete trip.impact
    const impact=await compareImpact(w,planner,trip.id)
    if(impact?.options.some(o=>!o.preserves)){
      trip.impact=impact
      // Feed the same recommendation and pickup deadline to the portfolio,
      // decision queue, comparison screen and assistant.
      const preferred=trip.options.find(o=>o.id===impact.recommendedId)
      if(preferred)trip.options=[preferred,...trip.options.filter(o=>o!==preferred)]
    }
  }
}

export async function verifyImpact(w:Wedding,a:Extract<Action,{type:'travelApprove'}>,planner:Planner){
  const impact=await compareImpact(w,planner,a.planId)
  if(!impact)return
  requireThat(Array.isArray(a.optionIds),'Choose a ride.')
  for(const id of a.optionIds){
    const outcome=impact.options.find(o=>o.optionId===id)
    requireThat(outcome?.preserves,outcome?.reason||'Review the current rides before approving.')
  }
  return impact
}
