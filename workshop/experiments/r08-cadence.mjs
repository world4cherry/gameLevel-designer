// Independent scheduling observations. Never counted as an acceptance run.
import {chromium} from 'playwright'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {preview,browserReady} from '../tools/serve.mjs'
import {drive,recorder} from '../tools/replay-browser.ts'
const solution=JSON.parse(readFileSync('../production/levels/L03/6/solution.json'))
const out=mkdtempSync('evidence/r08-cadence-')
console.log(out)
const server=preview('dist-test')
await browserReady(server)
const browser=await chromium.launch({channel:'msedge'})
try{
  for(const rate of [1,1.5])for(const offset of [0,4]){
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const client=await page.context().newCDPSession(page)
    await client.send('Emulation.setCPUThrottlingRate',{rate})
    const log=recorder(page)
    let failure
    try{
      await page.goto('http://127.0.0.1:'+server.address().port+'/?id=L03&v=6')
      await page.waitForSelector('canvas[data-ready]')
      await drive(page,true,{...solution,kind:'solution',observeMs:0},offset,log)
    }catch(e){failure=String(e);process.exitCode=1}
    await log.capture(true)
    const file=out+'/'+rate+'-'+offset+'.json'
    writeFileSync(file,JSON.stringify({rate,offset,failure,browser:browser.version(),timing:log.timing,trace:log.state}))
    const t=log.timing[0]
    console.log(rate,offset,t?.sample.tick,t?.receivedTick,t?.sample.reason,failure??'OK')
    await page.close()
  }
}finally{
  await browser.close()
  server.close()
}
