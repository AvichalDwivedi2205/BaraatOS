import assert from 'node:assert/strict'
import { test } from 'node:test'
import { time } from '../lib/format'
import { project } from '../lib/guest-view'
import { waitingForHost } from '../lib/studioQueue'
import type { Wedding } from '../lib/types'
import { hosted } from './hosted'
import { compareImpact } from './impact'
import { rehearsal } from './rehearsal'
import { perform } from './workflow'

const late={type:'travelIncident',guestId:'riya',kind:'cab',minutes:45,limit:50_000} as const
const cab=(w:Wedding,optionIds:string[])=>({
  type:'travelApprove' as const,planId:w.travelPlans![0].id,key:'cab',optionIds,
})
const move=(w:Wedding)=>({type:'approve',proposalId:w.proposals[0].id,key:'move'} as const)
async function winter(){
  const [w]=await rehearsal('winter',hosted)
  assert.equal(w.budget-w.committed,3_830_000)
  assert.equal(w.proposals[0].status,'pending')
  assert.equal(w.proposals[0].hallId,'amber')
  assert.equal(await compareImpact(w),undefined)
  await perform(w,late,hosted)
  return w
}

test('the winter comparison runs real planner checks on copies for both timely rides and never writes',async()=>{
  const w=await winter()
  const snapshot=JSON.stringify(w)
  const checks:number[]=[]
  const result=await compareImpact(w,async(projected,request)=>{
    assert.notEqual(projected.guests,w.guests)
    assert.equal(request.hallId,'amber')
    assert.equal(request.limit,w.limit)
    assert.equal(projected.guests.find(g=>g.id==='riya')?.ride?.delay,45)
    checks.push(projected.budget-projected.committed)
    return hosted(projected,request)
  })
  assert.deepEqual(checks,[3_795_000,3_800_000])
  assert.equal(JSON.stringify(w),snapshot)
  assert.equal(result?.text,w.travelPlans![0].impact?.text)
  assert.ok(result?.options.every(o=>o.evidence?.includes('AWS Strands')))
  assert.equal(result?.recommendedId,'cab-1')
  assert.deepEqual(result?.options.map(o=>[o.optionId,o.preserves,o.balance]),[['cab-0',false,-5000],['cab-1',true,0]])
  assert.match(result!.text,/Pink City Rides.*₹300.*4:20 pm.*4:50 pm.*₹38,000.*Amber Hall.*₹350.*₹50 short/)
  const [ticket]=waitingForHost(w)
  assert.equal(time(ticket.due),'16:20')
  assert.match(ticket.text,/Pink City Rides/)
  assert.equal(w.history.filter(row=>row.reference).length,0)
  const view=project(w,'riya','test')!
  assert.equal(view.guest.ride?.pickup,undefined)
  assert.doesNotMatch(JSON.stringify(view),/Pink City Rides|Kesar Cars|impact|Amber Hall.*₹/)
})

test('unsafe primary and backup options fail before any provider attempt even if the displayed impact was tampered with',async()=>{
  const w=await winter()
  w.travelPlans![0].impact!.options[0].preserves=true
  const snapshot=JSON.stringify(w)
  for(const ids of [['cab-0'],['cab-1','cab-0']]){
    await assert.rejects(perform(w,cab(w,ids),hosted),/₹50 short for Amber Hall/)
    assert.equal(JSON.stringify(w),snapshot)
  }
  await assert.rejects(perform(w,cab(w,['cab-1']),async()=>{throw Error('unavailable')}),/Could not verify/)
  assert.equal(JSON.stringify(w),snapshot)
})

test('the ₹300 ride and ₹38,000 hall each require a fresh, separate approval',async()=>{
  const w=await winter()
  const old=move(w)
  await perform(w,cab(w,['cab-1']),hosted)
  assert.equal(w.budget-w.committed,3_800_000)
  const guest=project(w,'riya','test')!
  assert.equal(guest.guest.ride?.driver,'Meera Soni')
  assert.equal(time(guest.guest.ride!.pickup!),'16:20')
  assert.equal(guest.guest.stay?.room,'204')
  assert.equal(guest.events.find(e=>e.id==='reception')?.hallId,'lawn')
  assert.equal(w.proposals[0].status,'pending')
  assert.notEqual(old.proposalId,w.proposals[0].id)
  assert.equal(await compareImpact(w),undefined)
  await assert.rejects(perform(w,old,hosted),/plan changed/i)
  const saved:Wedding=JSON.parse(JSON.stringify(w))
  await perform(saved,move(saved),hosted)
  assert.equal(saved.budget,saved.committed)
  assert.equal(saved.history.filter(a=>a.reference).length,2)
  assert.equal(project(saved,'riya','test')!.assignments.find(a=>a.eventId==='reception')?.seatId,'reception:amber:12:4')
})

test('venue first, a rejected venue and a tighter budget all recalculate the recommendation',async()=>{
  const first=await winter()
  await perform(first,move(first),hosted)
  assert.equal(first.budget-first.committed,30_000)
  assert.equal(first.travelPlans![0].impact,undefined)
  await assert.rejects(perform(first,cab(first,['cab-0']),hosted),/remaining wedding budget/)
  await perform(first,cab(first,['cab-1']),hosted)
  assert.equal(first.budget,first.committed)

  const declined=await winter()
  await perform(declined,{type:'reject',proposalId:declined.proposals[0].id},hosted)
  assert.equal(declined.travelPlans![0].impact,undefined)
  assert.equal(declined.travelPlans![0].options[0].id,'cab-0')
  await perform(declined,cab(declined,['cab-0']),hosted)
  assert.equal(declined.budget-declined.committed,3_795_000)

  const tight=await winter()
  await perform(tight,{type:'settings',patch:{committed:tight.committed+100}},hosted)
  const impact=tight.travelPlans![0].impact!
  assert.equal(impact.recommendedId,undefined)
  assert.ok(impact.options.every(o=>!o.preserves))
  await assert.rejects(perform(tight,cab(tight,['cab-1']),hosted),/₹1 short/)
})
