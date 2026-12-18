'use client'
import { ChevronLeft, X } from 'lucide-react'
import { useEffect,useRef } from 'react'
export function Seal({size=42}:{size?:number}){
  return <svg width={size} height={size} viewBox="0 0 60 60" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
    {Array.from({length:12},(_,i)=><path key={i} transform={'rotate('+i*30+' 30 30)'} d="M30 24 Q21 16 30 3 Q39 16 30 24Z"/>)}
    <circle cx="30" cy="30" r="9" fill="var(--paper)"/><circle cx="30" cy="30" r="5" fill="currentColor"/>
  </svg>
}
export function Wordmark(){return <div className="wordmark"><Seal size={32}/>BaraatOS</div>}
export function Sheet({title,back,children,close}:{title:string;back?:()=>void;children:React.ReactNode;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog=ref.current!;dialog.showModal()
    const previous=document.body.style.overflow;document.body.style.overflow='hidden'
    return ()=>{dialog.close();document.body.style.overflow=previous}
  },[])
  useEffect(()=>{const sheet=ref.current
    sheet?.querySelector('.sheet-body')?.scrollTo(0,0)
    sheet?.querySelector<HTMLElement>('.sheet-top h2')?.focus({preventScroll:true})},[title])
  return <dialog ref={ref} className="sheet" aria-label={title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current&&e.clientX<ref.current.getBoundingClientRect().left)close()}}>
    <header className="sheet-top">{back&&<button onClick={back} aria-label="Back to Manage" className="icon-btn"><ChevronLeft size={23}/></button>}<h2 tabIndex={-1}>{title}</h2><button className="icon-btn" aria-label="Close" onClick={close}><X size={22}/></button></header>
    <div className="sheet-body">{children}</div>
  </dialog>
}
