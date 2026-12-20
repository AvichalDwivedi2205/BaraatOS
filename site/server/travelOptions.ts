import type { Guest, Ride, TravelOption, TravelPlan, Wedding, WeddingEvent } from '../lib/types'
import { time } from '../lib/format'
import { money, shift } from './rules'

export const expectedArrival = (r?:Ride) => r?.arrival ? shift(r.arrival, r.delay || 0) : undefined

export function nextInvitation(w:Wedding,g:Guest,now:string) {
  return w.events.filter(e => g.eventIds.includes(e.id) && e.start > now)
    .sort((a,b) => a.start.localeCompare(b.start))[0]
}
const roundUp = (instant:string) => new Date(Math.ceil(Date.parse(instant)/300000)*300000).toISOString()
const later = (a:string,b:string) => a>b?a:b
const plateId = (s?:string) => s?.replace(/[\s-]/g,'').toUpperCase()

// Only deterministic, local inventory is offered. Quoted times are anchored to the
// review request, so a retry cannot move an approved slot or change its price.
// Pending alert facts can change quotes, never the published invitation.
export function arrivalForQuote(w:Wedding,g:Guest):Guest {
  const alert=w.demo && w.code==='mira' && g.id==='riya' ? w.arrivalAlert : undefined
  if(!alert || !g.ride)return g
  return {...g,ride:{...g.ride,delay:alert.minutes??g.ride.delay}}
}
function cabs(w:Wedding,g:Guest,p:TravelPlan):TravelOption[] {
  g=arrivalForQuote(w,g)
  const eta = expectedArrival(g.ride)
  const ready = roundUp(later(shift(p.at,5),shift(eta||p.at,10)))
  const trip = g.ride
  return ([
    ['Kesar Cars','Vikram Joshi','RJ 14 KA 1421',0,350,true],
    ['Pink City Rides','Meera Soni','RJ 14 PC 2318',5,300,true],
    ['Hawa Cabs','Kabir Rao','RJ 14 HC 1670',20,220,false],
  ] as const).map(([provider,driver,plate,wait,price,stepFree],i)=>{
    const pickup = shift(ready,wait), arrivalAtVenue=shift(pickup,30)
    const reasons:string[]=[]
    if(!eta || !trip?.station || !trip?.point) reasons.push('Add an arrival time, station and pickup point in Transport.')
    if(trip?.pickup && plateId(trip.plate)===plateId(plate)) reasons.push('This car is already assigned.')
    if(w.guests.some(x=>x.id!==g.id && x.rsvp!=='declining' && x.ride?.pickup &&
      plateId(x.ride.plate)===plateId(plate) && Math.abs(Date.parse(x.ride.pickup)-Date.parse(pickup))<1800000))
      reasons.push('This car is booked for another pickup.')
    const ride:Ride={...trip,pickup,driver,plate,contact:undefined}
    const hotel = !!g.stay?.departure
    return {id:'cab-'+i,provider,ride,stepFree,cost:price*100,arrivalAtVenue,reasons,
      title:time(pickup)+' · '+(trip?.point||'Pickup point needed'),
      detail:driver+' · '+plate+' · Direct to '+w.venue+' by '+time(arrivalAtVenue)+
        (hotel?'. Keep the room and skip the hotel stop.':'')}
  })
}
function trains(w:Wedding,g:Guest,p:TravelPlan,event:WeddingEvent):TravelOption[] {
  const trip=g.ride
  const station=trip?.station||w.city+' Junction'
  // Three local services. A connecting cab, when present, is a hard deadline.
  const destination = trip?.pickup || shift(event.start,-30)
  const shortHop = ['durgapura','gandhinagar jaipur'].includes(p.origin?.toLowerCase()||'') && w.city.toLowerCase()==='jaipur'
  return ([
    ['Aravali Rail','Aravali Link',15,220,true],
    ['Shekhawati Rail','Shekhawati Express',10,180,true],
    ['Rajputana Rail','Rajputana Local',0,140,false],
  ] as const).map(([provider,train,buffer,price,stepFree],i)=>{
    const arrival=shift(destination,-buffer), departure=shift(arrival,shortHop?-12:-240)
    const reasons:string[]=[]
    if(!p.origin) reasons.push('Enter the departure station.')
    else if(p.origin.toLowerCase()===station.toLowerCase()) reasons.push('Choose a different departure station.')
    if(trip?.train===train && trip.arrival===arrival) reasons.push('Already reserved on this service.')
    if(trip?.pickup && shift(arrival,10)>trip.pickup) reasons.push('Less than 10 minutes to reach the confirmed cab.')
    if(!trip?.pickup && buffer<10) reasons.push('Allow 10 minutes at the station before a transfer.')
    const ride:Ride={...trip,station,train,arrival,delay:undefined}
    return {id:'train-'+i,provider,ride,stepFree,cost:price*100,reasons,departure,
      arrivalAtVenue:trip?.pickup?shift(trip.pickup,30):undefined,
      title:train+' · '+time(departure)+' – '+time(arrival),
      detail:(p.origin||'Departure station')+' to '+station+' · '+(trip?.pickup?'Pickup at '+time(trip.pickup):'Onward pickup still needed')}
  })
}
function hotels(w:Wedding,g:Guest,p:TravelPlan,event:WeddingEvent):TravelOption[] {
  const last=w.events.filter(e=>g.eventIds.includes(e.id)).map(e=>e.end).sort().at(-1)||event.end
  const eta = expectedArrival(g.ride)
  const ready = later(shift(p.at,15),g.ride?.pickup?shift(g.ride.pickup,30):eta?shift(eta,40):p.at)
  const after=shift(ready,60)>event.start || g.travel?.some(n=>n.kind==='cab'||n.kind==='train'&&n.status==='cancelled')
  const checkIn=after?shift(last,30):ready
  return ([
    ['Raj Garden Inn','201','2',1800,true],
    ['Neem Courtyard','103','1',2200,true],
    ['Kesar Residency','306','3',1550,false],
  ] as const).map(([hotel,room,floor,price,stepFree],i)=>{
    const reasons:string[]=[]
    if(w.guests.some(x=>x.stay?.hotel===hotel && x.stay.room===room)) reasons.push('That room is already assigned.')
    const stay={hotel,room,floor,address:w.city,checkIn,departure:after?undefined:shift(event.start,-30)}
    return {id:'hotel-'+i,provider:hotel,stay,stepFree,cost:price*100,reasons,
      title:hotel+' · Room '+room,detail:w.city+' · Check in '+(after?'after the celebrations at ':'at ')+time(checkIn)}
  })
}

// Rebuild from the ledger, itinerary and current inventory at approval. No
// client-supplied price, ID belonging to another plan or provider result is used.
export function quotes(w:Wedding,g:Guest,p:TravelPlan,event:WeddingEvent,now:string) {
  const options:TravelOption[] = p.kind==='cab'?cabs(w,g,p):p.kind==='train'?trains(w,g,p,event):hotels(w,g,p,event)
  for(const o of options) {
    if(g.rsvp!=='attending') o.reasons.push('Confirm attendance before reserving.')
    if(g.stepFree && !o.stepFree) o.reasons.push('Step-free access is unavailable.')
    if(o.cost>p.limit) o.reasons.push(money(o.cost-p.limit)+' over the approved limit.')
    if(o.cost>w.budget-w.committed) o.reasons.push('Exceeds the remaining wedding budget.')
    const start=o.departure||o.ride?.pickup||o.stay?.checkIn
    if(!start || start<=now) o.reasons.push('This departure or check-in has passed.')
    if(o.arrivalAtVenue && o.arrivalAtVenue>event.start)
      o.reasons.push('Arrives after '+event.name+' starts at '+time(event.start)+'.')
  }
  return options
}
