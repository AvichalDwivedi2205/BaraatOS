import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(new URL('../site/package.json',import.meta.url))('playwright')
const base='http://127.0.0.1:5249'
const browser=await chromium.launch({channel:'chrome'})
const organizer=await browser.newPage(), invite=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
const write=(a)=>organizer.evaluate(async action=>{
  const data=window.snapshot||{}
  const response=await fetch('/api/host',{method:'POST',headers:{'content-type':'application/json','x-baraat':'1'},body:JSON.stringify({version:data.version,wedding:data.wedding?.id,action})})
  if(!response.ok)throw new Error('Organizer action failed')
  window.snapshot=await response.json()
  return window.snapshot.result
},a)
const button=(p,name)=>p.getByRole('button',{name,exact:true}).first()
try{
  await organizer.goto(base+'/organizer')
  await write({type:'sample'})
  const link=await write({type:'invite',guestId:'riya'})
  await invite.goto(base+link.invitation)
  invite.setDefaultTimeout(9000)
  await button(invite,'Schedule').click()
  const reception=invite.getByRole('button',{name:/Route to seat/i}).last()
  await reception.click()
  await invite.getByText(/Table 12 · Seat 5/).first().waitFor()
  const {proposalId}=await write({type:'plan',eventId:'reception',indoor:true,limit:5000000,guided:true})
  await invite.context().setOffline(true)
  await invite.getByText(/Offline/).first().waitFor()
  await write({type:'approve',proposalId,key:crypto.randomUUID()})
  assert.match(await invite.locator('body').innerText(),/Table 12 · Seat 5/)
  await invite.context().setOffline(false)
  await invite.getByText(/Table 12 · Seat 4/).first().waitFor({timeout:4800})
  assert.match(await invite.locator('body').innerText(),/Amber Hall/)
  assert.doesNotMatch(await invite.locator('body').innerText(),/Table 12 · Seat 5/)
  console.log('PASS offline indicator, reconnect and replacement of an open route')
} catch(e){
 console.log(String(e).split('\n').slice(0,3).join('\n'))
 console.log((await invite.locator('body').innerText()).slice(0,450))
 process.exitCode=1
}finally{await browser.close()}
