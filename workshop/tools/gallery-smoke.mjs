import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'msedge'}),dir='evidence/art-'+Date.now();mkdirSync(dir,{recursive:true});console.log(dir)
const results=[]
try{for(const v of process.argv.slice(2)){
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 const result={v,browser:browser.version(),errors:[],requests:[]};results.push(result)
 page.on('response',r=>result.requests.push([r.url(),r.status()])).on('pageerror',e=>result.errors.push(e.message)).on('console',m=>{if(m.type()==='error')result.errors.push(m.text().slice(0,180))})
 try{
 await page.goto('http://127.0.0.1:4183/?id=gallery&v='+v);await page.waitForSelector('canvas[data-ready],dialog[open]',{timeout:12000});await page.waitForTimeout(1550)
 await page.screenshot({path:`${dir}/${v}.png`});const status=await page.locator('#status').innerText();result.title=await page.title();result.models=await page.locator('canvas').getAttribute('data-models');assert(result.models,await page.locator('dialog').textContent());assert.match(status,/1 \/ 1/);assert.equal(await page.evaluate(()=>typeof window.observe),'undefined')
 const cdp=await page.context().newCDPSession(page)
 const send=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:418,id:1}]})
 await send('touchStart',195);for(let i=1;i<=10;i++){await page.waitForTimeout(52);await send('touchMove',195+10.1*i)}
 await page.waitForTimeout(1000);assert.equal(await page.locator('dialog[open]').count(),0);assert.match(await page.locator('#status').innerText(),/松开/)
 await send('touchEnd');await page.waitForSelector('dialog[open]',{timeout:4000});assert.match(await page.locator('h2').innerText(),/挑战成功/)
 assert.deepEqual(result.errors,[]);assert(!result.requests.some(([url,status])=>status!==200||/solution|acceptance/.test(url)));console.log('OK',result.title,result.models)
 }catch(e){console.log('FAILED',v,e.message,result.errors);result.failure=String(e);process.exitCode=1}
 await page.close();writeFileSync(dir+'/results.json',JSON.stringify(results,null,2))
}}finally{await browser.close()}
