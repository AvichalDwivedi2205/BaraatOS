import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply,sampleWedding} from './engine'
import type {Action,Wedding} from '../lib/types'
import {time} from '../lib/format'

const disruption = {type:'travelIncident',kind:'cab',guestId:'riya',minutes:45,limit:50_000} as const
const guest = (w:Wedding) => w.guests.find(g=>g.id==='riya')!
const current = (w:Wedding) => w.travelPlans![0]
const approve = (w:Wedding,optionIds=['cab-0'],response:'normal'|'first'|'all'='normal',key='choice-1') =>
  ({type:'travelApprove',planId:current(w).id,optionIds,key,response} as const)
const copy = (w:Wedding):Wedding => JSON.parse(JSON.stringify(w))
function refuses(w:Wedding,action:Action) {
  const before=JSON.stringify(w)
  assert.throws(()=>apply(w,action))
  assert.equal(JSON.stringify(w),before)
}

test('a missed connection proposes a new cab but never changes the confirmed ride or budget',()=>{
  const w=sampleWedding()
  const plate=guest(w).ride!.plate
  apply(w,{type:'delay',guestId:'riya',minutes:45})
  const p=current(w)
  assert.equal(p.status,'pending')
  assert.equal(guest(w).ride?.plate,plate)
  assert.equal(w.committed,294000000)
  assert.equal(time(p.options[0].ride!.pickup!),'16:15')
  assert.equal(time(p.options[0].arrivalAtVenue!),'16:45')
  assert.equal(p.options[0].cost,35000)
  assert.match(p.options[2].reasons.join(' '),/after Marriage ceremony/)
  apply(w,{type:'travelReject',planId:p.id})
  assert.equal(w.decisions[0].id,'delay-riya')
  assert.equal(guest(w).ride?.plate,plate)
  refuses(w,approve(w))
})

test('cab cancellation withdraws unsafe instructions, approval skips a missed hotel stop and preserves the venue workflow',()=>{
  let w=sampleWedding()
  apply(w,disruption)
  assert.equal(guest(w).ride?.pickup,undefined)
  assert.equal(guest(w).ride?.contact,undefined)
  assert.equal(guest(w).travel?.[0].status,'cancelled')
  assert.equal(w.committed,294000000)
  w=copy(w)
  const a=approve(w)
  apply(w,a)
  const g=guest(w)
  assert.equal(g.ride?.plate,'RJ 14 KA 1421')
  assert.equal(g.ride?.delay,45)
  assert.equal(g.stay?.room,'204')
  assert.equal(g.stay?.checkIn,undefined)
  assert.equal(g.stay?.departure,undefined)
  assert.equal(g.travel?.[0].status,'confirmed')
  assert.equal(g.travel?.[0].reference,current(w).reference)
  assert.equal(w.decisions.length,0)
  assert.equal(w.committed,294035000)
  const before=JSON.stringify(w)
  apply(w,a)
  assert.equal(JSON.stringify(w),before)
  refuses(w,{...a,optionIds:['cab-1']})
  refuses(w,{...a,key:'another'})
  const {proposalId}=apply(w,{type:'plan',indoor:true,eventId:'reception',limit:5000000})
  apply(w,{type:'approve',proposalId:proposalId!,key:'venue'})
  assert.equal(w.budget-w.committed,2165000)
  assert.equal(w.assignments.find(x=>x.guestId===g.id&&x.eventId==='reception')?.seatId,'reception:amber:12:4')
  assert.equal(w.assignments.find(x=>x.guestId===g.id&&x.eventId==='ceremony')?.hallId,'lotus')
  assert.equal(g.ride?.plate,'RJ 14 KA 1421')
})

test('provider declines advance only through explicitly named, verified choices and charge once',()=>{
  const w=sampleWedding()
  apply(w,disruption)
  const fail=approve(w,['cab-0'],'first')
  apply(w,fail)
  apply(w,fail)
  assert.equal(current(w).attempts.length,1)
  assert.equal(current(w).status,'failed')
  assert.equal(w.committed,294000000)
  assert.equal(guest(w).ride?.pickup,undefined)
  refuses(w,approve(w,['cab-0','cab-2'],'first','unsafe'))
  refuses(w,approve(w,['cab-1','cab-1'],'first','dup'))
  refuses(w,approve(w,[],'normal','empty'))
  refuses(w,approve(w,['cab-0','missing'],'normal','bad'))
  const retry=approve(w,['cab-0','cab-1'],'first','second')
  apply(w,retry)
  apply(w,retry)
  assert.deepEqual(current(w).attempts.map(x=>x.status),['failed','failed','confirmed'])
  assert.equal(guest(w).ride?.plate,'RJ 14 PC 2318')
  assert.equal(time(guest(w).ride!.pickup!),'16:20')
  assert.equal(w.committed,294030000)
  assert.equal(w.history.filter(h=>h.reference).length,1)
})

test('rechecks price, budget, availability, attendance, time and revision at approval',()=>{
  for(const edit of ['quote','budget','plate','decline','clock','stale','key','response']) {
    const w=sampleWedding()
    apply(w,disruption)
    const a=approve(w)
    if(edit==='quote')current(w).options[0].cost=1
    if(edit==='budget')w.budget=w.committed+100
    if(edit==='plate')w.guests[0].ride={...current(w).options[0].ride,plate:'rj-14ka1421'}
    if(edit==='decline')guest(w).rsvp='declining'
    if(edit==='clock')w.now=current(w).options[0].ride!.pickup!
    if(edit==='stale')apply(w,{type:'clock',now:w.now})
    refuses(w,edit==='key'?{...a,key:'__proto__'}:edit==='response'?{...a,response:'bogus'} as unknown as Action:a)
  }
})

test('limited budget, unreachable venue, missing inputs and step-free access fail closed',()=>{
  const w=sampleWedding()
  guest(w).stepFree=true
  apply(w,{...disruption,limit:25000})
  assert.equal(current(w).status,'blocked')
  assert.match(current(w).options[2].reasons.join(' '),/Step-free/)
  refuses(w,approve(w))
  apply(w,{type:'travelPlan',guestId:'guest-001',kind:'cab',limit:50000})
  assert.equal(current(w).status,'blocked')
  apply(w,{type:'travelPlan',guestId:'riya',kind:'cab',limit:30000})
  assert.equal(current(w).options.filter(o=>!o.reasons.length).length,1)
  apply(w,approve(w,['cab-1']))
  assert.equal(w.committed,294030000)
})

test('rail provider failure keeps existing service and booked onward cab, cancellation removes rail until replacement',()=>{
  const w=sampleWedding()
  const request={type:'travelPlan',kind:'train',guestId:'riya',limit:200000,origin:'Durgapura'} as const
  apply(w,request)
  const original=JSON.stringify(guest(w))
  apply(w,approve(w,['train-0','train-1'],'all'))
  assert.equal(JSON.stringify(guest(w)),original)
  apply(w,{...request,type:'travelIncident'})
  assert.equal(guest(w).ride?.train,undefined)
  assert.equal(guest(w).ride?.arrival,undefined)
  assert.equal(guest(w).travel?.[0].status,'cancelled')
  refuses(w,approve(w,['train-2'],'normal','miss'))
  apply(w,approve(w,['train-0','train-1'],'first','rail'))
  assert.equal(guest(w).ride?.train,'Shekhawati Express')
  assert.equal(time(guest(w).ride!.arrival!),'15:25')
  assert.equal(time(guest(w).ride!.pickup!),'15:35')
  assert.equal(guest(w).ride?.delay,undefined)
  assert.equal(w.committed,294018000)
  apply(w,{...request,origin:'Delhi'})
  assert.equal(current(w).status,'blocked')
})

test('an approved rail quote survives a cancellation and a storage round trip, but a changed connection does not',()=>{
  const initial=sampleWedding()
  apply(initial,{type:'travelIncident',kind:'train',guestId:'riya',limit:200000,origin:'Durgapura'})
  const w=copy(initial)
  const approval=approve(w,['train-0'])
  const modified=copy(w)
  current(modified).options[0].ride!.point='Different gate'
  refuses(modified,approval)

  const pickup=guest(w).ride!.pickup
  apply(w,approval)
  apply(w,approval)
  assert.equal(guest(w).ride?.train,'Aravali Link')
  assert.equal(guest(w).ride?.pickup,pickup)
  assert.equal(current(w).attempts.length,1)
  assert.equal(w.committed-initial.committed,22000)
})

test('hotel replacement avoids occupied rooms, permits explicit retry and scopes confirmations to the record',()=>{
  const w=sampleWedding()
  w.guests[1].stay={hotel:'Raj Garden Inn',room:'201'}
  apply(w,{type:'travelIncident',guestId:'riya',kind:'hotel',limit:300000})
  assert.equal(guest(w).stay,undefined)
  refuses(w,approve(w,['hotel-0']))
  apply(w,approve(w,['hotel-1'],'all'))
  assert.equal(guest(w).stay,undefined)
  assert.equal(w.committed,294000000)
  apply(w,approve(w,['hotel-1'],'normal','retry'))
  assert.equal(guest(w).stay?.hotel,'Neem Courtyard')
  assert.equal(w.committed,294220000)
  const ref=guest(w).travel?.[0].reference
  apply(w,{type:'guest',guest:{...guest(w),name:'Riya',travel:[]}})
  assert.equal(guest(w).travel?.[0].reference,ref)
  apply(w,{type:'guest',guest:{...guest(w),stay:{hotel:'Other'}}})
  assert.equal(guest(w).travel?.length,0)
})

test('Strands independently checks spend and the connection, failing closed if its result is malformed',async t=>{
  const {checkNewTravelPlan}=await import('./travelGraph')
  const {Graph,Status}=await import('@strands-agents/sdk/multiagent')
  const w=sampleWedding()
  apply(w,disruption)
  await checkNewTravelPlan(w)
  assert.equal(current(w).status,'pending')
  assert.match(w.history[0].evidence![0],/AWS Strands Agents/)
  assert.match(w.history[0].evidence![3],/2$/)
  t.mock.method(Graph.prototype,'invoke',async()=>({status:Status.COMPLETED,results:[]}))
  await checkNewTravelPlan(w)
  assert.equal(current(w).status,'blocked')
  assert.equal(guest(w).ride?.pickup,undefined)
  refuses(w,approve(w))
})
