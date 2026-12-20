// Exercise the route handlers and the migration SQL without a Worker, HTTP
// server, cloud accounts, live model calls or a persistent database.
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { register } from 'node:module'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { test } from 'node:test'
import type { Action, ActionResult, GuestView, Portfolio, Wedding } from '../lib/types'
import { sampleWedding } from '../server/fixtures'
import { hosted } from '../server/hosted'

function binding(sqlite:DatabaseSync){
  function prepare(sql:string){
    const statement=sqlite.prepare(sql)
    return {
      bind(...params:SQLInputValue[]){
        return {
          first:(key?:string)=>{
            const row=statement.get(...params)
            return (key?row?.[key]:row)??null
          },
          all:()=>({results:statement.all(...params)}),
          run:()=>({meta:statement.run(...params)}),
          execute(){return /^SELECT/.test(sql)?this.all():this.run()},
        }
      },
    }
  }
  return {
    prepare,
    batch(statements:ReturnType<ReturnType<typeof prepare>['bind']>[]){
      sqlite.exec('BEGIN')
      try{
        const results=statements.map(s=>s.execute())
        sqlite.exec('COMMIT')
        return results
      }catch(error){
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
}

// Each test worker has a private module registry. Keep request identities
// independent even when two reviewers hit the approval endpoint concurrently.
const identity=new AsyncLocalStorage<string>()
const env:{DB?:ReturnType<typeof binding>;ASSISTANT_URL?:string;ASSISTANT_TOKEN?:string;PLANNER_URL?:string}={}
Object.assign(globalThis,{studioBindings:env,studioIdentity:()=>{
  const userId=identity.getStore()
  return userId?{userId,displayName:userId}:null
}})
register('data:text/javascript,'+encodeURIComponent(`
  const bindings={
    'cloudflare:workers':'export const env=globalThis.studioBindings',
    '@/app/chatgpt-auth':'export const getChatGPTUser=globalThis.studioIdentity',
  }
  export const resolve=(id,ctx,next)=>Object.hasOwn(bindings,id)
    ? {url:'data:text/javascript,'+encodeURIComponent(bindings[id]),shortCircuit:true}
    : next(id,ctx)
`))
const {api,authorizedWeddings}=await import('../server/store')

type HostResponse={wedding:Wedding;version:number;result:ActionResult}
type GuestResponse={view:GuestView;version:number;text:string}
async function call<T>(who:string,path:string,body?:object,status=200,cookie=''){
  const req=new Request('https://test.local/api/'+path,{
    headers:{'X-Baraat':'1','Content-Type':'application/json',cookie},
    method:body?'POST':'GET',body:body&&JSON.stringify(body),
  })
  const response=await identity.run(who,()=>api(req,path.startsWith('host')?'host':'guest'))
  const data=await response.json() as T&{error?:string}
  assert.equal(response.status,status,data.error)
  if(status>=400)assert.deepEqual(Object.keys(data),['error'])
  return {data,invitationKey:response.headers.get('X-Invitation-Key'),cookie:response.headers.get('set-cookie')?.split(';')[0]||''}
}
const host=async(who:string,action:Action,wedding?:string,version?:number,status=200)=>
  (await call<HostResponse>(who,'host',{action,wedding,version},status)).data
const portfolio=async(who:string)=>(await call<Portfolio>(who,'host?portfolio=1')).data
const guest=async(cookie:string,body?:object,status=200)=>(await call<GuestResponse>('','guest',body,status,cookie)).data
const grant=(remove:boolean)=>({type:'member',userId:'second',remove} as const)
const seed={type:'rehearse',scene:'several'} as const
const invite={type:'invite',guestId:'riya'} as const
async function session(w:Wedding,version:number){
  const {result}=await host('first',invite,w.id,version)
  const token=result.invitation!.split('#')[1]
  const {cookie,invitationKey,data}=await call('','guest',{token})
  assert.deepEqual(data,{ok:true})
  assert.ok(cookie)
  assert.equal((await guest(cookie)).view.invitationKey,invitationKey)
  return cookie
}

function migrate(file=':memory:'){
  const sqlite=new DatabaseSync(file)
  const migration=(name:string)=>sqlite.exec(readFileSync(new URL('../drizzle/'+name+'.sql',import.meta.url),'utf8'))
  migration('0000_nifty_hardball')
  // Simulate a pre-Studio workspace with one non-demo wedding.
  const old=sampleWedding()
  old.demo=false
  sqlite.prepare('INSERT INTO weddings VALUES(?,?,?,?,?,?)').run(old.id,'first',old.couple,7,JSON.stringify(old),1)
  migration('0001_studio')
  migration('0002_memories')
  migration('0003_album_sharing')
  migration('0004_demo_passes')
  env.DB=binding(sqlite)
  return {sqlite,old}
}

test('owner assignment, organizer isolation, revocation and sample reset survive the schema upgrade',async t=>{
  const {sqlite,old}=migrate()
  t.after(()=>sqlite.close())
  await call('','host?portfolio=1',undefined,401)
  assert.equal((await portfolio('second')).list.length,0)
  await host('first',seed)
  const before=await portfolio('first')
  assert.equal(before.list.length,5)
  const w=before.list.find(w=>w.code==='mira')!
  const cookie=await session(w,1)
  await call('second','host?id='+w.id,undefined,404)
  await host('second',invite,w.id,1,404)
  await host('first',grant(false),w.id,1)
  assert.equal((await host('first',grant(false),w.id,2)).version,2)
  await host('first',grant(true),w.id,1,409)
  const shared=await portfolio('second')
  assert.deepEqual(shared.list.map(w=>w.id),[w.id])
  assert.deepEqual(shared.owners,[])
  assert.deepEqual((await portfolio('first')).members[w.id],['second'])
  assert.deepEqual((await authorizedWeddings('second')).map(w=>w.id),[w.id])
  await host('second',grant(false),w.id,2,403)
  await host('second',invite,old.id,7,404)
  const since='host?portfolio=1&since='+encodeURIComponent(JSON.stringify(shared.versions))
  assert.deepEqual((await call('second',since)).data,{unchanged:true})
  assert.equal((await call<Portfolio>('second',since+'&as=first')).data.user.id,'second')
  const write=await host('second',{type:'settings',patch:{limit:4100000}},w.id,2)
  assert.equal(write.wedding.limit,4100000)
  for(const scope of ['all',w.id,'unrelated'])
    sqlite.prepare('INSERT INTO studio_threads VALUES(?,?,?,?)').run('second',scope,'chat','{}')
  await host('first',grant(true),w.id,write.version)
  assert.equal((await call<Portfolio>('second',since)).data.list.length,0)
  assert.equal((await authorizedWeddings('second')).length,0)
  await host('second',invite,w.id,write.version+1,404)
  assert.deepEqual(sqlite.prepare('SELECT scope FROM studio_threads').all().map(r=>r.scope),['unrelated'])
  await host('second',seed)
  const others=(await portfolio('second')).versions
  await host('first',seed)
  await guest(cookie,undefined,401)
  const after=await portfolio('first')
  assert.equal(after.list.length,5)
  assert.equal(after.versions[old.id],7)
  assert.ok(!after.list.some(x=>x.id===w.id))
  assert.deepEqual((await portfolio('second')).versions,others)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM invitations').get()?.n,0)
})

test('concurrent reviewers, idempotent receipts and a private guest agree on the one persisted outcome',async t=>{
  const {sqlite}=migrate()
  t.after(()=>sqlite.close())
  const {wedding:w}=await host('first',seed)
  await host('first',grant(false),w.id,1)
  const cookie=await session(w,2)
  const early=await guest(cookie)
  const invitationKey=early.view.invitationKey
  assert.equal(early.view.guest.ride?.pickup,undefined)
  assert.equal(early.view.guest.stay?.floor,'2')
  assert.ok(!JSON.stringify(early).includes('Kesar Cars'))
  const ask={type:'ask',text:'Where do I meet my driver?'}
  await guest(cookie,{version:2,action:ask,invitationKey:'wrong'},401)
  await call('','guest?since=2&invitationKey=wrong',undefined,401,cookie)
  await guest(cookie,{version:2,action:ask,wedding:w.id},403)
  await guest(cookie,{version:2,action:{type:'rsvp',guestId:'guest-001',rsvp:'declining'}},403)
  const cab={type:'travelApprove' as const,planId:w.travelPlans![0].id,optionIds:['cab-0'],key:'cab'}
  const venue={type:'approve',proposalId:w.proposals[0].id,key:'hall'} as const
  const race=await Promise.all(['first','second'].map((who,i)=>identity.run(who,()=>api(new Request('https://test.local/api/host',{
    method:'POST',headers:{'X-Baraat':'1','Content-Type':'application/json'},
    body:JSON.stringify({wedding:w.id,version:2,action:i?venue:cab}),
  }),'host'))))
  assert.deepEqual(race.map(x=>x.status).sort(),[200,409])
  const cabFirst=race[0].ok
  const won=await host('second',cabFirst?cab:venue,w.id,2)
  assert.equal(won.version,3)
  await host('second',cabFirst?venue:cab,w.id,3,422)
  const remaining=cabFirst?{...venue,proposalId:won.wedding.proposals[0].id}:{...cab,planId:won.wedding.travelPlans![0].id}
  const done=await host('first',remaining,w.id,3)
  assert.equal((await host('second',remaining,w.id,3)).version,done.version)
  assert.equal(done.wedding.budget-done.wedding.committed,2_165_000)
  const now=await guest(cookie)
  assert.equal(now.view.guest.ride?.driver,'Vikram Joshi')
  assert.ok(now.view.assignments.some(a=>a.seatId==='reception:amber:12:4'))
  assert.equal(now.view.halls.find(h=>h.id==='amber')?.floor,'2')
  assert.ok(!JSON.stringify(now).includes('committed'))
  await guest(cookie,{action:ask,version:2,invitationKey},409)
  const reply=await guest(cookie,{action:ask,version:4,invitationKey})
  assert.match(reply.text,/Vikram Joshi/)
  assert.equal(reply.version,4)
  assert.equal((await guest(cookie)).version,4)
})

test('a guest question cannot return a stale plan or bypass revocation during model work',async t=>{
  const {sqlite}=migrate()
  const original=globalThis.fetch
  t.after(()=>{
    sqlite.close()
    delete env.ASSISTANT_TOKEN
    delete env.ASSISTANT_URL
    globalThis.fetch=original
  })
  const {wedding:w}=await host('first',seed)
  const cookie=await session(w,1)
  const action={type:'ask',text:'Where is my room?'}
  env.ASSISTANT_URL='http://127.0.0.1:9999'
  env.ASSISTANT_TOKEN='test'
  for(const revoked of [false,true]){
    let queried=false
    globalThis.fetch=async()=>{
      queried=true
      if(revoked)await host('first',{type:'revoke',guestId:'riya'},w.id,2)
      else await host('first',{type:'settings',patch:{limit:2000000}},w.id,1)
      return Response.json({intent:'hotel'})
    }
    await guest(cookie,{action,version:revoked?2:1},revoked?401:409)
    assert.equal(queried,true)
  }
  await guest(cookie,undefined,401)
})

test('reopening the database preserves the session, regenerated approval, guest update and original receipt',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'baraatos-test-'))
  const file=join(directory,'studio.db')
  let {sqlite}=migrate(file)
  t.after(()=>{
    if(sqlite.isOpen)sqlite.close()
    rmSync(directory,{recursive:true,force:true})
  })
  const {wedding:w}=await host('first',seed)
  const cookie=await session(w,1)
  const action={type:'travelApprove' as const,planId:w.travelPlans![0].id,optionIds:['cab-0'],key:'replay'}
  const before=await host('first',action,w.id,1)
  sqlite.close()
  sqlite=new DatabaseSync(file)
  env.DB=binding(sqlite)
  const after=await host('first',action,w.id,1)
  assert.equal(after.version,before.version)
  assert.equal(after.wedding.travelPlans![0].reference,before.wedding.travelPlans![0].reference)
  assert.equal(after.wedding.proposals[0].id,before.wedding.proposals[0].id)
  assert.notEqual(after.wedding.proposals[0].id,w.proposals[0].id)
  const g=await guest(cookie)
  assert.equal(g.view.guest.ride?.plate,'RJ 14 KA 1421')
  const approval={type:'approve',proposalId:after.wedding.proposals[0].id,key:'venue'} as const
  const saved=await host('first',approval,w.id,after.version)
  assert.equal(saved.wedding.budget-saved.wedding.committed,2_165_000)
  assert.equal((await guest(cookie)).view.changes[0].after,'Amber Hall')
})

test('removing a reviewer during a planner call fences the in-flight write',async t=>{
  const {sqlite}=migrate()
  const original=globalThis.fetch
  t.after(()=>{
    sqlite.close()
    delete env.PLANNER_URL
    globalThis.fetch=original
  })
  const {wedding:w}=await host('first',{type:'sample'})
  await host('first',grant(false),w.id,1)
  const request={type:'plan',indoor:true,eventId:'reception',limit:5000000} as const
  const verified=await hosted(w,request)
  env.PLANNER_URL='http://127.0.0.1:9999'
  globalThis.fetch=async()=>{
    await host('first',grant(true),w.id,2)
    return Response.json(verified)
  }
  await host('second',request,w.id,2,409)
  await call('second','host?id='+w.id,undefined,404)
  const current=(await call<HostResponse>('first','host?id='+w.id)).data
  assert.equal(current.version,3)
  assert.equal(current.wedding.proposals.length,0)
})

test('chats and drafts survive reload, respect access changes and leave quotes untouched',async t=>{
  const {sqlite}=migrate()
  t.after(()=>sqlite.close())
  const {conversation}=await import('../server/conversation')
  async function chat(who:string,data?:object,status=200){
    const request=new Request('https://test.local/api/studio',{headers:{'content-type':'application/json','x-baraat':'1'},method:data?'POST':'GET',body:data&&JSON.stringify(data)})
    const r=await identity.run(who,()=>conversation(request))
    const result=await r.json() as {rooms:Record<string,unknown>;answer:{text:string};error?:string}
    assert.equal(r.status,status,result.error)
    return result
  }
  const {wedding:w}=await host('first',seed)
  await chat('',undefined,401)
  const q={type:'ask',topic:'Wedding',text:'What needs my attention?',wedding:w.id}
  await chat('second',q,404)
  await host('first',grant(false),w.id,1)
  const {answer}=await chat('second',q)
  assert.match(answer.text,/decision/)
  const room={draft:'Review tonight',messages:[{text:answer.text,ask:q.text,versions:{[w.id]:2}}]}
  const save={type:'save',topic:q.topic,wedding:'all',weddings:[w.id],room}
  await chat('second',save)
  assert.deepEqual((await chat('second')).rooms,{all:{Wedding:room}})
  assert.deepEqual((await chat('first')).rooms,{})
  assert.equal((await portfolio('second')).versions[w.id],2)
  await chat('second',{...save,topic:'__proto__'},422)
  await host('first',grant(true),w.id,2)
  await chat('second',save,404)
  await chat('second',q,404)
  assert.deepEqual((await chat('second')).rooms,{})
  await host('first',grant(false),w.id,3)
  assert.deepEqual((await chat('second')).rooms,{})
  await chat('second',{...save,weddings:[w.id,'obsolete']},409)
})

test('demo access expires, cleanup is scoped, and real owners cannot assign demo principals',async t=>{
  const {sqlite,old}=migrate()
  t.after(()=>sqlite.close())
  const {reserveDemo}=await import('../server/demo')
  const db=env.DB as unknown as D1Database
  const pass=await reserveDemo(db,true)
  assert.ok(pass?.cookie.includes('; Secure'))
  assert.ok(pass)
  const cookie=pass.cookie.split(';')[0]
  await call('','host',{action:{type:'rehearse',scene:'rain'}},200,cookie)
  const {data}=await call<Portfolio>('','host?portfolio=1',undefined,200,cookie)
  assert.equal(data.list.length,4)
  assert.equal(data.list.some(w=>w.id===old.id),false)
  assert.equal((await call<Portfolio>('first','host?portfolio=1',undefined,200,cookie)).data.list.length,1)
  await host('first',{type:'member',userId:pass.owner,remove:false},old.id,7,422)
  await call('','host?portfolio=1',undefined,401,'ba_demo='+pass.owner.slice(5))
  sqlite.prepare('UPDATE demo_passes SET expires=0 WHERE owner=?').run(pass.owner)
  await call('','host?portfolio=1',undefined,401,cookie)
  await reserveDemo(db,true)
  assert.equal((await authorizedWeddings(pass.owner)).length,0)
  assert.equal((await authorizedWeddings('first'))[0].id,old.id)
})
