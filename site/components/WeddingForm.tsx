'use client'
import { useState } from 'react'
import type {Act,Wedding} from '@/lib/types'
import {paise} from '@/lib/format'
export function WeddingForm({w,act,done,busy}:{w?:Wedding;act:Act;done:()=>void;busy:boolean}){
  const [err,error]=useState('')
  const [date,setDate]=useState(w?.date||'')
  return <form className="fields" onSubmit={async e=>{
    e.preventDefault();const f=new FormData(e.currentTarget)
    const patch={couple:String(f.get('couple')),city:String(f.get('city')),date,endDate:String(f.get('endDate')||date),venue:String(f.get('venue')||f.get('city')),address:String(f.get('address')||f.get('city')),host:String(f.get('host')||'Avichal'),contact:String(f.get('contact')||''),budget:paise(f.get('budget')),limit:paise(f.get('limit')),committed:paise(f.get('committed'))}
    try{
      await act(w?{type:'settings',patch}:{type:'create',data:{...patch,eventName:f.get('eventName'),start:date+'T'+f.get('time'),hallId:f.get('hallId'),seated:f.has('seated')}})
      done()
    }catch(e){error((e as Error).message)}
  }}>
    <p className="hint">{w?'Amounts are in rupees. Additional venue costs are applied at approval.':'Start with an empty guest list and an editable sample floor plan. All times use India Standard Time.'}</p>
    <label>Couple<input name="couple" required defaultValue={w?.couple} placeholder="Names of the couple"/></label>
    <div className="pair"><label>Host<input name="host" defaultValue={w?.host||'Avichal'}/></label><label>Host contact<input name="contact" defaultValue={w?.contact} type="tel"/></label></div>
    <div className="pair"><label>City<input required name="city" defaultValue={w?.city}/></label><label>Property<input name="venue" defaultValue={w?.venue}/></label></div>
    <label>Address for directions<input name="address" defaultValue={w?.address}/></label>
    <div className="pair"><label>First day<input required type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>Last day<input type="date" min={date} name="endDate" defaultValue={w?.endDate}/></label></div>
    <div className="pair"><label>Budget (₹)<input name="budget" type="number" required min={1} step=".01" defaultValue={w?w.budget/100:''}/></label><label>Committed (₹)<input name="committed" min={0} type="number" step=".01" required defaultValue={w?w.committed/100:0}/></label></div>
    <label>Maximum per change (₹)<input name="limit" min={0} step=".01" required type="number" defaultValue={w?w.limit/100:0}/></label>
    {!w&&<><h3>First event</h3><div className="pair"><label>Event name<input required name="eventName" placeholder="Reception"/></label>
    <label>Start time<input required name="time" type="time" defaultValue="19:00"/></label></div>
    <label>Floor layout<select name="hallId"><option value="lawn">Garden Lawn · 144 places</option><option value="amber">Amber Hall · 128 places</option><option value="pearl">Pearl Hall · 96 places</option><option value="palace">Palace Hall · 160 places</option><option value="lotus">Lotus Hall · 128 places</option></select></label>
    <label className="tick"><input name="seated" type="checkbox" defaultChecked/>Assign individual seats</label></>}
    {err&&<p className="error" role="alert">{err}</p>}
    <button className="btn save" disabled={busy}>{w?'Save details':'Create wedding'}</button>
  </form>
}
