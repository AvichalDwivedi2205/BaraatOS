import assert from 'node:assert/strict'
import { test } from 'node:test'
import { project } from '../lib/guest-view'
import { openCases, waitingForHost } from '../lib/studioQueue'
import { scenes, type Wedding } from '../lib/types'
import { hosted } from './hosted'
import { rehearsal } from './rehearsal'
import { sampleWedding } from './fixtures'
import { perform } from './workflow'

const disruption={type:'travelIncident',kind:'cab',guestId:'riya',minutes:45,limit:50_000} as const
const riya=(w:Wedding)=>project(w,'riya','preview')!
const firstCab=(w:Wedding)=>({type:'travelApprove' as const,planId:w.travelPlans![0].id,optionIds:['cab-0'],key:'cab'})
const move=(w:Wedding)=>({type:'approve',proposalId:w.proposals[0].id,key:'venue'} as const)

test('all rehearsal scenes seed the correct clocks, requests, guest counts, floors and budget limits',async()=>{
  const expected={quiet:0,cold:1,several:2,travel:1,blocked:1,moved:0,winter:1,rain:1}
  for(const scene of scenes){
    const samples=await rehearsal(scene,hosted)
    const [mira,isha,zoya,tara]=samples
    assert.deepEqual(samples.map(w=>w.code),['mira','isha','zoya','tara'])
    assert.deepEqual(samples.map(w=>w.guests.length),[120,88,104,96])
    assert.ok(samples.every((w,i)=>w.now===mira.now&&w.paint===i&&w.halls.every(h=>h.floor)))
    assert.equal(riya(mira).guest.stay?.floor,'2')
    assert.equal(waitingForHost(mira).length,expected[scene])
    assert.ok(isha.assignments.filter(a=>a.guestId===isha.guests[0].id).every(a=>a.table===1))
    assert.equal(waitingForHost(zoya).length,0)
    assert.equal(tara.proposals[0].request?.hallId,'amber')
    assert.equal(tara.proposals[0].suggestedLimit,4_000_000)
    if(scene==='several')assert.deepEqual(openCases(samples).map((c:{key:string})=>c.key),
      ['access-guest-088','trip-riyacab','venue-reception','venue-reception'])
    if(scene==='blocked')assert.equal(mira.proposals[0].suggestedLimit,3_800_000)
    if(scene==='moved')assert.equal(riya(mira).changes[0].after,'Amber Hall')
  }
})

test('rain rehearsal keeps the forecast and the hall quote after the replacement ride',async()=>{
  const samples=await rehearsal('rain',hosted)
  const w=samples[0]
  assert.equal(openCases(samples).length,3)
  assert.equal(w.budget-w.committed,3_830_000)
  await perform(w,disruption,hosted)
  assert.equal(waitingForHost(w).length,2)
  await perform(w,{...firstCab(w),optionIds:['cab-1']},hosted)
  assert.equal(w.budget-w.committed,3_800_000)
  const [venue]=waitingForHost(w)
  assert.match(venue.text,/Rain is forecast/)
  assert.equal(venue.p.reason,'Rain forecast')
  await perform(w,move(w),hosted)
  assert.equal(w.budget-w.committed,0)
  assert.equal(w.history.filter(a=>a.reference).length,2)
  assert.equal(riya(w).guest.ride?.driver,'Meera Soni')
  assert.equal(riya(w).assignments.find(s=>s.eventId==='reception')?.seatId,'reception:amber:12:4')
})

for(const first of ['venue','cab'])test('combined rehearsal recovers the other live approval after '+first+' approval',async()=>{
  const samples=await rehearsal('several',hosted)
  let w=samples[0]
  const second=JSON.stringify(samples[1])
  const oldMove=move(w), oldTrip=firstCab(w)
  await perform(w,first==='venue'?oldMove:oldTrip,hosted)
  w=JSON.parse(JSON.stringify(w))
  const [fresh]=waitingForHost(w)
  assert.ok(fresh)
  assert.equal(fresh.p.revision,w.revision)
  assert.notEqual(fresh.id,first==='venue'?oldTrip.planId:oldMove.proposalId)
  assert.match(w.history[0].evidence![0],/AWS Strands/i)
  await assert.rejects(perform(w,first==='venue'?oldTrip:oldMove,hosted))
  await perform(w,first==='venue'?firstCab(w):move(w),hosted)
  assert.equal(w.budget-w.committed,2_165_000)
  assert.equal(w.history.filter(a=>a.reference).length,2)
  assert.equal(waitingForHost(w).length,0)
  const v=riya(w)
  assert.equal(v.assignments.find(s=>s.eventId==='reception')?.seatId,'reception:amber:12:4')
  assert.equal(v.guest.ride?.driver,'Vikram Joshi')
  assert.equal(v.guest.stay?.room,'204')
  assert.equal(v.guest.stay?.checkIn,undefined)
  assert.equal(JSON.stringify(samples[1]),second)
})

test('each outstanding trip gets an independent Strands run at the new revision and keeps its cap',async()=>{
  const w=sampleWedding()
  await perform(w,disruption,hosted)
  await perform(w,{type:'travelPlan',kind:'hotel',guestId:'riya',limit:250000},hosted)
  await perform(w,{type:'travelPlan',kind:'train',guestId:'riya',origin:'Durgapura',limit:18000},hosted)
  await perform(w,{type:'settings',patch:{committed:w.budget-31_000}},hosted)
  const active=w.travelPlans!.filter(t=>t.status!=='stale')
  assert.equal(active.length,3)
  const audits=w.history.filter(a=>a.revision===w.revision&&a.evidence?.[0].includes('Travel review'))
  assert.equal(new Set(audits.map(a=>a.evidence![0])).size,3)
  assert.equal(active.find(t=>t.kind==='train')!.origin,'Durgapura')
  assert.equal(active.find(t=>t.kind==='hotel')!.status,'blocked')
  assert.equal(active.find(t=>t.kind==='cab')!.options.find(o=>!o.reasons.length)!.cost,30000)
  assert.equal(active.find(t=>t.kind==='cab')!.limit,50000)
})

test('planner outage leaves a visible failed request while preserving the withdrawal and the other plan',async()=>{
  const w=sampleWedding()
  await perform(w,disruption,hosted)
  await perform(w,{type:'hallIncident',eventId:'reception',hallId:'lawn'},async()=>{throw new Error('outage')})
  const view=riya(w)
  assert.equal(view.events.find(e=>e.id==='reception')?.hallId,'')
  assert.deepEqual(view.halls.map(h=>h.id),w.halls.map(h=>h.id))
  assert.ok(view.halls.every(h=>h.cost===0&&!h.slots))
  assert.ok(!view.assignments.some(a=>a.eventId==='reception'))
  assert.equal(w.proposals[0].status,'failed')
  assert.equal(w.travelPlans![0].status,'pending')
  await assert.rejects(perform(w,move(w),hosted))
  await perform(w,firstCab(w),hosted)
  assert.equal(w.proposals[0].status,'pending')
  assert.equal(w.proposals[0].limit,w.limit)
})

test('a recheck keeps the chosen hall, rejects stale planner evidence and preserves a tighter cap',async()=>{
  const w=sampleWedding()
  await perform(w,{type:'plan',indoor:true,hallId:'palace',limit:3000000,eventId:'reception'},hosted)
  await perform(w,disruption,async(w,r)=>({...await hosted(w,r),revision:w.revision-1}))
  assert.equal(w.proposals[0].status,'failed')
  assert.equal(w.proposals[0].request?.hallId,'palace')
  assert.equal(w.proposals[0].limit,3000000)
  await perform(w,firstCab(w),hosted)
  assert.equal(w.proposals[0].status,'blocked')
  assert.equal(w.proposals[0].request?.hallId,'palace')
})

test('guest delay deduplicates a missed connection, respects a lower cap and supports handling elsewhere',async()=>{
  const w=sampleWedding()
  await perform(w,{type:'travelPlan',kind:'cab',guestId:'riya',limit:31_000},hosted)
  const delay={type:'delay',guestId:'riya',minutes:45} as const
  await perform(w,delay,hosted)
  assert.equal(riya(w).guest.ride?.driver,'Dev Singh')
  assert.equal(w.travelPlans![0].limit,31_000)
  assert.equal(waitingForHost(w).length,1)
  const saved=JSON.stringify(w)
  assert.equal((await perform(w,delay,hosted)).changed,false)
  assert.equal(JSON.stringify(w),saved)
  await perform(w,{type:'handleTrip',planId:w.travelPlans![0].id},hosted)
  assert.equal(waitingForHost(w).length,0)
  assert.equal(w.committed,294_000_000)
  assert.equal(w.history[0].title,'Decision resolved')
})

test('repeated cancellations and revised ETAs leave one decision per incident',async()=>{
  const w=sampleWedding()
  await perform(w,disruption,hosted)
  const original=w.travelPlans![0].id
  assert.equal((await perform(w,disruption,hosted)).changed,false)
  assert.equal(w.travelPlans![0].id,original)
  await perform(w,{...disruption,minutes:50},hosted)
  assert.equal(riya(w).guest.ride?.delay,50)
  assert.equal(w.decisions.length,1)
  assert.equal(waitingForHost(w).length,1)
  await perform(w,{type:'travelReject',planId:w.travelPlans![0].id},hosted)
  assert.equal(waitingForHost(w).length,1)
  const hall={type:'hallIncident',eventId:'reception',hallId:'lawn'} as const
  await perform(w,hall,hosted)
  assert.equal((await perform(w,hall,hosted)).changed,false)
  assert.equal(w.proposals.length,1)
})
