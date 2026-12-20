import type { GuestView, Wedding } from './types'

// Both the private invitation and organizer preview display this allowlist.
export function project(w:Wedding,id:string,invitationKey:string):GuestView|undefined{
  const g=w.guests.find(x=>x.id===id)
  if(!g) return
  const {id:guestId,name,rsvp,eventIds,stepFree,ride,stay,travel}=g
  const guest={id:guestId,name,rsvp,eventIds,stepFree,ride,stay,travel}
  const {couple,city,date,endDate,venue,address,host,contact,paint,demo,now,revision}=w
  const events=w.events.filter(x=>eventIds.includes(x.id)).map(e=>e.venuePending?{...e,hallId:''}:e).sort((a,b)=>a.start.localeCompare(b.start))
  const assignments=w.assignments.filter(x=>x.guestId===id&&events.some(e=>e.id===x.eventId&&e.hallId===x.hallId)&&x.revision===revision)
  const changes=w.history.filter(a=>a.eventId&&events.some(e=>e.id===a.eventId&&!e.venuePending)&&a.fromHallId&&a.toHallId&&a.fromHallId!==a.toHallId)
    .sort((a,b)=>b.revision-a.revision).map(a=>({eventId:a.eventId!,at:a.at,before:w.halls.find(h=>h.id===a.fromHallId)?.name||'Previous hall',after:w.halls.find(h=>h.id===a.toHallId)?.name||'New hall'}))
  // Hall order defines the public map and landmark QR positions.
  const halls = w.halls.map(({id,name,entrance,floor,capacity,tables,indoor,accessible})=>
    ({id,name,entrance,floor,capacity,tables,indoor,accessible,available:true,cost:0}))
  return {invitationKey,couple,city,date,endDate,venue,address,host,contact,paint,demo,now,revision,guest,events,assignments,halls,changes}
}
