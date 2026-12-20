import { scenes, type Scene, type Wedding } from '../lib/types'
import { sampleWedding } from './fixtures'
import { recordById, requireThat, timestamp } from './rules'
import { perform, type Planner } from './workflow'

const examples=[
  {
    code:'isha',couple:'Isha & Kabir',venue:'Gulabi Haveli',area:'Bani Park',total:88,
    first:'Mehendi',start:'15:30',end:'17:30',second:'Sangeet',time:'19:30',
    guest:'Anaya Jain',garden:'Rose Court',hall:'Sheesh Mahal',ceremony:'Pink Courtyard',
    floor:'Ground',balance:72000,price:48000,checkIn:'14:00',
  },{
    code:'zoya',couple:'Zoya & Rehan',venue:'Jal Mahal Gardens',area:'Amer Road',total:104,
    first:'Nikah',start:'16:30',end:'17:45',second:'Dinner',time:'19:00',
    guest:'Fiza Ali',garden:'Lake Terrace',hall:'Moti Hall',ceremony:'Lake Pavilion',
    floor:'1',balance:85000,price:44000,checkIn:'14:30',
  },{
    code:'tara',couple:'Tara & Dev',venue:'Suraj Fort',area:'Kukas',total:96,
    first:'Baraat',start:'17:30',end:'18:30',second:'Phere',time:'20:00',
    guest:'Nikhil Roy',garden:'Sunset Court',hall:'Diwan Hall',ceremony:'Fort Gates',
    floor:'Ground',balance:52000,price:40000,checkIn:'17:15',
  },
] as const

function accessibleSeats(w:Wedding,id:string){
  for(const seat of w.assignments.filter(a=>a.guestId===id&&a.table!==1)){
    const other=w.assignments.find(a=>a.eventId===seat.eventId&&a.hallId===seat.hallId&&a.table===1&&
      !a.locked&&!recordById(w.guests,a.guestId,'guest').stepFree)
    requireThat(other,'The rehearsal needs an accessible seat.')
    const displaced=other.guestId
    other.guestId=id
    seat.guestId=displaced
  }
}

async function example(e:typeof examples[number],i:number,planner:Planner) {
  const w=sampleWedding()
  const stamp=(time:string)=>timestamp(w.date+'T'+time,'rehearsal time')
  w.code=e.code
  w.paint=i+1
  w.couple=e.couple
  w.venue=e.venue
  w.address=e.area+', Jaipur'
  w.budget=(18+i*3)*10_000_000
  w.committed=w.budget-e.balance*100
  w.guests=w.guests.slice(0,e.total)
  const g=w.guests.find(x=>x.id==='riya')||w.guests[e.total-1]
  g.name=e.guest
  g.family=e.guest.split(' ')[1]
  delete g.ride
  delete g.preference
  g.stay={hotel:e.venue,room:String(211+i),floor:'2',address:w.address,checkIn:stamp(e.checkIn)}
  w.guests=[g,...w.guests.filter(x=>x.id!==g.id)]
  const invited=new Set(w.guests.map(x=>x.id))
  w.assignments=w.assignments.filter(s=>invited.has(s.guestId))
  Object.assign(w.events[0],{name:e.first,start:stamp(e.start),end:stamp(e.end)})
  Object.assign(w.events[1],{name:e.second,start:stamp(e.time)})
  const hall=(id:string)=>recordById(w.halls,id,'hall')
  hall('lawn').name=e.garden
  Object.assign(hall('amber'),{name:e.hall,cost:e.price*100})
  Object.assign(hall('lotus'),{floor:e.floor,name:e.ceremony,slots:[{start:stamp('14:00'),end:stamp('18:45'),available:true}]})
  if(e.code==='isha'){
    g.stepFree=true
    accessibleSeats(w,g.id)
    w.decisions.push({
      id:'access-'+g.id,title:'Confirm step‑free access',at:w.now,due:stamp('15:20'),guestId:g.id,
      detail:e.guest+' requested step-free access for the mehendi. The Pink Courtyard has a ramp at the east entrance. Mark this handled after confirming the route with the venue.',
    })
  }
  if(e.code==='tara'){
    g.ride={arrival:stamp('16:35'),train:'Delhi Express',pickup:stamp('16:45'),station:'Jaipur Junction',
      point:'Gate 1',driver:'Aman Sethi',plate:'RJ 14 PC 4210'}
    await perform(w,{type:'plan',eventId:'reception',limit:3_000_000,indoor:true,hallId:'amber',reason:'Wind advisory'},planner)
  }
  return w
}

// Every sample goes through the same approval and independent checks as a live plan.
export async function rehearsal(scene:Scene,planner:Planner){
  requireThat(scenes.includes(scene),'Choose a rehearsal.')
  const w=sampleWedding()
  w.code='mira'
  w.paint=0
  if(scene==='winter'||scene==='rain')w.committed=w.budget-3_830_000
  // Synthetic opt-ins for this demonstration only. Real invitations start private.
  if(scene==='rain')for(const g of w.guests)if(g.family==='Shah'&&g.id!=='riya')g.sharedEvents=['reception']
  if(scene==='several'||scene==='travel')
    await perform(w,{type:'travelIncident',guestId:'riya',kind:'cab',minutes:45,limit:50_000},planner)
  if(scene!=='quiet'&&scene!=='travel'){
    const {result}=await perform(w,{type:'plan',eventId:'reception',indoor:true,limit:scene==='blocked'?3_000_000:w.limit,
      guided:true,reason:scene==='rain'?'Rain forecast':'Cold wave forecast'},planner)
    if(scene==='moved')await perform(w,{type:'approve',proposalId:result.proposalId!,key:'demo'},planner)
  }
  return [w,...await Promise.all(examples.map((e,i)=>example(e,i,planner)))]
}
