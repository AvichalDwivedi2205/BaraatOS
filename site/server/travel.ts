import type {Action, Guest, TravelKind, TravelNotice, TravelOption, TravelPlan, Wedding} from '../lib/types'
import { time } from '../lib/format'
import {advance,at,log} from './proposals'
import {integer,money,newId,recordById,requireThat,shift,textField} from './rules'
import {arrivalForQuote,expectedArrival,nextInvitation,quotes} from './travelOptions'

type Request = Extract<Action,{type:'travelPlan'|'travelIncident'}>
type Approval = Extract<Action,{type:'travelApprove'}>
const labels = {cab:'Cab',train:'Train',hotel:'Hotel'}
const issueId = (g:Guest,k:TravelKind) => 'travel-'+k+'-'+g.id
const open = (p:TravelPlan) => ['pending','failed','blocked'].includes(p.status)
const notice = (g:Guest,n:TravelNotice) => {
  g.travel=[n,...(g.travel||[]).filter(item=>item.kind!==n.kind)]
}

function cancel(w:Wedding,g:Guest,k:TravelKind,minutes:number,when:string) {
  const r=g.ride
  let detail:string
  if(k==='cab') {
    requireThat(r?.pickup,'There is no confirmed pickup to cancel.')
    if(minutes) requireThat(r.arrival,'Add the scheduled arrival before reporting a delay.')
    detail='The '+time(r.pickup)+' pickup was cancelled. Please wait for a new pickup time.'
    g.ride={train:r.train,station:r.station,arrival:r.arrival,delay:minutes||r.delay,point:r.point}
  } else if(k==='train') {
    requireThat(r?.train,'There is no train to cancel.')
    detail=r.train+' was cancelled. Check with your host before travelling.'
    g.ride={...r,train:undefined,arrival:undefined,delay:undefined}
  } else {
    requireThat(g.stay,'There is no hotel stay to cancel.')
    detail=g.stay.hotel+' can no longer hold your room. Please contact your host.'
    delete g.stay
  }
  notice(g,{kind:k,status:'cancelled',at:when,title:labels[k]+' cancelled',detail})
  const id=issueId(g,k)
  w.decisions=w.decisions.filter(d=>d.id!==id && (k!=='cab'||d.id!=='delay-'+g.id))
  w.decisions.unshift({id,at:when,guestId:g.id,title:g.name+' needs a new '+k,detail})
  advance(w)
  log(w,labels[k]+' cancelled · '+g.name,detail+(minutes?' Train delayed by '+minutes+' minutes.':''))
}

export function planTravel(w:Wedding,a:Request) {
  const g=recordById(w.guests,a.guestId,'guest'), k=a.kind, when=at(w)
  requireThat(k==='cab'||k==='train'||k==='hotel','Choose a cab, train or hotel.')
  const limit=integer(a.limit,'a travel limit in paise')
  const origin=k==='train'?textField(a.origin,'the departure station',100,true):undefined
  const event=nextInvitation(w,g,when)
  requireThat(event,'This guest needs an upcoming invitation to plan travel.')
  if(a.type==='travelIncident') {
    const minutes=a.minutes==null?0:integer(a.minutes,'the delay in minutes',0,1440)
    requireThat(!minutes || k==='cab','Report a train delay with the cancelled pickup.')
    cancel(w,g,k,minutes,when)
    if(g.id==='riya' && k!=='hotel')delete w.arrivalAlert
  }
  const traveller=k==='cab'?arrivalForQuote(w,g):g
  const lost=(traveller!==g && w.arrivalAlert?.cancelled) || g.travel?.some(n=>n.kind===k&&n.status==='cancelled')
  const eta=expectedArrival(traveller.ride)
  const late=k==='cab'&&eta&&traveller.ride?.delay
  const reason=(late?'Train delayed by '+late+' minutes · Expected at '+time(eta!)+'. ':'')+
    (lost?labels[k]+' cancelled.':late?'Review the onward pickup.':'Compare '+k+' reservations for '+g.name+'.')
  const p:TravelPlan={id:newId('trip'),revision:w.revision,guestId:g.id,kind:k,eventId:event.id,at:when,
    reason,limit,origin,status:'pending',options:[],attempts:[]}
  p.options=quotes(w,g,p,event,when)
  const best=p.options.find(o=>!o.reasons.length)
  if(!best)p.status='blocked'
  w.travelPlans??=[]
  for(const old of w.travelPlans) if(old.guestId===g.id && old.kind===k && open(old)) old.status='stale'
  w.travelPlans.unshift(p)
  log(w,labels[k]+(best?' options ready':' needs attention'),g.name+' · '+reason,{
    evidence:p.options.map(o=>o.provider+' · '+money(o.cost)+' · '+(o.reasons.join(' ')||o.title))})
  return {}
}

// Delay reports can suggest a new ride. They cannot cancel one or authorize any spend.
export function checkConnection(w:Wedding,g:Guest,limit=50000) {
  const eta=expectedArrival(g.ride)
  if(g.rsvp==='attending' && eta && g.ride?.pickup && shift(eta,10)>g.ride.pickup && nextInvitation(w,g,at(w))) {
    planTravel(w,{type:'travelPlan',guestId:g.id,kind:'cab',limit})
  }
}

const signature = (a:Approval) => JSON.stringify([a.planId,a.optionIds,a.response??'normal'])
export function travelReplay(w:Wedding,a:Approval) {
  requireThat(typeof a.key==='string' && /^[A-Za-z0-9:_-]{1,128}$/.test(a.key) && !(a.key in Object.prototype),
    'Use a valid booking key.')
  const saved=w.travelReceipts?.[a.key]
  if(!saved) return
  requireThat(saved.signature===signature(a),'That booking key was used for a different request.')
  return {message:saved.message}
}

// Storage omits undefined ride fields. Rebuilding a cancelled trip can then
// insert the same fields in a different order. Compare the full persisted
// quote, preserving array order and every value while sorting object keys.
export function quoteSnapshot(offer:TravelOption) {
  return JSON.stringify(offer, (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
  })
}

export function approveTravel(w:Wedding,a:Approval) {
  const replay=travelReplay(w,a)
  if(replay)return replay
  const p=recordById(w.travelPlans||[],a.planId,'travel plan')
  requireThat(p.revision===w.revision && (p.status==='pending'||p.status==='failed'),'Review a current, eligible travel plan.')
  const ids=a.optionIds, outcome=a.response??'normal'
  requireThat(Array.isArray(ids)&&ids.length>0 && ids.length<=p.options.length && new Set(ids).size===ids.length,
    'Choose a first option and only the backups you approve.')
  requireThat(outcome==='normal'||(w.demo&&(outcome==='first'||outcome==='all')),'Invalid provider response.')
  const g=recordById(w.guests,p.guestId,'traveller'), now=at(w), event=nextInvitation(w,g,now)
  requireThat(event && event.id===p.eventId,'The event time has changed. Review the trip again.')
  const checked=quotes(w,g,p,event,now)
  const allowed=ids.map(id=>{
    const offer=recordById(p.options,id,'approved option')
    const current=recordById(checked,id,'provider')
    requireThat(!current.reasons.length,current.reasons.join(' '))
    requireThat(quoteSnapshot(offer)===quoteSnapshot(current),'The reservation changed. Compare fresh options.')
    return current
  })
  // Local provider adapter. A definite decline is the only reason to advance to
  // another named option. The entire attempt ledger is saved with the result.
  const attempts:TravelPlan['attempts']=[]
  const booked=allowed.find((o,i)=>{
    const declined=outcome==='all'||(outcome==='first'&&i===0)
    attempts.push({provider:o.provider,optionId:o.id,status:declined?'failed':'confirmed',
      detail:declined?'No charge':money(o.cost)})
    return !declined
  })
  p.attempts.push(...attempts)
  const evidence=attempts.map(x=>x.provider+' · '+x.detail)
  let message:string
  if(!booked) {
    p.status='failed'
    message='No approved option was available. No charge. Retry or compare alternatives.'
    log(w,labels[p.kind]+' booking failed',g.name+' · '+message,{evidence})
  } else {
    const reference='BR-'+crypto.randomUUID().slice(0,8).toUpperCase()
    p.status='committed'
    p.reference=reference
    if((p.kind==='cab'||p.kind==='train') && g.id==='riya')delete w.arrivalAlert
    if(booked.ride)g.ride={...booked.ride}
    if(booked.stay)g.stay={...booked.stay}
    if(p.kind==='cab' && g.stay && (!g.stay.checkIn || g.stay.checkIn<=event.start)) {
      g.stay={...g.stay,checkIn:undefined,departure:undefined}
      const hotel=g.travel?.find(n=>n.kind==='hotel'&&n.status==='confirmed')
      if(hotel)hotel.detail='Room held. Check in after the celebrations.'
    }
    const details = p.kind==='train' ? booked.title+' · '+p.origin+' to '+booked.ride!.station
      : p.kind==='cab' ? booked.title+' · Direct to '+w.venue+' by '+time(booked.arrivalAtVenue!)
      : booked.title+' · '+booked.detail
    notice(g,{kind:p.kind,at:now,status:'confirmed',reference,title:labels[p.kind]+' confirmed · '+booked.provider,
      detail:details})
    w.committed+=booked.cost
    w.decisions=w.decisions.filter(d=>d.id!==issueId(g,p.kind) && (p.kind==='hotel'||d.id!=='delay-'+g.id))
    advance(w)
    message=booked.provider+' confirmed · '+money(booked.cost)+' · '+reference
    log(w,labels[p.kind]+' confirmed for '+g.name,booked.title+' · '+booked.provider+' · +'+money(booked.cost),
      {reference,evidence})
  }
  w.travelReceipts??={}
  w.travelReceipts[a.key]={planId:p.id,signature:signature(a),message}
  return {message}
}

export function rejectTravel(w:Wedding,id:string,handled=false) {
  const p=recordById(w.travelPlans||[],id,'travel plan')
  requireThat(open(p),'This travel request is closed.')
  p.status='rejected'
  if(handled){
    if(p.kind==='cab' && p.guestId==='riya')delete w.arrivalAlert
    w.decisions=w.decisions.filter(d=>d.id!=='travel-'+p.kind+'-'+p.guestId &&
      (p.kind!=='cab'||d.id!=='delay-'+p.guestId))
    log(w,'Decision resolved',recordById(w.guests,p.guestId,'guest').name+' · '+labels[p.kind]+' handled elsewhere. No reservation made.')
    return {message:'Handled elsewhere.'}
  }
  log(w,'Travel options declined',recordById(w.guests,p.guestId,'guest').name+' · No reservation made.')
  return {message:'Options declined. No reservation made.'}
}
