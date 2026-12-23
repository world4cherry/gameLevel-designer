// A separate positive/negative control, never a scored replay.
// Delay sampling replies or both outgoing touch commands. Do not delay
// calibration, write timestamps, modify game state or issue extra input.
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
  const controls=['normal','all','normal','all','normal','all','first','outgoing']
  for(const [index,mode] of controls.entries()){
    const hold=mode==='normal'?0:20
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    try{
      await page.goto('http://127.0.0.1:'+server.address().port+'/?id=L03&v=6')
      await page.waitForSelector('canvas[data-ready]')
      const session=await page.context().newCDPSession(page)
      const reads=[],commands=[],probes=[]
      let gate,quarantined=false
      const testPage={
        // Isolate this adapter immediately. Retain the read-only page for
        // the independent zero-input check, then close it in finally.
        close:async()=>{quarantined=true},
        viewportSize:()=>page.viewportSize(),
        evaluate:page.evaluate.bind(page),
        context:()=>({newCDPSession:()=>({
          async send(method,params){
            if(method==='Input.dispatchTouchEvent'){
              const entered=performance.now()
              if(mode==='outgoing'){
                // One ordered gate after the driver's final age check.
                // Neither command waits on the other command's receipt.
                gate??=delay(hold)
                await gate
              }
              if(quarantined)throw Error('late command after deadline')
              commands.push({type:params.type,entered,issued:performance.now()})
            }
            const response=await session.send(method,params)
            if(method==='Runtime.evaluate'){
              const value=response.result?.value
              if(params.expression==='performance.now()')probes.push(value)
              else{
                const received=performance.now()
                if(mode==='all'||mode==='first'&&!reads.length)await delay(hold)
                if(quarantined)return response
                reads.push({received,released:performance.now(),sample:value?.sample,
                  returnedMs:value?.returnedMs,expiresMs:value?.expiresMs})
              }
            }
            return response
          }
        })})
      }
      const log=recorder(page)
      let error
      // Use the single-action observation path only for this auxiliary
      // control. A first-target hit alone cannot win a two-target level.
      const run=mode==='first'?{...trial,kind:'author',steps:trial.steps.slice(0,2)}:trial
      try{await drive(testPage,true,run,4,log)}catch(e){error=String(e)}
      const clock=await log.calibrate()
      const state=await page.evaluate(()=>window.observe())
      const [row]=log.timing
      const samples=reads.length
      const data={mode,hold,error,samples,quarantined,reads,commands,probes,timing:log.timing,dispatch:log.input,input:state.input,clock,
        seed:state.seed,browser:browser.version(),draws:state.draws}
      writeFileSync(out+'/'+index+'.json',JSON.stringify(data),{flag:'wx'})
      assert.equal(state.seed,solution.seed)
      assert.equal(probes.length,3)
      assert(probes.every(Number.isFinite))
      assert(samples>0)
      const first=reads[0]
      if(mode==='all'||mode==='first'){
        assert.equal(first.sample.lead,2)
        assert(first.released-first.received>1000/60)
        assert(first.returnedMs+first.released-first.received>first.expiresMs)
      }
      if(mode==='all'){
        assert.match(error,/E_OFFSET .*?(?:sampling budget exhausted|projection expired|no stable visible sampling window)/)
        assert(reads.every(r=>r.released-r.received>1000/60))
        assert.deepEqual(commands,[])
        assert.deepEqual(log.input,[])
        assert.deepEqual(state.input,[])
        console.log(index,{mode,hold,samples,error})
        continue
      }
      assert.equal(samples,row.transport.skipped.length+1)
      if(mode==='first'){
        assert(samples>=2)
        assert.equal(row.transport.skipped[0].returnedMs,first.returnedMs)
        assert(row.sample.tick>first.sample.tick)
      }
      const pairs=mode==='normal'?2:1
      assert.deepEqual(commands.map(c=>c.type),Array(pairs).fill(['touchStart','touchEnd']).flat())
      assert.deepEqual(state.input.map(c=>c.type),Array(pairs).fill(['pointerdown','pointerup']).flat())
      assert.equal(row.sample.lead,2)
      assert.equal(row.hitId,solution.steps[1].target)
      assert.equal(row.eventMs,state.input[0].time)
      assert.equal(row.receivedTick,state.input[0].tick)
      const steps=row.receivedTick-row.sample.tick,probe=row.dispatchProbe
      const elapsed=row.eventMs-row.sample.selectedMs
      const lower=row.eventMs-probe.invokeMs-clock.bounds.high
      console.log(index,{mode,hold,samples,steps,elapsed,lower,error})
      if(mode==='outgoing'){
        assert(commands[0].issued-commands[0].entered>1000/60)
        assert(commands[1].entered<=commands[0].issued)
        assert(commands[1].issued>=commands[0].issued)
        assert.match(error,/E_OFFSET .*event-time offset/)
        assert(steps>2&&elapsed>1000/60&&lower>1000/60)
        assert.deepEqual(log.input.map(x=>x.type),['down','up'])
      }else{
        assert.equal(error,undefined)
        assert.equal(steps,2)
        assert.deepEqual(log.input.map(x=>x.type),Array(pairs).fill(['down','up']).flat())
      }
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  server.close()
}
