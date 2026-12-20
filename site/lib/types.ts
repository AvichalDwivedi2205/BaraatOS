// All dates with times are UTC ISO strings. All monetary values are integer paise.
export type RSVP = 'attending'|'declining'|'unsure'|'pending'
export type Ride = { train?:string; station?:string; arrival?:string; pickup?:string; point?:string; driver?:string; plate?:string; contact?:string; delay?:number }
export type Stay = { hotel:string; checkIn?:string; room?:string; floor?:string; departure?:string; address?:string }
export type TravelKind = 'train'|'cab'|'hotel'
export type TravelNotice = {kind:TravelKind;status:'cancelled'|'confirmed';at:string;title:string;detail:string;reference?:string}
export type TravelOption = {
  id:string;provider:string;cost:number;ride?:Ride;stay?:Stay;arrivalAtVenue?:string;departure?:string
  title:string;detail:string;stepFree:boolean;reasons:string[]
}
export type RideOutcome = {
  optionId:string;provider:string;cost:number;pickup?:string;arrivalAtVenue?:string
  preserves:boolean;balance:number;reason?:string;evidence?:string
}
export type RideImpact = {
  text:string;planId:string;guestId:string;proposalId:string;hallName:string;eventId:string;hallCost:number
  recommendedId?:string;options:RideOutcome[]
}
export type TravelPlan = {
  impact?:RideImpact
  id:string;guestId:string;kind:TravelKind;eventId:string;revision:number;at:string;reason:string;limit:number
  status:'pending'|'blocked'|'failed'|'committed'|'rejected'|'stale'
  options:TravelOption[];attempts:{optionId:string;provider:string;status:'failed'|'confirmed';detail:string}[]
  reference?:string;origin?:string
}
export type SeatParty = {guestId:string} | {family:string}
export type SeatRule = {kind:'apart'|'together'|'nearby'|'stage'|'caregiver'; parties:SeatParty[]; metres?:number}
export type SeatPreview = {rules:SeatRule[]; assignments:Assignment[]; tradeoffs:string[]; conflict?:string; revision:number}
export type PrivateTable = {eventId:string;table:number;seat:number;left:number;right:number;places:{seat:number;name?:string}[]}
export type Guest = {sharedEvents?:string[];travel?:TravelNotice[];id:string;name:string;rsvp:RSVP;eventIds:string[]; stepFree:boolean;warm?:boolean;family?:string; ride?:Ride;stay?:Stay; preference?:{hallId:string;table:number;seat:number};excludedSeats?:string[]}
export type Hall = {id:string;name:string;indoor:boolean;capacity:number;cost:number;available:boolean;accessible:number;tables:number;entrance:string;floor?:string;slots?:{start:string;end:string;available:boolean}[]}
export type WeddingEvent = {venuePending?:boolean;id:string;name:string;start:string;end:string;hallId:string;seated:boolean}
export type Assignment = {guestId:string;eventId:string;hallId:string;seatId:string;table:number;seat:number;locked:boolean;revision:number}
export type Audit = {recordedAt?:string;id:string;at:string;title:string;detail:string;evidence?:string[];eventId?:string;fromHallId?:string;toHallId?:string;reference?:string;revision:number}
export type Option = {hallId:string;cost:number;reasons:string[];tradeoffs?:string[]}
export type PlannerResult = {hallId:string|null;assignments:Assignment[];evidence:string[];warnings:string[];mode:string}
export type Proposal = PlannerResult & {request?:{hallId?:string;guided?:boolean};id:string;revision:number;at:string;deadline:string;eventId:string;indoor:boolean;limit:number;cost:number;affected:number;options:Option[];checks:string[];status:'pending'|'blocked'|'committed'|'rejected'|'stale'|'failed';suggestedLimit?:number;reason:string}
export type Decision = {id:string;due?:string;title:string;detail:string;at:string;guestId?:string}
export type Wedding = {
  seatRules?:Record<string,SeatRule[]>
  approvedTables?:string[]
  arrivalAlert?:{minutes?:number;cancelled?:boolean}
  disruptions?:{incidentId:string;kind:string;observedAt:number;proposalId:string}[]
  code?:string
  paint?:number
  travelPlans?:TravelPlan[]
  travelReceipts?:Record<string,{planId:string;signature:string;message:string}>
  id:string;couple:string;city:string;date:string;endDate:string;venue:string;address:string;host:string;contact:string;demo:boolean;now:string;budget:number;committed:number;limit:number;revision:number;events:WeddingEvent[];guests:Guest[];halls:Hall[];assignments:Assignment[];history:Audit[];decisions:Decision[];proposals:Proposal[];reservations:{eventId:string;hallId:string;reference:string;at:string}[];receipts:Record<string,string>}
export type GuestView = Pick<Wedding,'couple'|'city'|'date'|'endDate'|'venue'|'address'|'host'|'contact'|'paint'|'demo'|'now'|'revision'|'events'|'assignments'> & {tables?:PrivateTable[];invitationKey:string; guest:Guest; halls:Hall[]; changes:{eventId:string;at:string;before:string;after:string}[]}
export const scenes = ['quiet','cold','several','travel','blocked','moved','winter','rain'] as const
export type Scene = typeof scenes[number]
export type Portfolio = {
  list:Wedding[]
  versions:Record<string,number>
  user:{id:string;name:string}
  owners:string[]
  members:Record<string,string[]>
}
export type Action =
 | {type:'rehearse';scene:Scene} | {type:'member';userId:string;remove:boolean}
 | {type:'ask';text:string;previous?:string}
 | {type:'handleTrip';planId:string}
 | {type:'sample'} | {type:'create';data:Record<string,unknown>}
 | {type:'plan';eventId:string;indoor:boolean;limit:number;hallId?:string;reason?:string;guided?:boolean}
 | {type:'hallIncident';eventId:string;hallId:string}
 | {type:'travelPlan';guestId:string;kind:TravelKind;limit:number;origin?:string}
 | {type:'travelIncident';guestId:string;kind:TravelKind;limit:number;minutes?:number;origin?:string}
 | {type:'travelApprove';planId:string;optionIds:string[];key:string;response?:'normal'|'first'|'all'}
 | {type:'travelReject';planId:string}
 | {type:'command';text:string}
 | {type:'approve';proposalId:string;key:string} | {type:'reject';proposalId:string}
 | {type:'dismiss';decisionId:string}
 | {type:'guest';guest:Guest} | {type:'hall';hall:Hall} | {type:'event';event:WeddingEvent}
 | {type:'disruption';detail:unknown}
 | {type:'previewSeats';eventId:string;rules:SeatRule[];text?:string}
 | {type:'approveSeats';eventId:string;rules:SeatRule[];revision:number;assignments:Assignment[]}
 | {type:'shareName';eventId:string;share:boolean}
 | {type:'seat';eventId:string;guestId:string;table:number;seat:number;locked:boolean;swapGuestId?:string}
 | {type:'rsvp';guestId:string;rsvp:RSVP} | {type:'delay';guestId:string;minutes:number}
 | {type:'clock';now:string} | {type:'settings';patch:Partial<Pick<Wedding,'couple'|'city'|'date'|'endDate'|'venue'|'address'|'host'|'contact'|'limit'|'budget'|'committed'>>}
 | {type:'invite'|'revoke';guestId:string}
export type ActionResult = {outcome?:string;seatPreview?:SeatPreview;message?:string;proposalId?:string;invitation?:string}
export type Act = (action:Action)=>Promise<ActionResult>
