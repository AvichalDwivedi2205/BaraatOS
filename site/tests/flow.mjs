import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
const base=process.env.BARAATOS_URL||'http://127.0.0.1:5249'
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/)
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome'})
const widths=[1440,390,360]
const desk=await browser.newContext({viewport:{width:1440,height:956},reducedMotion:'reduce'})
const guest=await browser.newContext({viewport:{width:390,height:844}})
const a=await desk.newPage(),b=await guest.newPage()
const path='../artifacts/'
await mkdir(path,{recursive:true})
let faults=[]
for(const p of [a,b]){
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>faults.push(e.message.slice(0,110)))
}
const button=(p,name)=>p.getByRole('button',{name,exact:typeof name==='string'})
const click=async(p,name)=>button(p,name).first().click()
async function shot(page,name,widthsToTest=widths){
  const old=page.viewportSize()
  for(const width of widthsToTest){
    await page.setViewportSize({width,height:width===1440?956:width===390?844:800})
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(200)
    await page.screenshot({path:path+name+'-'+width+'.png',fullPage:true,animations:'disabled'})
    const ext=await page.evaluate(()=>document.documentElement.scrollWidth)
    assert(ext<=width,name+' '+width+' width overflow '+ext)
  }
  await page.setViewportSize(old)
}
async function loaded(page,txt){await page.getByText(txt).first().waitFor({timeout:13000})}
try{
  await a.goto(base+'/organizer')
  await loaded(a,/Explore Mira & Arjun’s wedding|Good (morning|afternoon|evening)/)
  if(await button(a,'Explore Mira & Arjun’s wedding').count()){
    await shot(a,'welcome')
    await click(a,'Explore Mira & Arjun’s wedding')
  }else{
    await a.locator('.w-switch').click()
    await click(a,'Explore another sample wedding')
  }
  await button(a,'Wedding day').waitFor()
  await shot(a,'desk')
  await click(a,'Riya’s invitation')
  await click(a,'Create private link')
  const link=await a.getByRole('link',{name:'Open invitation'}).getAttribute('href')
  await click(a,'Close')
  await b.goto(link)
  await loaded(b,/would love you/)
  assert.equal(b.url(),base+'/guest')
  await shot(b,'invitation')
  await click(b,/attend|accept|count me|be there/i)
  await loaded(b,/Meet your cab/)
  await shot(b,'today')
  await click(a,'Wedding day')
  await click(a,'Simulate cold wave')
  await loaded(a,'Review plan')
  await shot(a,'decision')
  await click(a,'Review plan')
  await loaded(a,/Approve.*Amber/)
  await shot(a,'review')
  assert(!(await b.locator('body').innerText()).includes('Amber Hall'))
  const started=Date.now()
  await click(a,/Approve.*Amber/)
  await loaded(b,/Amber Hall/)
  const elapsed=Date.now()-started
  console.log('Sync after approval',elapsed+'ms')
  assert(elapsed<5000)
  await shot(b,'revised')
  await click(b,/Open revised route/i)
  await loaded(b,/Table 12/)
  await b.waitForTimeout(900)
  await shot(b,'seat')
  await click(b,/2D plan/i)
  await shot(b,'floor')
  await click(b,/Venue map/i)
  await shot(b,'venue')
  await click(a,'History')
  await loaded(a,/Sandbox reservation/i)
  await shot(a,'history',[1440,360])
  await a.keyboard.press('Escape')
  await click(a,'Manage')
  await click(a,'Guests')
  await a.getByRole('searchbox').fill('Riya')
  await click(a,/Riya Shah/)
  await shot(a,'manage',[390])
  await a.keyboard.press('Escape')
  await a.reload()
  await loaded(a,/caught up/)
  assert.deepEqual(faults,[])
  console.log('PASS two isolated sessions, responsive layout, live update and reload')
}catch(e){
  console.error('Failure',String(e).split('\n').slice(0,5).join('\n'),faults.slice(0,2))
  for(const p of [a,b]){
    console.error((await p.locator('body').innerText()).slice(0,740))
    await p.screenshot({path:path+(p===a?'host-failure':'guest-failure')+'.png'})
  }
  process.exitCode=1
}finally{await browser.close()}
