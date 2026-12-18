import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
const dir=`evidence/browser-${Date.now()}`;mkdirSync(dir,{recursive:true});console.log(dir)
const data=[],base='http://127.0.0.1:4173/',test='http://127.0.0.1:4174/'
const ready=p=>p.waitForSelector('canvas[data-ready]',{timeout:12000})
for(const [i,width,height] of [[1,390,844],[2,390,844],[3,390,844],[4,360,800],[5,430,932],[6,1280,720]]){
 const browser=await chromium.launch({channel:'msedge'})
 const p=await browser.newPage({viewport:{width,height},isMobile:i!==6,hasTouch:i!==6,serviceWorkers:'block'})
 const errors=[];p.on('pageerror',e=>errors.push(String(e)))
 const c=await p.context().newCDPSession(p)
 const record={i,width,height,version:browser.version(),errors};data.push(record)
 try{
  await c.send('Network.enable');await c.send('Network.setCacheDisabled',{cacheDisabled:true});await c.send('Network.clearBrowserCache')
  await c.send('Storage.clearDataForOrigin',{origin:base,storageTypes:'all'})
  const net=[];c.on('Network.responseReceived',({response:r})=>net.push([r.url,r.status,r.fromDiskCache,r.fromServiceWorker]))
  if(i<=3)await c.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:1250000,uploadThroughput:1250000})
  await p.goto(base);await ready(p)
  record.ms=await p.evaluate(()=>performance.getEntriesByName('interactive')[0].startTime)
  assert.equal(await p.evaluate(()=>typeof window.observe),'undefined');record.net=net.slice()
  if(i!==6)await p.tap('#pause');else await p.click('#pause')
  await p.waitForSelector('dialog[open]');record.responsive=true;await p.click('#action');await p.waitForTimeout(1500);await p.screenshot({path:`${dir}/${i}.png`})
  console.log(width,record.ms,'ms responsive');assert.deepEqual(errors,[])
  if(i!==6)continue
  await p.goto(test);await ready(p);await p.waitForTimeout(1200)
  const snapshot=()=>p.evaluate(()=>window.observe().frames.at(-1))
  const sample=()=>p.evaluate(()=>({tick:window.observe().frames.at(-1).tick,ms:performance.now()}))
  const a=await sample();await p.waitForTimeout(2000);const b=await sample();record.clock={a,b,hz:(b.tick-a.tick)*1000/(b.ms-a.ms)};assert(record.clock.hz>0&&record.clock.hz<62,'fixed step ran faster than real time')
  await p.click('#pause');const before=await snapshot();await p.waitForTimeout(2050);assert.deepEqual(await snapshot(),before)
  await p.click('#action');await p.waitForTimeout(200);const after=await snapshot();assert(after.tick>before.tick);assert(Math.abs(after.objects[1].position[1]-.6)<.01);record.pause={before,after}
  const origin=await p.evaluate(()=>performance.timeOrigin)
  await p.click('#reset');await ready(p);assert.equal((await snapshot()).objects.length,2)
  await p.click('a:nth-child(2)');await ready(p);assert.equal((await snapshot()).objects.length,3)
  await p.click('a:first-child');await ready(p);assert.equal((await snapshot()).objects.length,2);record.switch='ok';assert.deepEqual(errors,[])
  assert.equal(await p.evaluate(()=>performance.timeOrigin),origin)
  for(const mode of ['missing','webgl','wasm']){
   const q=await browser.newPage();q.on('pageerror',e=>errors.push(String(e)))
   if(mode==='webgl')await q.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null})
   if(mode==='wasm')await q.addInitScript(()=>{WebAssembly.instantiate=async()=>{throw Error('simulated WASM failure')}})
   await q.goto(base+(mode==='missing'?'?id=missing&v=1':''))
   await q.waitForSelector('dialog[open]',{timeout:5000});record[mode]=await q.locator('dialog').innerText();assert.match(record[mode],/重试/);assert.equal(await q.locator('canvas[data-ready]').count(),0);await q.screenshot({path:`${dir}/${mode}.png`});await q.close()
  }
  assert.deepEqual(errors,[]);console.log('pause reset switch errors verified')
 }catch(e){record.failure=String(e);console.error(e);process.exitCode=1;await p.screenshot({path:`${dir}/fail-${i}.png`}).catch(()=>{})}
 finally{writeFileSync(dir+'/results.json',JSON.stringify(data,null,2));await browser.close()}
}
