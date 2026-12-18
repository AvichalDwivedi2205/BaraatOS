import { env } from 'cloudflare:workers'
import type { Wedding, GuestView, Action, ActionResult } from '@/lib/types'
import { apply, createWedding, sampleWedding, parseCommand } from './engine'
import { getChatGPTUser } from '@/app/chatgpt-auth'
import { checkNewTravelPlan } from './travelGraph'
import { travelReplay } from './travel'
import { withdrawHall } from './proposals'
import { runPlanner } from './service'

const db = () => env.DB!
type Row = {id:string;version:number;data:string;owner:string}
type Body = {action:Action;wedding?:string;version?:number;token?:string}
const err = (message:string,status=422) => json({error:message},status)
const json = (data:unknown,status=200,headers?:Record<string,string>)=> Response.json(data,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',...headers}})
const conflict = ()=> err('The plan changed while you were reviewing it. Check the latest version and try again.',409)
const opaque=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
async function digest(value:string){
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
}
const frozen = (data:string):Wedding=>JSON.parse(data)
function fresh(w:Wedding){
  // Retire old example identifiers in existing private workspaces.
  const ride=w.demo?w.guests.find(g=>g.id==='riya')?.ride:undefined
  if(ride?.plate==='DEMO-07')ride.plate='RJ 14 KB 0707'
  if(ride?.train==='Jaipur Express · DEMO-29')ride.train='Jaipur Express'
  return w.demo?w:{...w,now:new Date().toISOString()}
}
function project(w:Wedding,id:string,invitationKey:string):GuestView|undefined{
  const g=w.guests.find(x=>x.id===id)
  if(!g) return
  const {id:guestId,name,rsvp,eventIds,stepFree,ride,stay,travel}=g
  const guest={id:guestId,name,rsvp,eventIds,stepFree,ride,stay,travel}
  const {couple,city,date,endDate,venue,address,host,contact,demo,now,revision}=w
  const events=w.events.filter(x=>eventIds.includes(x.id)).map(e=>e.venuePending?{...e,hallId:''}:e).sort((a,b)=>a.start.localeCompare(b.start))
  const assignments=w.assignments.filter(x=>x.guestId===id&&events.some(e=>e.id===x.eventId&&e.hallId===x.hallId)&&x.revision===revision)
  const changes=w.history.filter(a=>a.eventId&&events.some(e=>e.id===a.eventId&&!e.venuePending)&&a.fromHallId&&a.toHallId&&a.fromHallId!==a.toHallId)
    .sort((a,b)=>b.revision-a.revision).map(a=>({eventId:a.eventId!,at:a.at,before:w.halls.find(h=>h.id===a.fromHallId)?.name||'Previous hall',after:w.halls.find(h=>h.id===a.toHallId)?.name||'New hall'}))
  const halls = w.halls.map(({id,name,entrance,capacity,tables,indoor,accessible})=>
    ({id,name,entrance,capacity,tables,indoor,accessible,available:true,cost:0}))
  return {invitationKey,couple,city,date,endDate,venue,address,host,contact,demo,now,revision,guest,events,assignments,halls,changes}
}
async function write(row:Row,w:Wedding,session?:string){
  // A single compare-and-swap includes the reservation, assignments, audit, balance and idempotency receipt.
  const sql='UPDATE weddings SET data=?, label=?, updated=?, version=version+1 WHERE id=? AND version=? AND owner=?'
  const args=[JSON.stringify(w),w.couple,Date.now(),w.id,row.version,row.owner]
  const auth=' AND EXISTS (SELECT 1 FROM guest_sessions s JOIN invitations i ON i.id=s.invitation WHERE s.id=? AND i.wedding=weddings.id AND i.revoked=0 AND min(s.expires,i.expires)>?)'
  const r=await db().prepare(sql+(session?auth:'')).bind(...args,...(session?[session,Date.now()]:[])).run()
  return r.meta.changes===1
}
async function list(owner:string){
  return (await db().prepare('SELECT id,label FROM weddings WHERE owner=? ORDER BY updated DESC').bind(owner).all()).results
}
async function host(req:Request,body?:Body){
  const user=await getChatGPTUser()
  if(!user)return err('Sign in to open your weddings.',401)
  const owner=user.userId, url=new URL(req.url)
  let action=body?.action
  if(action?.type==='sample'||action?.type==='create'){
    const w=action.type==='sample'?sampleWedding():createWedding(action.data)
    await db().prepare('INSERT INTO weddings (id,owner,label,version,data,updated) VALUES(?,?,?,1,?,?)').bind(w.id,owner,w.couple,JSON.stringify(w),Date.now()).run()
    return json({wedding:w,version:1,list:await list(owner)})
  }
  const id=body?.wedding||url.searchParams.get('id')
  if(body&&!id)return err('Choose a wedding.')
  if(id&&typeof id!=='string')return err('Invalid wedding.')
  const row=await (id?db().prepare('SELECT * FROM weddings WHERE owner=? AND id=?').bind(owner,id):
    db().prepare('SELECT * FROM weddings WHERE owner=? ORDER BY updated DESC LIMIT 1').bind(owner)).first<Row>()
  if(!row) return id?err('Wedding unavailable.',404):json({wedding:null,list:[],version:0})
  if(!body&&url.searchParams.get('since')===String(row.version))return json({unchanged:true,version:row.version})
  const w=fresh(frozen(row.data))
  if(!body)return json({wedding:w,version:row.version,list:await list(owner)})
  if(!action||!['invite','revoke','command','plan','approve','reject','dismiss','guest','hall','event','seat','clock','settings','hallIncident','travelPlan','travelIncident','travelApprove','travelReject'].includes(action.type))return err('Unknown organizer action.')
  const respond=(result:ActionResult,version=row.version)=>json({wedding:w,version,result})
  if(action.type==='approve'&&Object.hasOwn(w.receipts,action.key)&&w.receipts[action.key]===action.proposalId)return respond({message:'Already approved. No additional charge.'})
  if(action.type==='travelApprove'){
    const receipt=travelReplay(w,action)
    if(receipt)return respond(receipt)
  }
  if(row.version!==body.version)return conflict()
  if(action.type==='invite'||action.type==='revoke'){
    const guest=action.guestId
    if(!w.guests.some(g=>g.id===guest))return err('Choose a guest.')
    if(action.type==='revoke'){
      await db().prepare('UPDATE invitations SET revoked=1 WHERE wedding=? AND guest=?').bind(row.id,guest).run()
      return respond({message:'Links and active guest sessions revoked.'})
    }
    const token=opaque()
    await db().prepare('INSERT INTO invitations (id,wedding,guest,expires) VALUES(?,?,?,?)').bind(await digest(token),row.id,guest,Date.now()+7*86400000).run()
    return respond({invitation:'/guest#'+token})
  }
  if(action.type==='command'){
    const parsed=parseCommand(w,action.text)
    if(!('type' in parsed))return respond(parsed)
    action=parsed
  }
  const withdrawal=action.type==='hallIncident'
  if(action.type==='hallIncident')action=withdrawHall(w,action)
  // A planner outage must not send guests to a cancelled hall. Keep the
  // withdrawal and the organizer's unresolved alert even when no draft exists.
  let external
  try {
    external=action.type==='plan'?await runPlanner(w,action):undefined
  } catch(error) {
    if(!withdrawal)throw error
    return await write(row,w)?respond({message:'Hall withdrawn. Planning could not finish. Compare alternatives again.'},row.version+1):conflict()
  }
  const previousId=w.travelPlans?.[0]?.id
  const result=apply(w,action,external)
  await checkNewTravelPlan(w,previousId)
  return await write(row,w)?respond(result,row.version+1):conflict()
}
const inactive=()=>err('This invitation is unavailable or has expired. Ask your host for a new link.',401)
async function guest(req:Request,body?:Body){
  if(body?.token){
    if(!/^[0-9a-f]{64}$/.test(body.token))return inactive()
    const key=await digest(body.token)
    const raw=opaque(),expiry=Date.now()+86400000
    const record=await db().prepare('INSERT INTO guest_sessions(id,invitation,expires) SELECT ?,id,? FROM invitations WHERE id=? AND revoked=0 AND expires>?').bind(await digest(raw),expiry,key,Date.now()).run()
    if(!record.meta.changes)return inactive()
    const secure=new URL(req.url).protocol==='https:'?'; Secure':''
    return json({ok:true},200,{'Set-Cookie':'ba_invite='+raw+'; HttpOnly; SameSite=Lax; Path=/api/guest; Max-Age=86400'+secure})
  }
  const cookie=req.headers.get('cookie')?.match(/(?:^|;\s*)ba_invite=([a-f0-9]{64})(?:;|$)/)?.[1]
  if(!cookie)return inactive()
  const session=await digest(cookie)
  const row=await db().prepare('SELECT w.*,i.guest FROM guest_sessions s JOIN invitations i ON s.invitation=i.id JOIN weddings w ON i.wedding=w.id WHERE s.id=? AND i.revoked=0 AND min(s.expires,i.expires)>?').bind(session,Date.now()).first<Row&{guest:string}>()
  if(!row)return inactive()
  if(!body&&new URL(req.url).searchParams.get('since')===String(row.version))return json({unchanged:true,version:row.version})
  const w=fresh(frozen(row.data))
  if(body){
    const a=body.action
    if(!a||(a.type!=='delay'&&a.type!=='rsvp')||a.guestId!==row.guest||body.wedding)return err('This action is unavailable for this invitation.',403)
    if(row.version!==body.version)return conflict()
    const previousId=w.travelPlans?.[0]?.id
    apply(w,a)
    await checkNewTravelPlan(w,previousId)
    if(!await write(row,w,session))return conflict()
    ++row.version
  }
  const view=project(w,row.guest,(await digest(session)).slice(0,16))
  return view?json({view,version:row.version}):inactive()
}
export async function api(req:Request,scope:'guest'|'host'){
  try{
    let body:Body|undefined
    if(req.method==='POST'){
      if(req.headers.get('sec-fetch-site')==='cross-site'||!req.headers.get('content-type')?.startsWith('application/json')||req.headers.get('x-baraat')!=='1')return err('Invalid request.',403)
      const content=await req.text()
      if(content.length>30000)return err('Request too large.',413)
      body=JSON.parse(content)
      if(!body||typeof body!=='object')return err('Missing data.')
    }
    return await (scope==='host'?host(req,body):guest(req,body))
  }catch(e){
    if(e instanceof SyntaxError||e instanceof TypeError)return err('Check the supplied information and try again.')
    const msg=e instanceof Error?e.message:''
    if(!msg||msg.includes('D1_')||msg.includes('SQLITE'))return err('Storage is unavailable. Please retry.',503)
    return err(msg.slice(0,450))
  }
}
