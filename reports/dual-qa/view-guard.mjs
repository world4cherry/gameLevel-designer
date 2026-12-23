// Black-box stale sample experiment. Load the verifier from a pinned
// workshop, and change only real browser viewport size after sampling.
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [dir]=process.argv.slice(2)
const plan=JSON.parse(readFileSync(dir+'/plan.json'))
const from=p=>import(pathToFileURL(resolve(p)))
const {chromium}=createRequire(resolve('package.json'))('playwright')
const {execute,viewport}=await from('qa/ct-drive.mjs')
const {browserReady,preview}=await from('tools/serve.mjs')
const server=preview(plan.source.build,0,undefined,undefined,plan.nav)
await browserReady(server)
const browser=await chromium.launch({channel:'msedge'})
try{
  assert.equal(browser.version(),plan.browser)
  for(const mode of ['mouse','touch'])for(const changed of [true,false]){
    const job=plan.jobs.find(j=>j.key==='L03@6'&&j.mode===mode&&j.group==='normal-1'&&j.variant==='C')
    const touch=mode==='touch',size=viewport(mode)
    const page=await browser.newPage({hasTouch:touch,isMobile:touch,viewport:size,serviceWorkers:'block'})
    try{
      await page.goto('http://127.0.0.1:'+server.address().port+'/?id=L03&v=6')
      await page.waitForSelector('canvas[data-ready]')
      const trace={frames:[],input:[],draws:[],commands:[],dispatch:[],waits:[],errors:[]}
      let sampled=false
      const proxy=new Proxy(page,{get(target,k){
        if(k==='evaluate')return async(...args)=>{
          const result=await page.evaluate(...args)
          if(!sampled&&result?.screen&&result?.projection&&result?.seq){
            sampled=true
            if(changed){
              await page.setViewportSize({...size,width:size.width+40})
              await page.waitForFunction(w=>window.innerWidth===w,size.width+40)
            }
          }
          return result
        }
        return typeof target[k]==='function'?target[k].bind(target):target[k]
      }})
      let error=''
      try{await execute(proxy,job,trace)}catch(e){error=e.message}
      assert(sampled)
      const received=await page.evaluate(()=>window.observe(-2).raw.received)
      if(changed){
        assert.match(error,/E_CT_STALE_(SESSION|VIEW|POINT)/)
        assert.equal(trace.dispatch.length,0)
        assert.equal(received,0)
      }else{
        assert.equal(error,'')
        assert.equal(received,4)
        assert.equal(trace.last.tick,46)
        assert(trace.last.finished)
      }
      console.log(JSON.stringify({mode,changed,received,issued:trace.dispatch.length,error:error.split('\n')[0]}))
    }finally{await page.close()}
  }
}finally{server.close();await browser.close()}
