// R10 local-only acceptance of reviewed sites and the reviewed desk. Run from workshop.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {once} from 'node:events'
import {chromium} from 'playwright'
import {preview} from '../tools/serve.mjs'
import {drive,recorder} from '../tools/replay-browser.ts'
import {approvalRoot,loadApproval} from '../tools/approval.ts'
import {startDesk} from '../workbench/server.ts'
import {file,tree,sha,json} from '../workbench/catalog/manifest.ts'

const [id,switchId,singleId,run,seal,receipt]=process.argv.slice(2)
assert(receipt,'r10-browser.mjs <id> <switch-id> <single-id> <run> <seal> <receipt>')
mkdirSync('evidence',{recursive:true})
const out=mkdtempSync('evidence/r10-browser-')
console.log(out)
const result={sites:[],verified:[],errors:[],ok:false}
const active=[]
const browser=await chromium.launch({channel:'msedge'})
async function verify(origin,root,prefix='/'){
  for(const [name,bytes] of tree(root)){
    const response=await fetch(origin+(name==='index.html'?prefix:'/'+name))
    assert.equal(response.status,200,name)
    assert.equal(sha(Buffer.from(await response.arrayBuffer())),sha(bytes),name)
  }
  result.verified.push(root)
}
async function checkSite(token){
  const a=loadApproval(token),site=resolve(approvalRoot(token),'site')
  const server=preview(site)
  active.push(server)
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  await verify(origin,site)
  for(const path of ['/api/state','/diagnose/','/levels/L01/6/solution.json','/levels/L01/6/preview.webp','/levels/L01/5/level.json'])
    assert.equal((await fetch(origin+path)).status,404)
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>result.errors.push(String(e)))
  const routes=a.members.map(m=>'?id='+m.id+'&v='+m.revision)
  const ready=async key=>{
    await page.waitForSelector('canvas[data-ready]')
    assert.equal(await page.evaluate(()=>typeof window.observe),'undefined')
    assert.deepEqual(await page.locator('nav a').evaluateAll(links=>links.map(a=>a.search)),routes)
    assert.equal(await page.locator('nav .active').getAttribute('href'),routes[a.members.findIndex(m=>m.key===key)])
  }
  await page.goto(origin+'/')
  await ready(a.defaultKey)
  for(const [i,m] of a.members.entries()){
    if(m.key!==a.defaultKey||i>0){
      await page.locator('nav a').nth(i).click()
      await page.waitForURL(origin+'/'+routes[i])
      await ready(m.key)
    }
  }
  await page.reload()
  await ready(a.members.at(-1).key)
  await page.screenshot({path:out+'/'+token.slice(0,10)+'.png'})
  result.sites.push({token,routes})
  return async()=>{
    await page.goto(origin+'/'+routes[0])
    await ready(a.members[0].key)
    await page.close()
  }
}
try{
  const prior=await checkSite(id)
  await (await checkSite(switchId))()
  await (await checkSite(singleId))()
  await prior()
  const a=loadApproval(id)
  const desk=await startDesk({home:resolve(out,'desk'),port:0,mode:'演练',approved:id,runs:[run],seal,qa:[receipt]})
  active.push(desk)
  const state=await (await fetch(desk.origin+'/api/state')).json()
  for(const item of state.entries){
    assert.equal(item.status,'待验收')
    assert.equal(item.author.at(-1).result,'通过',JSON.stringify(item.author.at(-1)?.summary))
    assert.equal(item.independent.at(-1).result,'通过',item.independent.at(-1)?.summary)
  }
  const first=a.members[0],query='?id='+first.id+'&v='+first.revision+'&nav=1'
  await verify(desk.origin,resolve(approvalRoot(id),'site'),'/'+query)
  await verify(desk.origin,resolve(approvalRoot(id),'observe'),'/diagnose/'+query)
  const p=await browser.newPage({viewport:{width:1280,height:820}})
  p.on('pageerror',e=>result.errors.push(String(e)))
  await p.goto(desk.origin+'/desk/')
  await p.frameLocator('iframe').locator('canvas[data-ready]').waitFor()
  await p.getByTestId('reports').click()
  await p.locator('details.case summary').first().click()
  await p.screenshot({path:out+'/report.png',fullPage:true})
  const p2=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  await p2.goto(desk.origin+'/diagnose/'+query)
  await p2.waitForSelector('canvas[data-ready]')
  const dir=resolve(approvalRoot(id),'production/levels',first.id,String(first.revision))
  const doc=json(file(resolve(dir,'solution.json')))
  await drive(p2,true,{...doc,kind:'solution',observeMs:0},0,recorder(p2,json(file(resolve(dir,'level.json')))))
  await p2.locator('#next').click()
  await p2.waitForSelector('canvas[data-ready]')
  assert.equal(new URL(p2.url()).searchParams.get('id'),a.members[1].id)
  assert.deepEqual(result.errors,[])
  result.ok=true
  console.log(result.sites.length,'sites,',result.verified.length,'HTTP byte checks, old link, refresh, next and reports OK')
}finally{
  writeFileSync(out+'/results.json',JSON.stringify(result,null,2))
  await browser.close()
  for(const item of active)item.close()
}
