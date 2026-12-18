// Production bundle in the loopback emulator, with two synthetic Sites-dispatch identities.
// The CLI dev sign-in supports only one user. Never send test headers over the internet.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const url='http://127.0.0.1:5250/api/host'
const a='test-'+randomUUID(),b='test-'+randomUUID()
async function request(owner,body,code=200,path=''){
 const r=await fetch(url+path,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-baraat':'1','oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@test.invalid'},body:body?JSON.stringify(body):null})
 const j=await r.json()
 if(r.status!==code)console.error('unexpected response',j.error?.slice(0,120))
 assert.equal(r.status,code)
 return j
}
const {wedding:w,version}=await request(a,{action:{type:'sample'}})
assert.equal(w.guests.length,120)
const draft={wedding:w.id,version,action:{type:'plan',eventId:'reception',indoor:true,limit:5000000}}
await request(b,null,404,'?id='+w.id)
await request(b,draft,404)
assert.equal((await request(b)).list.length,0)
const data=await request(a,draft)
const p=data.wedding.proposals.find(p=>p.id===data.result.proposalId)
assert.equal(p.hallId,'amber')
assert.match(p.mode,/Strands/)
const confirm={wedding:w.id,version:data.version,action:{type:'approve',key:randomUUID(),proposalId:p.id}}
await request(b,confirm,404)
const approved=await request(a,confirm)
assert.equal(approved.wedding.budget-approved.wedding.committed,2200000)
assert.equal(approved.wedding.reservations.length,2)
console.log('PASS built Worker, two owner scopes, Strands and sandbox commit')

const incident={wedding:w.id,version:approved.version,action:{type:'travelIncident',guestId:'riya',kind:'cab',limit:50000,minutes:45}}
await request(b,incident,404)
const cab=await request(a,incident)
assert.match(cab.wedding.history[0].evidence[0],/AWS Strands Agents · Travel review/)
const trip=cab.wedding.travelPlans[0]
assert.equal(trip.status,'pending')
const backup={wedding:w.id,version:cab.version,action:{type:'travelApprove',planId:trip.id,key:randomUUID(),optionIds:['cab-0','cab-1'],response:'first'}}
await request(b,backup,404)
const saved=await request(a,backup)
const receipt=await request(a,backup)
assert.equal(receipt.version,saved.version)
assert.equal(saved.wedding.budget-saved.wedding.committed,2170000)
assert.equal(saved.wedding.guests.find(g=>g.id==='riya').ride.plate,'RJ 14 PC 2318')
assert.deepEqual(saved.wedding.travelPlans[0].attempts.map(t=>t.status),['failed','confirmed'])
console.log('PASS built Worker, Strands travel shortlist, scoped fallback and replay')
