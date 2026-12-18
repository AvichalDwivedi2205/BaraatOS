import { hosted } from './hosted'
import { env } from 'cloudflare:workers'
import type { Action, Wedding, PlannerResult } from '@/lib/types'
import { floorGraph } from '@/lib/geometry'
export async function runPlanner(w:Wedding,a:Extract<Action,{type:'plan'}>):Promise<PlannerResult|undefined>{
  const config=env as {PLANNER_URL?:string; PLANNER_TOKEN?:string}
  if(!config.PLANNER_URL)return hosted(w,a)
  if(!/^https:\/\//.test(config.PLANNER_URL)&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(config.PLANNER_URL))throw new Error('The planner connection must be secure.')
  const {eventId,hallId,indoor,limit,guided}=a
  const floors=Object.fromEntries(w.halls.map(h=>[h.id,floorGraph(h)]))
  let response
  try{
    response=await fetch(config.PLANNER_URL+'/plan',{
      method:'POST',headers:{'Content-Type':'application/json',...(config.PLANNER_TOKEN?{'Authorization':'Bearer '+config.PLANNER_TOKEN}:{})},
      body: JSON.stringify({wedding:{id:w.id,revision:w.revision,budget:w.budget,committed:w.committed,events:w.events.map(e=>({...e,venuePending:undefined})),halls:w.halls,guests:w.guests.map(g=>({...g,travel:undefined})),assignments:w.assignments},eventId,hallId,indoor,limit,guided:!!guided,floors}),signal:AbortSignal.timeout(30000)
    })
  }catch{throw new Error('The planner could not be reached. Your plan is unchanged. Retry when connected.')}
  if(!response.ok)throw new Error('The planner could not verify this request. Try the guided action or check the event details.')
  const result=await response.json() as PlannerResult
  if(!result||!(typeof result.hallId==='string'||result.hallId===null)||typeof result.mode!=='string'||!Array.isArray(result.assignments)||![result.evidence,result.warnings].every(x=>Array.isArray(x)&&x.every(s=>typeof s==='string')))throw new Error('Incomplete planner result. The published plan is unchanged.')
  return result
}
