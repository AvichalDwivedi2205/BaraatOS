// Deliberately separate from CI. Sends one non-guided organizer command on a new sample.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
if(process.env.BARAATOS_ALLOW_VERTEX!=='1')throw Error('Set BARAATOS_ALLOW_VERTEX=1 only for a live planner check')
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await page.goto('http://127.0.0.1:5249/organizer')
  const response=await page.evaluate(async()=>{
    const write=async data=>{
      const res=await fetch('/api/host',{method:'POST',headers:{'Content-Type':'application/json','X-Baraat':'1'},body:JSON.stringify(data)})
      return res.json()
    }
    const seed=await write({action:{type:'sample'}})
    const x=await write({action:{type:'command',text:'Move the reception indoors for up to ₹50,000'},wedding:seed.wedding.id,version:seed.version})
    if(x.error)return {error:x.error}
    const p=x.wedding.proposals.find(p=>p.id===x.result.proposalId)
    return {mode:p.mode,status:p.status,hall:p.hallId,receiptCount:Object.keys(x.wedding.receipts).length,checks:p.checks,evidence:p.evidence}
  })
  console.log(JSON.stringify(response,null,2))
  assert.equal(response.hall,'amber')
  assert.equal(response.receiptCount,0)
  assert.match(response.mode,/Vertex/)
} finally{await browser.close()}
