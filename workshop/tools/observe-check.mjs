// A08. Browser input is the only control channel. Reading the condition tree
// here checks the diagnostics UI contract and does not count as T01 evidence.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {relative,sep} from 'node:path'
import {chromium} from 'playwright'
import {preview} from './serve.mjs'

const [release='dist',observe='dist-test']=process.argv.slice(2)
mkdirSync('evidence',{recursive:true})
const dir=mkdtempSync('evidence/a08-')
console.log(dir)
const record={builds:{},files:{},requests:[],errors:[],checks:[],command:process.argv.slice(1)}
let browser,page,server
const read=()=>page.evaluate(()=>window.observe())
const shot=name=>page.screenshot({path:dir+'/'+name+'.png'})
const save=(name,data)=>writeFileSync(dir+'/'+name+'.json',JSON.stringify(data,null,2))
async function serve(path){
  if(server)server.close()
  server=preview(path)
  await once(server,'listening')
}
async function load(name,id,revision){
  const origin='http://127.0.0.1:'+server.address().port
  await page?.close()
  page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'})
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>record.errors.push(e.message))
  page.on('request',request=>{
    const url=new URL(request.url())
    const path=url.pathname
    record.requests.push({name,id,revision,path})
    if(url.origin!==origin||!(path==='/'||path==='/navigation.json'||path==='/levels/'+id+'/'+revision+'/level.json'||
      path==='/levels/'+id+'/'+revision+'/art.json'||/^\/assets\/[\w.-]+\.(js|css)$/.test(path)||
      /^\/models\/[0-9a-f]{64}\.glb$/.test(path)))record.errors.push('Unexpected request '+path)
  })
  page.on('response',r=>{if(!r.ok())record.errors.push(r.status()+' '+r.url())})
  await page.goto(origin+'/?id='+id+'&v='+revision)
  await page.waitForSelector('canvas[data-ready]')
}
try{
  for(const [name,path] of Object.entries({release,observe})){
    record.builds[name]=execFileSync(process.execPath,['tools/hash.mjs',path,dir+'/'+name+'.tsv'],
      {encoding:'utf8',env:{...process.env,CHECK:'0'}}).split(' ')[0]
    const files=record.files[name]=readdirSync(path,{recursive:true,withFileTypes:true}).filter(f=>f.isFile())
      .map(f=>relative(path,f.parentPath+'/'+f.name).split(sep).join('/'))
    const contents=files.map(file=>{
      assert(file==='index.html'||/^assets\/[\w-]+\.(js|css)$/.test(file),file)
      const content=readFileSync(path+'/'+file,'utf8')
      const forbidden=content.match(/(solution|acceptance)\.json|replay-browser|case-\d+\.frames|playwright/)
      assert(!forbidden,name+'/'+file+' contains '+forbidden?.[0])
      return content
    }).join('\n')
    for(const marker of ['physics-overlay','stepsPerFrame','p95Ms','observe:','单步'])
      assert.equal(contents.includes(marker),name==='observe',name+' '+marker)
  }
  record.checks.push('static')
  browser=await chromium.launch({channel:'msedge'})
  record.browser=browser.version()
  await serve(release)
  for(const id of ['L01','L02','L03','interaction']){
    await load('release',id,id==='interaction'?3:4)
    await page.click('#pause')
    assert.equal(await page.evaluate(()=>'observe' in window),false)
    assert.equal(await page.locator('#step,#physics-overlay').count(),0)
    await page.click('#action')
  }
  // The four release scenarios exercise both runtime entries. Catch unused
  // test scripts copied into the bundle even if no page requests them.
  for(const file of record.files.release){
    const path=file==='index.html'?'/':'/'+file
    assert(record.requests.some(r=>r.name==='release'&&r.path===path),'Unused release file '+file)
  }
  record.checks.push('release')
  await serve(observe)
  await load('observe','L01',4)
  await page.waitForFunction(()=>window.observe().diagnostics.performance.intervalsMs.length>=5)
  const state=await read()
  const {performance:perf,blockers}=state.diagnostics
  assert(perf.meanFps>0&&perf.readyMs>0&&perf.p95Ms>0)
  assert.equal(perf.intervalsMs.length,perf.stepsPerFrame.length)
  assert(perf.stepsPerFrame.every(n=>Number.isInteger(n)&&n>=0))
  const issue=blockers.find(b=>b.type==='at'&&b.ids.includes('book-red'))
  assert(issue?.path.startsWith('/winCondition/')&&issue.actual>issue.expected)
  const frame=state.frames.at(-1)
  const book=frame.objects.find(o=>o.id==='book-red')
  assert(book.colliders[0].enabled&&state.visible[book.id])
  assert(Math.abs(Math.hypot(...book.position.map((v,i)=>v-issue.anchor[i]))-issue.actual)<1e-5)
  const contact=state.frames.flatMap(f=>f.contacts).find(c=>[c.from,c.to].includes(book.id))
  assert(contact?.normal.length===3&&contact.point.length===3&&Number.isFinite(contact.gap))
  const [x,y]=state.screen[book.id]
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.waitForFunction(()=>window.observe().gesture==='carry')
  const held=await read()
  assert.equal(held.grab.id,book.id)
  assert(held.input.some(e=>e.hitId===book.id&&e.type==='pointerdown'))
  await shot('carry')
  await page.mouse.up()
  record.held={issue,contact,screen:[x,y],grab:held.grab,gesture:held.gesture,performance:perf}
  record.checks.push('observation')

  await load('observe','lab',1)
  await page.waitForFunction(()=>window.observe().tick>=90)
  const lab=await read()
  const zone=lab.diagnostics.blockers.find(b=>b.type==='countInZone')
  assert.deepEqual(zone.countedIds,['orb'])
  assert.equal(zone.actual,1)
  assert.equal(zone.expected.value,0)
  const [u,v]=lab.screen.orb
  await page.mouse.move(u,v)
  await page.mouse.down()
  await page.mouse.move(u+2.6*lab.width,v,{steps:20})
  await page.mouse.up()
  await page.waitForFunction(()=>window.observe().frames.at(-1).elapsed>0)
  await page.click('#pause')
  const start=await read()
  assert(start.paused&&start.detail.actual>0&&start.detail.actual<start.detail.expected)
  await page.waitForTimeout(2050)
  const end=await read()
  assert.equal(end.tick,start.tick)
  assert.deepEqual(end.detail,start.detail)
  assert.deepEqual(end.diagnostics.performance,start.diagnostics.performance)
  await page.click('#step')
  const single=await read()
  assert.equal(single.tick,start.tick+1)
  assert.equal(single.detail.actual,start.detail.actual+1)
  assert.deepEqual(single.diagnostics.performance,start.diagnostics.performance)
  await page.click('#action')
  await page.waitForFunction(()=>window.observe().tick>window.observe().pauses.at(-1).tick)
  const resumed=await read()
  const resumeAt=resumed.pauses.at(-1)
  const physicsMs=(resumed.tick-resumeAt.tick)*resumed.dt*1000
  assert(!resumed.paused&&physicsMs<=resumed.frames.at(-1).time-resumeAt.time+20)
  record.pause=[start,end,single,resumed].map(s=>({tick:s.tick,elapsed:s.detail.actual,paused:s.paused}))
  record.checks.push('pause-step-resume')
  assert.deepEqual(record.errors,[])
  console.log(record.checks,record.pause)
}catch(error){
  record.failure=String(error)
  if(page&&!page.isClosed()){
    await shot('failure').catch(()=>{})
    await read().then(s=>save('failure',s)).catch(()=>{})
  }
  throw error
}finally{
  save('results',record)
  await browser?.close()
  server?.close()
}
