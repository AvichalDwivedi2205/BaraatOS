import type { Portfolio, Wedding } from '../lib/types'
import { fillSampleFloors } from './fixtures'
import { flag, requireThat, textField } from './rules'

export type Row = {id:string;version:number;data:string;owner:string}
type Identity = Portfolio['user']

// Authorize against a single snapshot for both legacy and Studio queries.
// Assignment changes also advance the version checked by in-flight mutations.
export const authorized = '(owner=? OR id IN (SELECT wedding FROM wedding_members WHERE user_id=?))'
export const accessArgs = (userId:string)=>[userId,userId]

export function unpack(row:Row):Wedding{
  const w:Wedding=JSON.parse(row.data)
  if(!w.demo)return {...w,now:new Date().toISOString()}
  // Retire old example identifiers in existing private workspaces.
  const g=w.guests.find(g=>g.id==='riya')
  if(g?.ride?.plate==='DEMO-07')g.ride.plate='RJ 14 KB 0707'
  if(g?.ride?.train==='Jaipur Express · DEMO-29')g.ride.train='Jaipur Express'
  if(!w.code&&w.revision===1&&!w.halls.some(h=>h.floor)){
    fillSampleFloors(w.halls)
    if(g?.stay?.hotel==='Haveli Kesar'&&g.stay.room==='204')g.stay.floor??='2'
  }
  return w
}

export function insert(db:D1Database,w:Wedding,userId:string){
  return db.prepare('INSERT INTO weddings (id,owner,label,version,data,updated) VALUES(?,?,?,1,?,?)')
    .bind(w.id,userId,w.couple,JSON.stringify(w),Date.now())
}

export async function list(db:D1Database,userId:string){
  return (await db.prepare('SELECT id,label FROM weddings WHERE '+authorized+' ORDER BY updated DESC')
    .bind(...accessArgs(userId)).all()).results
}

export async function portfolio(db:D1Database,user:Identity,since?:string|null):Promise<Portfolio|{unchanged:true}>{
  const args=accessArgs(user.id)
  // Poll ids as well as versions so a lost assignment invalidates the portfolio.
  if(since){
    const known=JSON.parse(since)
    const {results}=await db.prepare('SELECT id,version FROM weddings WHERE '+authorized).bind(...args).all<Pick<Row,'id'|'version'>>()
    if(known&&typeof known==='object'&&Object.keys(known).length===results.length&&
      results.every(r=>known[r.id]===r.version))return {unchanged:true}
  }
  const {results}=await db.prepare(`SELECT weddings.*,
    (SELECT json_group_array(user_id) FROM wedding_members WHERE wedding=weddings.id) AS members
    FROM weddings WHERE ${authorized} ORDER BY rowid`).bind(...args).all<Row&{members:string}>()
  const out:Portfolio={list:[],versions:{},user,owners:[],members:{}}
  for(const row of results){
    out.list.push(unpack(row))
    out.versions[row.id]=row.version
    if(row.owner===user.id){
      out.owners.push(row.id)
      out.members[row.id]=JSON.parse(row.members)
    }
  }
  return out
}

export async function member(db:D1Database,row:Row,userId:string,remove:boolean){
  const id=textField(userId,'an organizer ID',256)
  flag(remove,'whether to remove this organizer')
  requireThat(id!==row.owner&&!id.startsWith('demo:')&&!/\s/.test(id),'Choose a different organizer ID.')
  const match='SELECT id FROM weddings WHERE id=? AND owner=? AND version=?'
  const args=[row.id,row.owner,row.version]
  const current=await db.prepare(`SELECT EXISTS (SELECT 1 FROM wedding_members WHERE wedding=? AND user_id=?) AS assigned
    WHERE EXISTS (${match})`).bind(row.id,id,...args).first<{assigned:number}>()
  if(!current)return
  if(Boolean(current.assigned)!==remove)return row.version
  // The membership, chat revocation and version update share the same guarded
  // D1 transaction. A stale request therefore cannot remove a newer grant.
  const ops=remove?[
    db.prepare(`DELETE FROM studio_threads WHERE user_id=? AND scope IN (?, 'all') AND EXISTS (${match})
      AND EXISTS (SELECT 1 FROM wedding_members WHERE wedding=? AND user_id=?)`).bind(id,row.id,...args,row.id,id),
    db.prepare(`DELETE FROM wedding_members WHERE user_id=? AND wedding IN (${match})`).bind(id,...args),
  ]:[db.prepare(`INSERT OR IGNORE INTO wedding_members (user_id,wedding)
      SELECT ?,id FROM weddings WHERE id=? AND owner=? AND version=?`).bind(id,...args)]
  ops.push(db.prepare('UPDATE weddings SET updated=?,version=version+1 WHERE id=? AND owner=? AND version=?').bind(Date.now(),...args))
  const results=await db.batch(ops)
  if(results.at(-1)?.meta.changes===1)return row.version+1
}

export async function resetExamples(db:D1Database,userId:string,samples:Wedding[]){
  const demos=`SELECT id FROM weddings WHERE owner=? AND json_extract(data,'$.demo')=1
    AND json_extract(data,'$.code') IN ('mira','isha','zoya','tara')`
  // New IDs prevent old invitation sessions or delayed edits from binding to
  // a replacement sample. Never remove a colleague's examples or a real plan.
  await db.batch([
    db.prepare(`DELETE FROM studio_threads WHERE scope IN (${demos})
      OR (scope='all' AND (user_id IN (SELECT user_id FROM wedding_members WHERE wedding IN (${demos}))
        OR (user_id=? AND EXISTS (${demos}))))`).bind(userId,userId,userId,userId),
    db.prepare(`DELETE FROM guest_sessions WHERE invitation IN (SELECT id FROM invitations WHERE wedding IN (${demos}))`).bind(userId),
    db.prepare(`DELETE FROM invitations WHERE wedding IN (${demos})`).bind(userId),
    db.prepare(`DELETE FROM weddings WHERE id IN (${demos})`).bind(userId),
    ...samples.map(w=>insert(db,w,userId)),
  ])
}
