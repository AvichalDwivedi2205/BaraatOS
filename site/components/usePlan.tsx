'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Act, ActionResult, GuestView, Wedding } from '@/lib/types'
type Data={wedding?:Wedding|null;view?:GuestView;list?:{id:string;label:string}[];version:number;result?:ActionResult;unchanged?:boolean}
class RequestError extends Error{constructor(message:string,public code:number){super(message)}}
export function usePlan(role:'host'|'guest'){
  const url='/api/'+role
  const [data,setData]=useState<Data>({version:0})
  const [offline,setOffline]=useState(false),[busy,setBusy]=useState(false),[lastSync,sync]=useState('')
  const [error,fail]=useState(''),[message,notify]=useState(''),[loaded,ready]=useState(false)
  const latest=useRef<Data>({version:0}),request=useRef(0),working=useRef(false),started=useRef(false)
  const invitation=useRef('')
  const exchangeKey=useRef<string|null>(null)
  const lastRead=useRef(0)
  const read=useCallback(async(path:string,post?:unknown)=>{
    const res=await fetch(url+path,{cache:'no-store',...(post?{method:'POST',headers:{'Content-Type':'application/json','X-Baraat':'1'},body:JSON.stringify(post)}:{})})
    if(!res.ok){
      const payload=await res.json().catch(()=>({})) as {error?:string}
      throw new RequestError(payload.error||'Unable to sync. Please try again.',res.status)
    }
    if(res.headers.has('X-Invitation-Key'))exchangeKey.current=res.headers.get('X-Invitation-Key')
    return await res.json() as Data
  },[url])
  const accept=useCallback((d:Data)=>{
    if(!d.unchanged){
      const next={...d,list:d.list||latest.current.list}
      latest.current=next;lastRead.current=Date.now();setData(next)
    }
    fail('');ready(true);setOffline(false)
    sync(new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}))
  },[])
  const refresh=useCallback(async(id?:string,force=false)=>{
    if(working.current)return
    const ticket=++request.current
    const prev=latest.current
    const query=new URLSearchParams()
    if(role==='host'&&(id||prev.wedding))query.set('id',id||prev.wedding!.id)
    // Live itineraries advance even when the booking version stays unchanged.
    const clockDue=prev.view&&!prev.view.demo&&Date.now()-lastRead.current>=60000
    if(!id&&!force&&!clockDue&&prev.version)query.set('since',String(prev.version))
    try{
      if(invitation.current){
        await read('',{token:invitation.current})
        invitation.current=''
      }
      const key=prev.view?.invitationKey||exchangeKey.current
      if(role==='guest'&&key)query.set('invitationKey',key)
      const d=await read('?'+query)
      if(ticket===request.current)accept(d)
    }catch(e){
      if(ticket!==request.current)return
      if(e instanceof RequestError&&e.code===401){
        invitation.current='';setOffline(false);fail(e.message);setData({version:0});latest.current={version:0};return
      }
      setOffline(true)
      if(!prev.version)fail(e instanceof RequestError?e.message:'Could not connect. Check your connection and try again.')
    }
  },[accept,read,role])
  useEffect(()=>{
    if(started.current)return
    started.current=true
    invitation.current=role==='guest'&&location.hash!=='#main'?location.hash.slice(1):''
    if(invitation.current)history.replaceState(null,'',location.pathname)
    void refresh()
  },[refresh,role])
  useEffect(()=>{
    if(!loaded||error)return
    const poll=()=>{if(document.visibilityState==='visible'&&latest.current.version)void refresh()}
    const online=()=>{void refresh(undefined,true)}
    const lost=()=>setOffline(true)
    const handle=setInterval(poll,3000)
    document.addEventListener('visibilitychange',poll);window.addEventListener('online',online);window.addEventListener('offline',lost)
    return ()=>{clearInterval(handle);document.removeEventListener('visibilitychange',poll);window.removeEventListener('online',online);window.removeEventListener('offline',lost)}
  },[refresh,loaded,error])
  useEffect(()=>{if(message){const t=setTimeout(()=>notify(''),5400);return ()=>clearTimeout(t)}},[message])
  const act:Act=useCallback(async(action)=>{
    if(working.current)throw new Error('A change is in progress.')
    working.current=true;setBusy(true);++request.current
    const prev=latest.current
    try{
      const d=await read('',{action,wedding:prev.wedding?.id,version:prev.version,invitationKey:prev.view?.invitationKey})
      accept(d)
      if(d.result?.message&&action.type!=='command')notify(d.result.message)
      return d.result||{}
    }catch(e){
      const msg=e instanceof RequestError?e.message:'Connection lost. Check the latest plan before retrying.'
      if(!(e instanceof RequestError))setOffline(true)
      if(e instanceof RequestError&&e.code===409){working.current=false;await refresh(undefined,true)}
      if(e instanceof RequestError&&e.code===401){setOffline(false);fail(msg);setData({version:0});latest.current={version:0}}
      notify(msg);throw new Error(msg)
    }finally{working.current=false;setBusy(false)}
  },[accept,read,refresh])
  return {...data,busy,offline,lastSync,act,refresh,loaded,error,message,notify}
}
export function Status({state:s}:{state:ReturnType<typeof usePlan>}){
  return <>{(!s.loaded||s.error)&&<main className="loading" role="status">
    <img src="/favicon.svg" alt="" width="48" height="48"/><h1>{s.error?'Unable to open this page':'BaraatOS'}</h1>
    {s.error&&<p>{s.error}</p>}{s.offline&&<button className="btn" onClick={()=>location.reload()}>Retry</button>}
  </main>}
  {s.message&&<div className="toast" role="status" onClick={()=>s.notify('')}>{s.message}</div>}</>
}
