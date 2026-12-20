// Supplementary R10 experience observations. Never part of the 41-case denominator.
import {chromium} from 'playwright'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {tsImport} from 'tsx/esm/api'
import {preview} from '../tools/serve.mjs'
const {drive,recorder}=await tsImport('../tools/replay-browser.ts',import.meta.url)
const out=mkdtempSync('evidence/r10-input-')
console.log(out)
const server=preview('dist-test')
await once(server,'listening')
const browser=await chromium.launch({channel:'msedge'})
const results=[]
try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  const client=await page.context().newCDPSession(page)
  const send=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type:'touch'+type,
    touchPoints:type==='End'?[]:[{id:1,x,y}]})
  async function open(id){
    await page.goto('http://127.0.0.1:'+server.address().port+'/?id='+id+'&v=6')
    await page.waitForSelector('canvas[data-ready]')
  }
  const read=id=>page.evaluate(id=>{
    const {tick,input,screen,visible,frames,gesture}=window.observe()
    const o=frames.at(-1).objects.find(o=>o.id===id)
    return {tick,gesture,screen:screen[id],visible:visible[id],position:o.position,alive:o.alive,
      text:document.body.innerText,input}
  },id)
  for(const id of ['pen-gold','pen-plum'])for(const action of ['push','carry']){
    await open('L01')
    // Do not count first-frame GPU setup or a round trip for the down
    // receipt as part of an immediate push. Keep browser input timestamps.
    await page.waitForFunction(()=>window.observe(-1,-1).tick>=45)
    const before=await read(id),[x,y]=before.screen
    if(action==='carry'){
      await send('Start',x,y)
      await page.waitForTimeout(700)
    }else{
      await Promise.all([send('Start',x,y),send('Move',x+10,y)])
      for(let i=3;i<=5;i++)await send('Move',x+i*5,y)
    }
    await page.waitForTimeout(120)
    const during=await read(id)
    await page.screenshot({path:out+'/'+id+'-'+action+'.png'})
    await send('End')
    results.push({id,action,before,during,after:await read(id)})
    assert.equal(during.gesture,action)
    assert.equal(during.input[0].hitId,id)
    if(action==='push'){
      const first=during.input.find(e=>e.type==='pointermove'&&e.x-x>8)
      assert.ok(first&&first.time-during.input[0].time<500)
    }
    assert.notDeepEqual(during.position,before.position)
  }
  const rail=JSON.parse(readFileSync('../production/levels/L02/6/acceptance.json','utf8'))
  const held=rail.cases.find(c=>c.id==='held-rock')
  await open('L02')
  // Chromium tracks a live touch per CDP session. Keep the same real
  // session for the authored moves and the manual release after inspection.
  const touchPage={context:()=>({newCDPSession:async()=>client}),evaluate:page.evaluate.bind(page)}
  await drive(touchPage,true,{...held,kind:'author',timeoutMs:45000},0,recorder(page))
  const railState=()=>page.evaluate(()=>{
    const {frames,draws}=window.observe()
    const status=document.querySelector('#status')
    return {events:frames.at(-1).events,text:status.textContent,fits:status.scrollWidth<=status.clientWidth+1,
      changes:[...new Set(draws.map(d=>d.status))]}
  })
  const holding=await railState()
  await page.screenshot({path:out+'/held.png'})
  await send('End')
  await page.waitForFunction(()=>window.observe(-1,-1).frames.at(-1).events>0)
  const released=await railState()
  results.push({action:'clear',holding,released})
  assert.equal(holding.events,0)
  assert.match(holding.text,/3 \/ 3.*步.*松手/)
  assert.ok(holding.fits)
  assert.ok(released.changes.some(s=>s.includes('保持清空')))
  assert.equal(released.events,1)
  await open('L03')
  await page.waitForFunction(()=>window.observe(-1,-1).tick>=650)
  const hidden=await page.evaluate(()=>window.observe().draws.filter(d=>!d.visible['fly-left']||!d.visible['fly-right'])
    .map(d=>({tick:d.tick,visible:d.visible,screen:d.screen})))
  results.push({hidden})
  await open('L03')
  const id='fly-left',before=await read(id)
  await send('Start',...before.screen)
  await page.waitForTimeout(280)
  await send('End')
  await page.waitForTimeout(120)
  const after=await read(id)
  results.push({id,action:'slow',before,after})
  await page.screenshot({path:out+'/slow.png'})
  assert.equal(after.input[0].hitId,id)
  assert.equal(after.input[1].type,'pointerup')
  assert.equal(after.alive,after.input[1].hitId!==id)
  assert.equal(after.alive,true)
  assert.match(after.text,/错过了/)
  await page.waitForTimeout(850)
  assert.doesNotMatch((await read(id)).text,/错过了/)
  await open('L03')
  assert.doesNotMatch((await read(id)).text,/错过了/)
  console.log('Pens checked, hidden draws:',hidden.length,'slow release hit:',after.input[1].hitId)
}finally{
  writeFileSync(out+'/results.json',JSON.stringify(results,null,2))
  await browser.close()
  server.close()
}
