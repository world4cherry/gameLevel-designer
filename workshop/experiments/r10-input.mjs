// Supplementary R10 experience observations. Never part of the 41-case denominator.
import {chromium} from 'playwright'
import {once} from 'node:events'
import {mkdtempSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {preview} from '../tools/serve.mjs'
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
      text:document.body.innerText,input:input.filter(e=>['pointerdown','pointerup'].includes(e.type))}
  },id)
  for(const id of ['pen-gold','pen-plum'])for(const action of ['push','carry']){
    await open('L01')
    const before=await read(id),[x,y]=before.screen
    await send('Start',x,y)
    if(action==='carry')await page.waitForTimeout(700)
    else for(let i=1;i<=5;i++)await send('Move',x+i*5,y)
    await page.waitForTimeout(120)
    const during=await read(id)
    await page.screenshot({path:out+'/'+id+'-'+action+'.png'})
    await send('End')
    results.push({id,action,before,during,after:await read(id)})
    assert.equal(during.gesture,action)
    assert.equal(during.input[0].hitId,id)
    assert.notDeepEqual(during.position,before.position)
  }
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
  console.log('Pens checked, hidden draws:',hidden.length,'slow release hit:',after.input[1].hitId)
}finally{
  writeFileSync(out+'/results.json',JSON.stringify(results,null,2))
  await browser.close()
  server.close()
}
