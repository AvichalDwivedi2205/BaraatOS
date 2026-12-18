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
