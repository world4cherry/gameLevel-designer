// I31: reproduce the pictured corner with a test-only initial layout. Use
// browser input for the camera and both kinds of motion. No runtime mutation.
import {chromium} from 'playwright'
import {once} from 'node:events'
import {preview} from './serve.mjs'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const out='evidence/oblique-'+Date.now()
mkdirSync(out,{recursive:true})
console.log(out)
const server=preview('dist-test')
await once(server,'listening')
const browser=await chromium.launch({channel:'msedge'})
const rev=process.argv.includes('--phase2')?2:3
const fixture=JSON.parse(readFileSync('../production/levels/interaction/'+rev+'/level.json','utf8'))
for(const [id,p] of Object.entries({'cube-1':[-.4,.43,-.118],'mug':[1.1,.472,-1.3],'book-red':[2.85,.11,.6]}))
  fixture.objects.find(o=>o.id===id).position=p
writeFileSync(out+'/fixture.json',JSON.stringify(fixture))
try{
 for(const mode of ['push','carry']){
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/levels/interaction/'+rev+'/level.json',r=>r.fulfill({json:fixture}))
  await page.goto('http://127.0.0.1:'+server.address().port+'/?id=interaction&v='+rev)
  await page.waitForSelector('canvas[data-ready]',{timeout:12000})
  await page.mouse.move(55,220)
  await page.mouse.down()
  await page.mouse.move(558,282,{steps:12})
  await page.mouse.up()
  await page.mouse.wheel(0,-440)
  await page.waitForTimeout(300)
  const {screen,orbit,projection:{matrix:m},tick}=await page.evaluate(()=>{
    const {screen,orbit,projection,tick}=window.observe()
    return {screen,orbit,projection,tick}
  })
  assert(Math.abs(orbit.yaw+161)<2&&Math.abs(orbit.pitch-65)<2)
  const [x,y]=screen['cube-1']
  await page.mouse.move(x,y)
  await page.mouse.down()
  if(mode==='carry'){
    await page.waitForTimeout(740)
    // Deliberately lower the carried block into the height of the obstacles.
    await page.mouse.wheel(0,855)
    await page.waitForTimeout(260)
  }
  await page.screenshot({path:out+'/'+mode+'-before.png'})
  for(let i=1;i<=105;i++){
    await page.mouse.move(x+640*(m[0]*.015-m[8]*.0027)*i,y-360*(m[1]*.015-m[9]*.0027)*i)
    await page.waitForTimeout(10)
  }
  await page.waitForTimeout(700)
  const held=await page.evaluate(()=>{const {gesture,tick}=window.observe();return {gesture,tick}})
  assert.equal(held.gesture,mode)
  await page.screenshot({path:out+'/'+mode+'-contact.png'})
  await page.mouse.up()
  await page.waitForTimeout(750)
  const frames=await page.evaluate(tick=>window.observe().frames.slice(tick).map(f=>({
    tick:f.tick,p:f.objects.find(o=>o.id==='cube-1').position,
    inputs:f.inputs,impacts:f.impacts,contacts:f.contacts.filter(c=>[c.from,c.to].includes('cube-1')),
    drive:f.pushes.length,events:f.events
  })),tick)
  const first=frames.find(f=>f.drive||f.inputs.some(i=>i.type==='grab'))
  const samples=frames.filter(f=>f.tick>=first.tick&&f.tick<=held.tick)
  const sx=({p:[a,b,c]})=>640*(m[0]*a+m[4]*b+m[8]*c)
  const retreat=samples.slice(1).map((f,i)=>sx(f)-sx(samples[i]))
  const hits=new Set(samples.flatMap(f=>[...f.contacts,...f.impacts].filter(e=>[e.from,e.to].includes('cube-1')).flatMap(e=>[e.from,e.to])))
  const summary={mode,orbit,hits:[...hits],backOver2px:retreat.filter(d=>d>2).length,
    maxBackPx:Math.max(0,...retreat),travelPx:sx(samples[0])-sx(samples.at(-1)),
    endMotion:Math.abs(sx(frames.at(-1))-sx(frames.at(-10))),errors}
  console.log(summary)
  writeFileSync(out+'/'+mode+'.json',JSON.stringify({summary,frames}))
  assert.deepEqual(errors,[])
  assert(hits.has('mug')&&hits.has('cube-2'))
  assert(summary.travelPx>55&&summary.backOver2px===0&&summary.endMotion<1)
  assert(!frames.some(f=>f.events||f.inputs.some(i=>i.type==='reset')))
  await page.close()
 }
}finally{await browser.close();server.close()}
