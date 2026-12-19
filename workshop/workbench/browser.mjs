// Browser-level A09 exercises. Always use a new rehearsal library.
import {chromium} from 'playwright'
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {startDesk} from './server.ts'
import {inspectCheck} from './inspect/browser.mjs'
import {shareHost} from './share/host.ts'

mkdirSync('evidence',{recursive:true})
const out=mkdtempSync('evidence/desk-browser-')
console.log(out)
const runs=process.argv.slice(2)
const drafts=['.cache/m1-review/levels','.cache/m1-yard/levels'].filter(v=>existsSync(v))
const settings={home:resolve(out,'test-home'),mode:'演练',runs,drafts,qa:[],port:0}
const desk=await startDesk(settings)
const evidence={errors:[],checks:[],rounds:[]}
let browser,page,site
const mark=name=>{evidence.checks.push(name);console.log(name)}
const shot=name=>page.screenshot({path:out+'/'+name+'.png',fullPage:true})
const t=id=>page.getByTestId(id)
const game=()=>page.frameLocator('iframe')
const ready=async key=>{
  await page.waitForFunction(key=>{
    const frame=document.querySelector('iframe')
    return frame?.contentDocument?.querySelector('canvas[data-ready]')&&
      new URLSearchParams(location.search).get('key')===key&&
      !document.querySelector('.loading')
  },key)
  await page.waitForTimeout(150)
}
const choose=async key=>{await t('level-'+key).click();await ready(key)}
const rehearse=async (key,id='rehearse')=>{
  await t('demo').click()
  await t(id).click()
  await ready(key)
}
const save=()=>writeFileSync(out+'/results.json',JSON.stringify(evidence,null,2))
async function reset(key){
  const before=await t('player').elementHandle()
  try{
    await t('reset').click()
    await before.waitForElementState('hidden')
  }finally{await before.dispose()}
  await ready(key)
}
async function decision(sign){
  await t(sign?'sign':'return').click()
  const fill=(name,value)=>page.locator('[name="'+name+'"]').fill(value)
  await fill('operator','演练人员')
  await fill('comment','演练意见 <中文> & 复验')
  if(sign)await page.locator('[name="confirmed"]').check()
  else for(const field of ['steps','expected','actual'])await fill(field,'样例内容 '+field)
  await t('submit-decision').click()
  await page.locator('.locked').waitFor()
}
async function exportRecord(id){
  if(id==='export-previous')await t(id).locator('xpath=ancestor::details[1]/summary').click()
  const [download]=await Promise.all([page.waitForEvent('download'),t(id).click()])
  const data=JSON.parse(readFileSync(await download.path(),'utf8'))
  assert.equal(data.mode,'演练')
  assert.equal(data.record.comment,'演练意见 <中文> & 复验')
  return data.record
}
async function device(hasTouch){
  const p=await browser.newPage({viewport:{width:1460,height:900},hasTouch})
  p.setDefaultTimeout(15000)
  p.on('pageerror',e=>evidence.errors.push(String(e)))
  await p.goto(desk.origin+'/desk/')
  page=p
  await ready('L01@6')
}
async function settleAndReset(touch){
  await t('diagnose').click()
  await ready('L01@6')
  await page.getByLabel('目录分组').selectOption('lab')
  await choose('lab@1')
  await page.waitForFunction(()=>document.querySelector('iframe').contentWindow.observe(-2).tick>=90)
  const {x,y,dx}=await t('player').evaluate(f=>{
    const s=f.contentWindow.observe(-2),r=f.getBoundingClientRect(),scale=r.width/f.contentWindow.innerWidth
    const [u,v]=s.screen.orb
    return {x:r.left+u*scale,y:r.top+v*scale,dx:2.6*s.width*scale}
  })
  const cdp=await page.context().newCDPSession(page)
  const point=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p==null?[]:[{x:p,y,id:1}]})
  if(touch)await point('touchStart',x)
  else{await page.mouse.move(x,y);await page.mouse.down()}
  for(let i=1;i<=12;i++){
    const px=x+dx*i/12
    if(touch)await point('touchMove',px)
    else await page.mouse.move(px,y)
    await page.waitForTimeout(25)
  }
  if(touch)await point('touchEnd')
  else await page.mouse.up()
  await game().locator('dialog[open] h2').filter({hasText:'挑战成功'}).waitFor()
  await reset('lab@1')
  assert.equal(await game().locator('dialog[open]').count(),0)
  await page.getByLabel('目录分组').selectOption('current')
  await choose('L01@6')
  await t('play').click()
  await ready('L01@6')
  mark('settle-reset-'+(touch?'touch':'mouse'))
}
async function delayedResponse(touch=false){
  const slow='**/levels/L03/6/level.json'
  let observed,release
  const received=new Promise(r=>observed=r),gate=new Promise(r=>release=r)
  await page.route(slow,async route=>{observed();await gate;await route.continue().catch(()=>{})},{times:1})
  try{
    if(touch)await t('level-L03@6').tap()
    else await t('level-L03@6').click()
    await Promise.race([received,page.waitForTimeout(5000).then(()=>{throw Error('未收到延迟请求')})])
    if(touch){await t('level-L01@6').tap();await ready('L01@6')}
    else await choose('L01@6')
  }finally{release()}
  await page.waitForTimeout(400)
  await ready('L01@6')
  assert.match(await t('title').innerText(),/整理书桌/)
  mark(touch?'delayed-response-touch':'delayed-response-mouse')
}
async function inputProbe(){
  // Use the observed projection only to measure iframe input mapping.
  const cdp=await page.context().newCDPSession(page)
  const project=()=>t('player').evaluate(frame=>{
    const win=frame.contentWindow,s=win.observe(-2),rect=frame.getBoundingClientRect()
    const [x,y]=s.screen['book-red']
    return {x:rect.left+x*rect.width/win.innerWidth,y:rect.top+y*rect.height/win.innerHeight,
      scale:rect.width/win.innerWidth,gesture:s.gesture,position:s.frames[0].objects.find(o=>o.id==='book-red').position}
  })
  const point=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,
    touchPoints:x==null?[]:[{x,y,id:1}]})
  const samples=[]
  page.once('dialog',d=>d.dismiss())
  await t('viewport').selectOption('3')
  assert.equal(await t('viewport').inputValue(),'0')
  page.on('dialog',d=>d.accept())
  await t('diagnose').click()
  await ready('L01@6')
  for(const i of [0,1,2,3]){
    if(i)await t('viewport').selectOption(String(i))
    await ready('L01@6')
    const before=await project()
    await point('touchStart',before.x,before.y)
    for(let n=1;n<=8;n++){
      await point('touchMove',before.x-4*n*before.scale,before.y-2*n*before.scale)
      await page.waitForTimeout(35)
    }
    const after=await project()
    await point('touchCancel')
    await page.waitForTimeout(140)
    assert.equal(after.gesture,'push')
    assert.notDeepEqual(after.position,before.position)
    assert.equal((await project()).gesture,'idle')
    const retry=await project()
    await point('touchStart',retry.x,retry.y)
    await point('touchMove',retry.x+22,retry.y+6)
    assert.equal((await project()).gesture,'push')
    if(i===3){
      await reset('L01@6')
      await point('touchEnd')
    }else await point('touchEnd')
    await page.waitForTimeout(100)
    assert.equal((await project()).gesture,'idle')
    samples.push({i,before,after})
  }
  evidence.touch=samples
  await t('viewport').selectOption('0')
  await ready('L01@6')
  await t('play').click()
  await ready('L01@6')
}
try{
  browser=await chromium.launch({channel:'msedge'})
  await device(false)
  const state=desk.db.state()
  assert.deepEqual(state.rehearsal,{candidate:6,baseline:4,selected:6})
  assert.deepEqual(state.entries.filter(e=>e.group==='current').map(e=>e.key).sort(),['L01@6','L02@6','L03@6'])
  assert.equal(state.entries.filter(e=>e.group==='history'&&e.readonly).length,12)
  assert.equal(new Set(state.entries.map(e=>e.key)).size,state.entries.length)
  assert.equal(await page.locator('.catalog img').count(),3)
  assert.ok(await page.locator('.catalog img').evaluateAll(imgs=>imgs.every(img=>img.naturalWidth>0)))
  await shot('dashboard')
  mark('catalog')
  // Simulate a clipboard prompt which completes after switching levels.
  await page.route('**/api/share',route=>route.fulfill({json:{url:'http://127.0.0.1/?id=L01&v=6'}}))
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:()=>new Promise((_,reject)=>{window.rejectCopy=reject})
    }})
  })
  await t('share').click()
  await page.waitForFunction(()=>typeof window.rejectCopy==='function')
  await choose('L02@6')
  await page.evaluate(()=>{
    window.rejectCopy(Error('permission denied'))
    delete window.rejectCopy
    delete navigator.clipboard
  })
  await page.waitForFunction(()=>!document.querySelector('[data-testid=share]').disabled)
  assert.equal(await page.getByLabel('试玩链接',{exact:true}).count(),0)
  await page.unroute('**/api/share')
  await choose('L01@6')
  mark('stale-clipboard')
  const inspector=await inspectCheck(page,out)
  evidence.maxMs=inspector.maxMs
  mark('diagnostics')
  page.on('dialog',d=>d.accept())
  await ready('L01@6')
  for(const [i,w,h] of [[1,360,800],[2,430,932],[3,1280,720],[0,390,844]]){
    await t('viewport').selectOption(String(i))
    await ready('L01@6')
    assert.deepEqual(await t('player').evaluate(f=>[f.contentWindow.innerWidth,f.contentWindow.innerHeight]),[w,h])
    await game().locator('#pause').click()
    await game().locator('dialog[open]').waitFor()
    await game().locator('#action').click()
    await shot('viewport-'+w)
  }
  await game().locator('nav a').nth(1).click()
  await ready('L02@6')
  await page.goBack()
  await ready('L01@6')
  await delayedResponse()
  await settleAndReset(false)
  mark('viewports-navigation')
  if(runs.length){
    await t('reports').click()
    await page.locator('details.case summary').first().click()
    const href=await page.locator('.case a').first().getAttribute('href')
    assert.equal((await page.request.get(desk.origin+href)).headers()['content-type'],'image/png')
    await shot('report')
    mark('report')
  }
  await rehearse('L01@4')
  await decision(false)
  await page.reload()
  await ready('L01@4')
  const returned=await exportRecord('export')
  assert.equal(returned.action,'退回')
  await rehearse('L01@6')
  await t('versions').click()
  await page.getByLabel('对比版本').selectOption('L01@4')
  await page.locator('.panel .change').first().waitFor({state:'attached'})
  await shot('changes')
  await t('overview').click()
  await decision(true)
  const signed=await exportRecord('export')
  assert.equal(signed.previous,returned.batch)
  assert.equal(signed.action,'签收')
  await rehearse('L01@6','fresh')
  assert.deepEqual(await exportRecord('export-previous'),signed)
  const popup=page.waitForEvent('popup')
  await page.locator('a[href^="/api/archive"]').first().click()
  const old=await popup
  await old.locator('canvas[data-ready]').waitFor()
  assert.match(old.url(),/id=L01&v=6/)
  assert.notEqual(new URL(old.url()).origin,desk.origin)
  await old.close()
  mark('rehearsal-return-sign-export')
  const cdp=await page.context().newCDPSession(page)
  for(let i=0;i<20;i++){
    const key='L0'+[2,3,1,3,1][i%5]+'@6'
    await choose(key)
    await reset(key)
    await cdp.send('HeapProfiler.collectGarbage')
    const counters=await cdp.send('Memory.getDOMCounters')
    assert.equal(page.frames().length,2)
    assert.equal(await game().locator('canvas[data-ready]').count(),1)
    assert.equal(await game().locator('dialog[open]').count(),0)
    evidence.rounds.push({key,...counters})
    save()
  }
  const listeners=evidence.rounds.filter(r=>r.key==='L01@6').map(r=>r.jsEventListeners)
  assert.ok(listeners.at(-1)<=Math.max(...listeners.slice(0,3)) &&
    Math.max(...listeners)-Math.min(...listeners)<=5,JSON.stringify(listeners))
  mark('20-rounds')
  await rehearse('L01@4')
  await decision(false)
  await page.reload()
  await ready('L01@4')
  const secondReturn=await exportRecord('export')
  await rehearse('L01@6')
  await t('versions').click()
  await page.locator('.panel .change').first().waitFor({state:'attached'})
  await t('overview').click()
  await decision(true)
  assert.equal((await exportRecord('export')).previous,secondReturn.batch)
  mark('rehearsal-after-20')
  if(drafts.length){
    await page.getByLabel('目录分组').selectOption('draft')
    assert.equal(await t('level-L02@6').count(),0)
    await choose('L02@5')
    assert.equal(await t('sign').count(),0)
    await shot('draft-5')
    mark('draft-isolation')
  }
  await page.close()
  await device(true)
  await delayedResponse(true)
  await inputProbe()
  await settleAndReset(true)
  await game().locator('nav a').nth(1).tap()
  await ready('L02@6')
  await game().locator('#pause').tap()
  await game().locator('#action').tap()
  await reset('L02@6')
  await page.setViewportSize({width:390,height:844})
  await shot('narrow')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  mark('touch')
  // Deliberately local. This never counts as proof of access from a second device.
  site=await shareHost(desk.c,'127.0.0.1',0)
  await assert.rejects(site.urlFor('L01@6'))
  await page.goto(site.origin+'/play/'+desk.c.siteHash+'/?id=L01&v=6')
  await page.locator('canvas[data-ready]').waitFor()
  assert.equal(await page.evaluate(()=>typeof window.observe),'undefined')
  await page.locator('nav a').nth(1).tap()
  await page.reload()
  await page.locator('canvas[data-ready]').waitFor()
  for(const route of ['/api/state','/desk/','/diagnose/','/levels/L01/6/solution.json','/levels/L01/4/level.json','/levels/L01/5/level.json'])
    assert.equal((await page.request.get(site.origin+route)).status(),404)
  mark('share-loopback-only')
  assert.deepEqual(evidence.errors,[])
}catch(e){
  evidence.failure=String(e.stack)
  await shot('failure').catch(()=>{})
  throw e
}finally{
  save()
  desk.close()
  site?.server.close()
  await browser?.close()
}
