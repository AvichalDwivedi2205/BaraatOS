import { env } from 'cloudflare:workers'
import type { Wedding, Action, ActionResult } from '@/lib/types'
import { project, updateConsent } from '../lib/guest-view'
import { createWedding, sampleWedding } from './engine'
import { organizer, isTrial } from './demo'
import { travelReplay } from './travel'
import { runPlanner } from './service'
import { answerGuest } from './concierge'
import { assistantResponse } from './assistant-stream'
import { ingest } from './disruptions'
import { perform } from './workflow'
import { rehearsal } from './rehearsal'
import { accessArgs, authorized, insert, list, member, portfolio, resetExamples, unpack, type Row } from './portfolio'

export { project }
const db = () => env.DB!
type Body = {action:Action;wedding?:string;version?:number;token?:string;invitationKey?:string}
const err = (message:string,status=422) => json({error:message},status)
const json = (data:unknown,status=200,headers?:Record<string,string>)=> Response.json(data,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',...headers}})
const conflict = ()=> err('The plan changed while you were reviewing it. Check the latest version and try again.',409)
const opaque=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
async function digest(value:string){
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
}

export async function authorizedWeddings(userId:string):Promise<Wedding[]>{
  const {results}=await db().prepare('SELECT * FROM weddings WHERE '+authorized+' ORDER BY rowid')
    .bind(...accessArgs(userId)).all<Row>()
  return results.map(unpack)
}

const activeSession=`EXISTS (SELECT 1 FROM guest_sessions s JOIN invitations i ON i.id=s.invitation
  WHERE s.id=? AND i.wedding=weddings.id AND i.revoked=0 AND min(s.expires,i.expires)>?)`
async function write(row:Row,w:Wedding,auth:{userId:string}|{session:string}){
  // A single compare-and-swap includes the reservation, assignments, audit,
  // balance and idempotency receipt. Recheck access after planner calls.
  const sql='UPDATE weddings SET data=?, label=?, updated=?, version=version+1 WHERE id=? AND version=? AND '
  const isGuest='session' in auth
  const args=isGuest?[auth.session,Date.now()]:accessArgs(auth.userId)
  const r=await db().prepare(sql+(isGuest?activeSession:authorized))
    .bind(JSON.stringify(w),w.couple,Date.now(),w.id,row.version,...args).run()
  return r.meta.changes===1
}

async function host(req:Request,body?:Body){
  const user=await organizer(req)
  if(!user)return err('Sign in to open your weddings.',401)
  const userId=user.userId, params=new URL(req.url).searchParams
  if(!body&&params.get('portfolio')==='1'){
    const since=params.has('as')&&params.get('as')!==userId?null:params.get('since')
    return json(await portfolio(db(),{id:userId,name:user.displayName},since))
  }
  const action=body?.action
  if(isTrial(userId) && action && ['create','sample','member'].includes(action.type))
    return err('Sign in to create weddings or manage organizers.',403)
  if(action?.type==='rehearse'){
    const samples=await rehearsal(action.scene,runPlanner)
    await resetExamples(db(),userId,samples)
    return json({wedding:samples[0],version:1,list:await list(db(),userId)})
  }
  if(action?.type==='sample'||action?.type==='create'){
    const w=action.type==='sample'?sampleWedding():createWedding(action.data)
    await insert(db(),w,userId).run()
    return json({wedding:w,version:1,list:await list(db(),userId)})
  }
  const id=body?.wedding||params.get('id')
  if(body&&!id)return err('Choose a wedding.')
  if(id&&typeof id!=='string')return err('Invalid wedding.')
  const row=await db().prepare('SELECT * FROM weddings WHERE '+authorized+(id?' AND id=?':' ORDER BY updated DESC LIMIT 1'))
    .bind(...accessArgs(userId),...(id?[id]:[])).first<Row>()
  if(!row)return id?err('Wedding unavailable.',404):json({wedding:null,list:[],version:0})
  if(!body&&params.get('since')===String(row.version))return json({unchanged:true,version:row.version})
  const w=unpack(row)
  if(!body)return json({wedding:w,version:row.version,list:await list(db(),userId)})
  if(!action||!['invite','revoke','member','command','plan','approve','reject','dismiss','guest','hall','event','seat','previewSeats','approveSeats','clock','settings',
    'disruption','hallIncident','travelPlan','travelIncident','travelApprove','travelReject','handleTrip','rsvp','delay'].includes(action.type))
    return err('Unknown organizer action.')
  const respond=(result:ActionResult,version=row.version)=>json({wedding:w,version,result})
  if(action.type==='approve'&&Object.hasOwn(w.receipts,action.key)&&w.receipts[action.key]===action.proposalId)
    return respond({message:'Already approved. No additional charge.'})
  if(action.type==='travelApprove'){
    const receipt=travelReplay(w,action)
    if(receipt)return respond(receipt)
  }
  if(row.version!==body.version)return conflict()
  if(action.type==='member'){
    if(row.owner!==userId)return err('Only the owner can manage organizers.',403)
    const version=await member(db(),row,action.userId,action.remove)
    if(!version)return conflict()
    return respond({message:action.remove?'Organizer removed.':'Organizer assigned.'},version)
  }
  if(action.type==='invite'||action.type==='revoke'){
    const guest=action.guestId
    if(!w.guests.some(g=>g.id===guest))return err('Choose a guest.')
    const match='SELECT id FROM weddings WHERE id=? AND version=? AND '+authorized
    const args=[row.id,row.version,...accessArgs(userId)]
    if(action.type==='revoke'){
      const [check]=await db().batch([
        db().prepare(match).bind(...args),
        db().prepare('UPDATE invitations SET revoked=1 WHERE guest=? AND wedding IN ('+match+')').bind(guest,...args),
      ])
      return check.results.length?respond({message:'Links and active guest sessions revoked.'}):conflict()
    }
    const token=opaque()
    const r=await db().prepare('INSERT INTO invitations (id,wedding,guest,expires) SELECT ?,id,?,? FROM ('+match+')')
      .bind(await digest(token),guest,user.expires ?? Date.now()+7*86400000,...args).run()
    return r.meta.changes?respond({invitation:'/guest#'+token}):conflict()
  }
  const {result,changed}=action.type==='disruption'
    ?await ingest(w,action.detail,runPlanner)
    :await perform(w,action,runPlanner)
  if(!changed)return respond(result)
  return await write(row,w,{userId})?respond(result,row.version+1):conflict()
}

const inactive=()=>err('This invitation is unavailable or has expired. Ask your host for a new link.',401)
export async function invitationSession(req:Request,key?:string){
  const cookie=req.headers.get('cookie')?.match(/(?:^|;\s*)ba_invite=([a-f0-9]{64})(?:;|$)/)?.[1]
  if(!cookie)return null
  const session=await digest(cookie)
  const params=new URL(req.url).searchParams
  const invitationKey=(await digest(session)).slice(0,16)
  const requested=key??params.get('invitationKey')
  if(requested!==null&&requested!==invitationKey)return null
  const row=await db().prepare(`SELECT w.*,i.guest FROM guest_sessions s JOIN invitations i ON s.invitation=i.id
    JOIN weddings w ON i.wedding=w.id WHERE s.id=? AND i.revoked=0 AND min(s.expires,i.expires)>?`)
    .bind(session,Date.now()).first<Row&{guest:string}>()
  if(!row)return null
  return {row,session,invitationKey,params}
}
async function guest(req:Request,body?:Body){
  if(body?.token){
    if(!/^[0-9a-f]{64}$/.test(body.token))return inactive()
    const key=await digest(body.token)
    const raw=opaque(),expiry=Date.now()+86400000
    const session=await digest(raw)
    const record=await db().prepare('INSERT INTO guest_sessions(id,invitation,expires) SELECT ?,id,? FROM invitations WHERE id=? AND revoked=0 AND expires>?').bind(session,expiry,key,Date.now()).run()
    if(!record.meta.changes)return inactive()
    const secure=new URL(req.url).protocol==='https:'?'; Secure':''
    return json({ok:true},200,{'X-Invitation-Key':(await digest(session)).slice(0,16),'Set-Cookie':'ba_invite='+raw+'; HttpOnly; SameSite=Lax; Path=/api/guest; Max-Age=86400'+secure})
  }
  const currentInvite=await invitationSession(req,body?.invitationKey)
  if(!currentInvite)return inactive()
  const {row,session,invitationKey,params}=currentInvite
  if(!body&&params.get('since')===String(row.version))return json({unchanged:true,version:row.version})
  const w=unpack(row)
  if(body){
    const a=body.action
    if(!a||body.wedding||(a.type!=='ask'&&a.type!=='shareName'&&((a.type!=='delay'&&a.type!=='rsvp')||a.guestId!==row.guest)))
      return err('This action is unavailable for this invitation.',403)
    if(row.version!==body.version)return conflict()
    if(a.type==='ask'){
      const view=project(w,row.guest,invitationKey)
      if(!view)return inactive()
      return assistantResponse(req,env,async ctx=>({
        ...await answerGuest(view,a.text,a.previous,env,ctx),version:row.version,
      }),async()=>{
        // Recheck before each disclosed fragment, and again before the final result.
        const current=await db().prepare('SELECT version FROM weddings WHERE id=? AND '+activeSession)
          .bind(row.id,session,Date.now()).first<{version:number}>()
        if(!current)return inactive()
        if(current.version!==row.version)return conflict()
      })
    }
    // Consent is an invitation capability. Ignore any client-selected subject.
    const changed=a.type==='shareName' ? updateConsent(w,row.guest,a.eventId,a.share) : (await perform(w,a,runPlanner)).changed
    if(changed){
      if(!await write(row,w,{session}))return conflict()
      ++row.version
    }
  }
  const view=project(w,row.guest,invitationKey)
  return view?json({view,version:row.version}):inactive()
}

export async function api(req:Request,scope:'guest'|'host'){
  try{
    let body:Body|undefined
    if(req.method==='POST'){
      if(req.headers.get('sec-fetch-site')==='cross-site'||!req.headers.get('content-type')?.startsWith('application/json')||req.headers.get('x-baraat')!=='1')return err('Invalid request.',403)
      const content=await req.text()
      if(content.length>(scope==='host'?100000:30000))return err('Request too large.',413)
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
