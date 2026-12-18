// Use only our local emulator. Resets remove sample data for local_seedy only.
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const base='http://127.0.0.1:5249'
if(process.argv.includes('--reset')){
  const ids="SELECT id FROM weddings WHERE owner='local_seedy' AND json_extract(data,'$.demo')=1"
  const sql='DELETE FROM guest_sessions WHERE invitation IN (SELECT id FROM invitations WHERE wedding IN ('+ids+')); DELETE FROM invitations WHERE wedding IN ('+ids+'); DELETE FROM weddings WHERE id IN ('+ids+');'
  execFileSync(process.execPath,['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config','dist/server/wrangler.json','--persist-to','.wrangler/state','--command',sql],{stdio:'inherit'})
}
if(!process.argv.includes('--empty')){
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const page=await browser.newPage()
    await page.goto(base+'/organizer')
    const result=await page.evaluate(async()=>{
      const r=await fetch('/api/host',{method:'POST',headers:{'X-Baraat':'1','Content-Type':'application/json'},body:JSON.stringify({action:{type:'sample'}})})
      if(!r.ok)return false
      return (await r.json()).wedding.guests.length===120
    })
    assert.ok(result)
    console.log('A fresh sample is ready at '+base+'/organizer')
  }finally{await browser.close()}
}
