// A separate positive/negative control, never a scored replay.
// Only delay returning the sampled point to the driver. Real input and
// the player's event clock are untouched. Run from a built workshop.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {chromium} from 'playwright'
import {preview,browserReady} from '../tools/serve.mjs'
import {drive,recorder} from '../tools/replay-browser.ts'

const solution=JSON.parse(readFileSync('../production/levels/L03/6/solution.json','utf8'))
const trial={kind:'solution',steps:solution.steps,timeoutMs:solution.timeoutMs,observeMs:0}
mkdirSync('evidence',{recursive:true})
const out=mkdtempSync('evidence/dispatch-delay-')
console.log(out)
const server=preview('dist-test')
let browser
try{
  await browserReady(server)
  browser=await chromium.launch({channel:'msedge'})
  for(const [index,hold] of [0,20,0,20,0,20].entries()){
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    try{
      await page.goto('http://127.0.0.1:'+server.address().port+'/?id=L03&v=6')
      await page.waitForSelector('canvas[data-ready]')
      const session=await page.context().newCDPSession(page)
      let samples=0
      const testPage={
        viewportSize:()=>page.viewportSize(),
        evaluate:page.evaluate.bind(page),
        context:()=>({newCDPSession:()=>({
          async send(method,params){
            const response=await session.send(method,params)
            if(method==='Runtime.evaluate'){
              samples++
              if(hold)await delay(hold)
            }
            return response
          }
        })})
      }
      const log=recorder(page)
      let error
      try{await drive(testPage,true,trial,4,log)}catch(e){error=String(e)}
      const clock=await log.calibrate()
      const state=await page.evaluate(()=>window.observe())
      const [row]=log.timing
      const data={hold,error,samples,timing:log.timing,dispatch:log.input,input:state.input,clock,
        seed:state.seed,browser:browser.version(),draws:state.draws}
      writeFileSync(out+'/'+index+'.json',JSON.stringify(data),{flag:'wx'})
      assert.equal(state.seed,solution.seed)
      assert.equal(samples,1)
      assert.equal(row.sample.lead,2)
      assert.equal(row.hitId,solution.steps[1].target)
      assert.equal(row.eventMs,state.input[0].time)
      assert.equal(row.receivedTick,state.input[0].tick)
      const steps=row.receivedTick-row.sample.tick,probe=row.dispatchProbe
      const elapsed=row.eventMs-row.sample.selectedMs
      const lower=probe.driverGotMs+clock.bounds.low-probe.returnedMs
      console.log(index,{hold,steps,elapsed,lower,error})
      if(hold){
        assert.match(error,/E_OFFSET .*event-time offset/)
        assert(steps>2&&elapsed>1000/60&&lower>1000/60)
        assert.deepEqual(log.input.map(x=>x.type),['down','up'])
      }else{
        assert.equal(error,undefined)
        assert.equal(steps,2)
        assert.deepEqual(log.input.map(x=>x.type),['down','up','down','up'])
      }
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  server.close()
}
