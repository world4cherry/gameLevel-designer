// Revisit the same revision after a real solution. Never assign game state.
import {chromium} from 'playwright'
import {once} from 'node:events'
import {preview} from './serve.mjs'
import {drive,recorder} from './replay-browser.ts'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const server=preview('dist-test')
await once(server,'listening')
const browser=await chromium.launch({channel:'msedge'})
const out='evidence/restart-'+Date.now()
mkdirSync(out)
console.log(out)
try{
 for(const arg of process.argv.slice(2)){
  assert(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*@[1-9][0-9]*$/.test(arg))
  const [id,rev]=arg.split('@')
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const ready=()=>page.waitForSelector('canvas[data-ready]',{timeout:12000})
  const state=()=>page.evaluate(()=>{
   const {frames,input,seed,presentation,tick}=window.observe()
   return {initial:frames[0].objects,events:frames.filter(f=>f.events).map(f=>f.tick),inputCount:input.length,
     seed,history: presentation.history,tick,dialog:document.querySelector('dialog').open}
  })
  await page.goto('http://127.0.0.1:'+server.address().port+'/?id='+id+'&v='+rev)
  await ready()
  const init=await state()
  const doc=JSON.parse(readFileSync('../production/levels/'+id+'/'+rev+'/solution.json','utf8'))
  await drive(page,true,{...doc,kind:'solution',observeMs:0},0,recorder(page))
  const before=await state()
  await page.touchscreen.tap(30,300)
  await page.waitForTimeout(180)
  const after=await state()
  await page.tap('#action')
  await ready()
  const restarted=await state()
  writeFileSync(out+'/'+arg+'.json',JSON.stringify({init,before,after,restarted,errors}))
  assert.deepEqual(errors,[])
  assert.equal(before.events.length,1)
  assert(before.dialog&&before.history.at(-1).pageShown)
  assert.deepEqual(after,before)
  assert.deepEqual(restarted.initial,init.initial)
  assert.equal(restarted.seed,init.seed)
  assert(!restarted.dialog&&!restarted.events.length&&!restarted.inputCount&&!restarted.history.length)
  await page.close()
  console.log(arg,'OK')
 }
}finally{await browser.close();server.close()}
