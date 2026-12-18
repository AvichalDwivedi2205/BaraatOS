'use client'
import {useState} from 'react'
import {ArrowRight,ArrowUp,History,Grid2X2,Users,Castle,Armchair,CalendarDays,CarFront,Check,ChevronDown,ChevronRight,Mail,Plus,RotateCcw,Snowflake,Clock3,X,LockKeyhole,Settings2,BookOpen} from 'lucide-react'
import type {Act,Action, Wedding,Proposal,TravelKind,TravelPlan} from '@/lib/types'
import {money,day,time,local} from '@/lib/format'
import {Status,usePlan} from './usePlan'
import {Pavilion} from './Pavilion'
import {Wordmark,Sheet,Seal} from './Desk'
import {WeddingForm} from './WeddingForm'
import Review from './Review'
import Manage from './Manage'
import Travel from './Travel'
const sections=[['Guests',Users],['Halls',Castle],['Seating',Armchair],['Schedule',CalendarDays],['Transport',CarFront]] as const
type Panel=typeof sections[number][0]|'Travel bookings'|'Manage'|'Weddings'|'History'|'Review plan'|'Wedding details'|'Create wedding'|'Wedding day'|'Invitation'|'Plan a change'|''
function Welcome({sample,create,busy}:{sample:()=>void;create:()=>void;busy:boolean}){
  return <main className="welcome">
    <div className="intro"><Wordmark/>
      <div className="intro-core">
        <div className="eyebrow"><span/>The wedding desk</div>
        <h1>Welcome,<br/><em>Avichal.</em></h1>
        <p>Start a wedding plan of your own, or step inside Mira and Arjun’s day in Jaipur.</p>
        <button className="btn" onClick={sample} disabled={busy}>Explore Mira &amp; Arjun’s wedding <ArrowRight size={19}/></button>
        <button className="btn secondary" onClick={create} disabled={busy}><Plus size={18}/> Create wedding</button>
      </div>
      <p className="fine"><LockKeyhole size={14}/> Private workspace</p>
    </div>
    <figure className="painting">
      <div className="scene"><img src="/palace.webp" alt="Illustration of a rose-coloured palace garden in Jaipur, with peacocks by the water."/></div>
      <figcaption><div className="fleur"><i/><Seal size={22}/><i/></div><h2>Mira <em>&amp;</em> Arjun</h2><span>Jaipur &nbsp; · &nbsp; 20 December 2026</span></figcaption>
    </figure>
  </main>
}
export function Invite({w,id,act,busy}:{w:Wedding;id:string;act:Act;busy:boolean}){
  const [link,setLink]=useState(''),[confirm,revoke]=useState(false),[copied,copy]=useState(false)
  const g=w.guests.find(x=>x.id===id)
  if(!g)return null
  return <div className="invite-controls">
    <div className="pair-title"><Mail size={18}/><strong>{g.name}’s invitation</strong></div>
    <p className="hint">Private link for this guest only. It expires in seven days. No message will be sent.</p>
    {!link?<button className="btn" type="button" disabled={busy} onClick={async()=>{const r=await act({type:'invite',guestId:id}).catch(()=>null);if(r?.invitation)setLink(location.origin+r.invitation)}}>Create private link <ArrowRight size={17}/></button>:<>
      <div className="inline"><a className="btn" href={link} target="_blank" rel="noopener noreferrer">Open invitation <ArrowRight size={17}/></a>
        <button className="btn secondary" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(link);copy(true)}catch{window.prompt('Copy this private link',link)}}}>{copied?'Copied':'Copy link'}</button></div></>}
    <button type="button" className="link-btn" disabled={busy} onClick={async()=>{if(!confirm)return revoke(true)
      try{await act({type:'revoke',guestId:id});setLink('');copy(false);revoke(false)}catch{}}}>{confirm?'Confirm revoking all links and sessions':'Revoke existing links'}</button>
  </div>
}
export default function Host(){
  const s=usePlan('host'),{wedding:w,act,busy,offline}=s
  const [panel,open]=useState<Panel>(''),[pid,review]=useState(''),[text,write]=useState(''),[answer,say]=useState('')
  const [picked,pick]=useState('')
  const [kind,setKind]=useState<TravelKind>()
  const travel=(id:string,service?:TravelKind)=>{s.notify('');pick(id);setKind(service);open('Travel bookings')}
  const close=()=>{if(panel==='Travel bookings')s.notify('');open('');pick('');setKind(undefined)}
  const choose=(id:string)=>{review(id);open('Review plan')}
  const run=async(a:Action,auto=true)=>{
    try{
      const r=await act(a)
      if(a.type==='command'){write('');say(r.message||'')}
      if(r.proposalId&&auto)choose(r.proposalId)
      if(a.type==='sample'){close();say('');write('')}
    }catch{}
  }
  if(!s.loaded||s.error)return <Status state={s}/>
  if(!w)return <><Welcome sample={()=>run({type:'sample'})} create={()=>open('Create wedding')} busy={busy}/>
    {panel&&<Sheet title="Create wedding" close={close}><WeddingForm done={close} busy={busy} act={act}/></Sheet>}<Status state={s}/></>
  const travelAct:Act=async a=>{try{return await act(a)}finally{s.notify('')}}
  const now=time(w.now),hour=Number(now.slice(0,2)),greeting=hour<12?'morning':hour<17?'afternoon':'evening'
  const rec=w.events.find(e=>e.id==='reception')
  const next=[...w.events].sort((a,b)=>a.start.localeCompare(b.start)).find(e=>e.end>w.now)
  const target=w.proposals.find(x=>x.id===pid)
  const plans=w.proposals.filter(p=>['pending','blocked','failed'].includes(p.status)).sort((a,b)=>a.deadline.localeCompare(b.deadline)||b.affected-a.affected)
  const trips=(w.travelPlans||[]).filter(p=>['pending','blocked','failed'].includes(p.status))
  const decisions=w.decisions.filter(d=>!trips.some(p=>d.id==='travel-'+p.kind+'-'+p.guestId||
    (p.kind==='cab'&&d.id==='delay-'+p.guestId)))
  const queue=[...trips,...plans].sort((a,b)=>deadline(w,a).localeCompare(deadline(w,b)))
  const missing=w.events.filter(e=>e.venuePending && !plans.some(p=>p.eventId===e.id))
  const count=queue.length+decisions.length+missing.length,first=w.events.find(e=>e.id===queue[0]?.eventId)
  const riya=w.demo?w.guests.find(g=>g.id==='riya'):undefined
  const demoAlert=rec&&!rec.venuePending&&w.demo&&w.halls.some(h=>h.id===rec.hallId&&!h.indoor)&&!plans.some(p=>p.eventId===rec.id)
  const invitationName=riya?.name.split(' ')[0]
  const showGuest=(id:string)=>{pick(id);open('Guests')}
  const manage=sections.find(([name])=>name===panel)
  return <div className="desk">
    <header className="mast">
      <div className="mast-left"><Wordmark/><button className="w-switch" onClick={()=>open('Weddings')}>{w.couple}<ChevronDown size={15}/></button></div>
      <div className="mast-right">
        <button className="date-btn" onClick={()=>open('Schedule')}><CalendarDays size={17}/>{day(w.date)}</button>
        <button className="history-btn" aria-label="History" onClick={()=>open('History')}><History size={19}/><span>History</span></button>
        <button aria-label="Manage" onClick={()=>open('Manage')} className="manage-btn"><Grid2X2 size={17}/><span>Manage</span></button>
        <button className="avatar" onClick={()=>open('Wedding details')} aria-label="Wedding details">{w.host.charAt(0).toUpperCase()}</button>
      </div>
    </header>
    {offline&&<div className="offline" role="alert">Offline · Last synced at {s.lastSync} IST. Approval is paused.</div>}
    <main className="desk-main">
      <div className="greeting">
        <Pavilion/>
        <h1>Good {greeting}, <em>{w.host.split(' ')[0]}</em></h1>
        <p>{count===0?'You’re all caught up':count===1?first?'One decision before the '+first.name.toLowerCase()+'.':'One update needs your attention.':count+' decisions need your attention.'}</p>
      </div>
      <form className="command" onSubmit={e=>{e.preventDefault();if(text.trim())run({type:'command',text})}}>
        <textarea rows={2} aria-label="Ask about the wedding or plan a change" placeholder="Ask about a guest, a ride or a change of plans…" value={text} maxLength={400} onChange={e=>write(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(text.trim()&&!busy)run({type:'command',text})}}}/>
        <div className="command-end">
          <button className="guide-btn" type="button" onClick={()=>open('Plan a change')}><Settings2 size={16}/> Plan a change</button>
          <button className="send" aria-label="Submit request" disabled={!text.trim()||busy||offline}><ArrowUp size={22}/></button>
        </div>
      </form>
      {answer&&<div role="status" className="answer"><p>{answer}</p><button className="icon-btn" aria-label="Dismiss answer" onClick={()=>say('')}><X size={18}/></button></div>}
      <div className="examples">
        {riya&&<button onClick={()=>run({type:'command',text:'Where is '+riya.name+' seated?'})}>Where is {invitationName} seated?</button>}
        <button onClick={()=>run({type:'command',text:'What changed?'})}>What changed?</button>
      </div>
      <div className="day-line">
        {w.demo?<button className="tag" onClick={()=>open('Wedding day')} aria-label="Wedding day"><Clock3 size={15}/>{w.city} · {now} IST <ChevronDown size={14}/></button>:
          <button className="tag" onClick={()=>open('Schedule')}><CalendarDays size={15}/>{w.city} · {day(w.date)}</button>}
        <span className="rule"/>
        {riya&&<button className="link-btn" onClick={()=>open('Invitation')}><Mail size={16}/> {invitationName}’s invitation</button>}
      </div>
      <section className="decisions" aria-live="polite">
        {busy&&<div className="busy">Checking the plan…</div>}
        {missing.map(e=><article className="decision" key={e.id}>
          <div className="eyebrow">Reservation cancelled · {time(e.start)} IST</div><h2>{e.name} needs a hall</h2>
          <p>Guests will see new directions once you approve a replacement.</p>
          <button className="btn" disabled={offline||busy} onClick={()=>run({type:'plan',eventId:e.id,limit:w.limit,indoor:w.halls.find(h=>h.id===e.hallId)?.indoor??true,guided:true,reason:'Replace cancelled hall'})}>Compare alternatives</button>
        </article>)}
        {queue.map(p=>'kind' in p?<TripCard key={p.id} w={w} p={p} travel={travel}/>:<PlanCard key={p.id} p={p} w={w} choose={choose}/>)}
        {decisions.map(d=><article className="decision" key={d.id}>
          <div className="eyebrow">{time(d.at)} · Guest update</div><h2>{d.title}</h2><p>{d.detail}</p>
          <div className="inline">{d.guestId&&(d.id.startsWith('delay-')||d.id.startsWith('travel-'))?<button className="btn" onClick={()=>travel(d.guestId!,d.id.startsWith('delay-')?'cab':d.id.split('-')[1] as TravelKind)}>Review travel</button>:d.guestId&&<button className="btn" onClick={()=>showGuest(d.guestId!)}>Review guest</button>}<button className="btn secondary" onClick={()=>run({type:'dismiss',decisionId:d.id})}>Mark reviewed</button></div>
        </article>)}
        {count===0&&next&&<button className="next" onClick={()=>open('Schedule')}>
          <div className="when"><span>{next.start>w.now?'Up next':'Now'}</span><time dateTime={next.start}>{time(next.start)}</time></div>
          <div className="next-detail"><h2>{next.name}</h2><span>{w.halls.find(h=>h.id===next.hallId)?.name} · {w.venue}</span></div>
          {w.demo&&<div className="event-art" aria-hidden="true"/>}<ChevronRight size={20}/></button>}
        {!w.guests.length&&<div className="inline"><button className="btn secondary" onClick={()=>open('Guests')}><Users size={16}/> Add your first guest</button></div>}
      </section>
    </main>
    {panel&&<Sheet title={panel} close={close} back={manage||panel==='Travel bookings'?()=>{pick('');open('Manage')}:undefined}>
      {panel==='Weddings'&&<div className="list">{s.list?.map(x=><button className="row" key={x.id} onClick={()=>{say('');write('');void s.refresh(x.id);close()}}>{x.label}{x.id===w.id?<Check/>:<ChevronRight/>}</button>)}
        <button className="row" onClick={()=>open('Create wedding')}><Plus/>Create wedding</button><button className="row" onClick={()=>run({type:'sample'})} disabled={busy}><BookOpen/>Open a fresh Jaipur wedding</button></div>}
      {panel==='Manage'&&<div className="list">{sections.map(([name,Icon])=><button className="row" key={name} onClick={()=>open(name)}><Icon/>{name}<ChevronRight/></button>)}<button className="row" onClick={()=>travel('')}><BookOpen/>Travel bookings<ChevronRight/></button><button className="row" onClick={()=>open('Wedding details')}><Settings2/>Wedding details<ChevronRight/></button></div>}
      {panel==='Invitation'&&riya&&<><img className="invite-photo" src="/wedding.webp" alt="Mira and Arjun"/><Invite w={w} id={riya.id} act={act} busy={busy}/></>}
      {panel==='Wedding day'&&<form className="fields" onSubmit={e=>{e.preventDefault();act({type:'clock',now:String(new FormData(e.currentTarget).get('now'))}).then(close).catch(()=>{})}}>
        <h3>{w.couple}</h3>
        <p className="hint">Weather and travel disruptions are simulated. No one will be charged or contacted.</p>
        {demoAlert&&<button type="button" className="btn secondary" disabled={busy||offline} onClick={async()=>{
          try{await act({type:'plan',eventId:rec.id,indoor:true,limit:w.limit,reason:'Cold wave · simulated alert',guided:true});close()}catch{}
        }}><Snowflake size={17}/> Simulate cold wave</button>}
        {riya?.ride?.pickup&&riya.ride.arrival&&<button type="button" className="btn secondary" disabled={busy||offline} onClick={async()=>{
          try{await act({type:'travelIncident',guestId:riya.id,kind:'cab',minutes:45,limit:50000});close()}catch{}
        }}><CarFront size={17}/> {invitationName} · Train 45 min late, cab cancelled</button>}
        <label>Local time · IST<input type="datetime-local" name="now" defaultValue={local(w.now)} required/></label><button className="btn">Set time</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={()=>run({type:'sample'})}><RotateCcw size={17}/> Start a fresh copy</button>
      </form>}
      {(panel==='Create wedding'||panel==='Wedding details')&&<WeddingForm w={panel==='Wedding details'?w:undefined} act={act} busy={busy} done={close}/>}
      {panel==='Review plan'&&target&&<Review key={pid} w={w} p={target} act={act} busy={busy} offline={offline} onClose={close} onProposal={choose} onSeating={()=>open('Seating')}/>}
      {panel==='History'&&<div className="journal"><p className="hint">Plan revision {w.revision} · {money(w.budget-w.committed)} remaining</p>
        {!w.history.length&&<p>Decisions and changes will appear here.</p>}
        {w.history.map(a=><article key={a.id}><div className="eyebrow">{day(a.at)} · {time(a.at)} IST · Rev {a.revision}</div><h3>{a.title}</h3><p>{a.detail.replace('Demo planner','Rules-based planner').replace('Sandbox reservation','Simulated reservation')}</p>
          {a.reference&&<strong>Simulated reservation · {a.reference.replace(/^SANDBOX-/,'')}</strong>}
          {a.evidence?.length?<details><summary>Planning evidence</summary><ul>{a.evidence.map((ev,i)=><li key={i}>{ev}</li>)}</ul></details>:null}</article>)}</div>}
      {panel==='Plan a change'&&<form className="fields" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);run({type:'plan',eventId:String(f.get('event')),indoor:f.has('indoor'),limit:Math.round(Number(f.get('limit'))*100),guided:true})}}>
        <p className="hint">Compare available spaces, guest access, seating and costs. You’ll review the plan before anything changes.</p>
        <label>Event<select name="event" defaultValue={rec?.id}>{w.events.map(e=><option key={e.id} value={e.id}>{e.name} · {time(e.start)}</option>)}</select></label>
        <label>Maximum additional cost (₹)<input type="number" name="limit" min="0" required defaultValue={w.limit/100}/></label>
        <label className="tick"><input type="checkbox" name="indoor" defaultChecked/>Indoors only</label>
        <button className="btn" disabled={busy||offline}>Compare options <ArrowRight size={18}/></button></form>}
      {panel==='Travel bookings'&&<Travel w={w} initial={picked} initialKind={kind} act={travelAct} busy={busy} offline={offline} close={close}/>}
      {manage&&<Manage travel={travel} key={panel} section={manage[0]} w={w} act={act} busy={busy} initial={picked} review={choose}/>}
      {s.message&&panel!=='Travel bookings'&&<div className="sheet-note" role="status">{s.message}</div>}
    </Sheet>}
    {!panel&&<Status state={s}/>}
  </div>
}
function PlanCard({w,p,choose}:{w:Wedding;p:Proposal;choose:(id:string)=>void}){
  const e=w.events.find(x=>x.id===p.eventId),hall=w.halls.find(x=>x.id===p.hallId)
  return <article className="decision">
    <div className="decision-top"><span><Snowflake size={17}/>{p.reason}</span><span>By {time(p.deadline)} IST</span></div>
    <h2>{hall?(e?.hallId===hall.id?'Review seating for '+e?.name:'Move the '+e?.name.toLowerCase()+' to '+hall.name+'?'):'This plan needs a change'}</h2>
    <p>{hall?w.halls.find(h=>h.id===e?.hallId)?.name+' · '+p.affected+' guests · '+(p.cost?((p.cost>0?'+':'')+money(p.cost)):'No extra cost'):p.warnings[0]}</p>
    <div className="decision-end"><span className="fine">{e?.name} · {e&&time(e.start)} IST</span><button className="btn" onClick={()=>choose(p.id)}>Review plan <ArrowRight size={18}/></button></div>
  </article>
}

function deadline(w:Wedding,p:TravelPlan|Proposal) {
  if('deadline' in p)return p.deadline
  const option=p.options.find(o=>!o.reasons.length)
  return option?.departure||option?.ride?.pickup||option?.stay?.checkIn||w.events.find(e=>e.id===p.eventId)?.start||p.at
}

function TripCard({w,p,travel}:{w:Wedding;p:TravelPlan;travel:(id:string,kind:TravelKind)=>void}){
  const name=w.guests.find(g=>g.id===p.guestId)?.name
  const best=p.options.find(o=>!o.reasons.length)
  const event=w.events.find(e=>e.id===p.eventId)
  return <article className="decision">
    <div className="decision-top"><span><CarFront size={17}/>Travel · {name}</span><span>Before {time(deadline(w,p))} IST</span></div>
    <h2>{p.status==='failed'?'The '+p.kind+' booking fell through':best?'Reserve '+best.provider+' for '+name?.split(' ')[0]+'?':'Review '+name+'’s '+p.kind}</h2>
    <p>{p.reason}</p>
    {best&&<p>{best.title} · +{money(best.cost)}{best.arrivalAtVenue&&' · Arrive by '+time(best.arrivalAtVenue)}</p>}
    <div className="decision-end"><span className="fine">{event?.name} · {event&&time(event.start)} IST</span>
    <button className="btn" onClick={()=>travel(p.guestId,p.kind)}>Review travel <ArrowRight size={18}/></button></div>
  </article>
}
