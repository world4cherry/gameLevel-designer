// AT18. Start only after at18-unpack.py. Never use a live user or author directory.
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {cpSync,existsSync,mkdirSync,readdirSync,writeFileSync} from 'node:fs'
import {resolve,join,relative,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {file,json,sha} from '../workbench/catalog/manifest.ts'
import {startDesk} from '../workbench/server.ts'
import {shareHost} from '../workbench/share/host.ts'
import {browserReady,preview as host} from '../tools/serve.mjs'

assert([3,6].includes(process.argv.length),
  'node --import tsx experiments/at18-browser.mjs <unpack-dir> [evidence/suite-... <ct-summary> <sha256>]')
const [, ,folder,run,ctSummary,ctSha256]=process.argv
const out=resolve(folder),kit=join(out,'kit'),log=join(out,'browser')
const read=p=>json(file(p))
const data=read(join(out,'unpack.json'))
const put=(name,value)=>writeFileSync(join(log,name+'.json'),JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const report={zip:data.zip,commands:[],checks:{},opened:[],ok:false}
function verifyKit(){
  const inventory=file(join(kit,'CONTENTS.sha256'))
  assert.equal(sha(inventory),data.contents)
  const names=new Set(['CONTENTS.sha256'])
  for(const line of inventory.toString().trimEnd().split('\n')){
    const [,hash,name]=/^([0-9a-f]{64})  (.+)$/.exec(line)
    assert(!names.has(name))
    names.add(name)
    assert.equal(sha(file(join(kit,name))),hash,name)
  }
  assert.equal(names.size,data.files)
  for(const entry of readdirSync(kit,{recursive:true,withFileTypes:true})){
    if(entry.isDirectory())continue
    const name=relative(kit,join(entry.parentPath,entry.name)).split(sep).join('/')
    assert(entry.isFile()&&names.has(name),name)
  }
}
verifyKit()
for(const [root,files] of Object.entries(data.main)){
  const rows=readdirSync(root,{recursive:true,withFileTypes:true}).filter(e=>!e.isDirectory())
  assert.equal(rows.length,Object.keys(files).length)
  for(const e of rows){
    const path=join(e.parentPath,e.name)
    assert.equal(sha(file(path)),files[relative(root,path).split(sep).join('/')],path)
  }
}
mkdirSync(log)
const env={...process.env,NODE_PATH:'',NODE_OPTIONS:''}
const {chromium}=await import(pathToFileURL(join(kit,'node_modules/playwright/index.mjs')))
const {preview}=await import(pathToFileURL(join(kit,'tools/play.mjs')))
function invoke(args,error){
  const r=spawnSync(process.execPath,args,{cwd:kit,env,encoding:'utf8',timeout:600000,maxBuffer:32*1024*1024,windowsHide:true})
  const index=report.commands.length+1
  put('call-'+index,{args,status:r.status,stdout:r.stdout,stderr:r.stderr,error:r.error?.message})
  report.commands.push({index,args,exit:r.status,expected:error})
  console.log(index,args.slice(1).join(' '),r.status)
  if(r.error)throw r.error
  assert.equal(r.status,error?1:0,r.stderr.slice(-1200)+r.stdout.slice(-600))
  if(error)assert(r.stderr.includes(error),r.stderr)
  return r.stdout
}
const cli=(...args)=>JSON.parse(invoke(['tools/level.mjs',...args]))
function checkFixture(id,rev){
  // Only existing fixtures, supplied AFTER independent verification and empty list.
  // The lab's legacy 390-pixel gestures use the same mapping as check-author-45.
  const key=id+'@1',dir=resolve(kit,cli('create',id).path)
  assert.equal(dir,join(kit,'projects',id,'data','levels',id,'1'))
  const acceptance=[]
  for(const name of ['level.json','solution.json','acceptance.json','layout.json']){
    const path=resolve('../production/levels',id,String(rev),name)
    if(!existsSync(path))continue
    const doc=read(path)
    if(name==='acceptance.json')acceptance.push(...doc.cases.map(c=>c.id))
    if(name!=='layout.json')doc.revision=1
    else doc.navigation=[{id,revision:1,label:doc.title}]
    if(id==='lab')for(const steps of [doc.steps??[],...(doc.cases??[]).map(c=>c.steps)])
      for(const s of steps)if(s.x!==undefined){
        s.world=[(s.x-195)*9.5/390,.6,0]
        delete s.x
        delete s.y
      }
    writeFileSync(join(dir,name),JSON.stringify(doc,null,2)+'\n')
  }
  assert.equal(acceptance.length,3)
  cli('cover',key)
  if(id==='lab'){
    const path=join(kit,'projects',id,'selfcheck',key+'.input.json')
    const intent=result=>({schemaVersion:1,levelId:id,revision:1,seed:42,
      intents:[{kind:'solution',caseId:'solve',step:1,object:'orb',result}]})
    writeFileSync(path,JSON.stringify(intent('stationary')))
    invoke(['tools/level.mjs','check',key],'E_REPLAY')
    const failure=cli('diagnose',key)
    assert.match(JSON.stringify(failure),/unexpected-movement/)
    writeFileSync(path,JSON.stringify(intent('moved')))
  }
  const accepted=cli('check',key)
  const expected=['mouse','touch'].flatMap(mode=>[...acceptance.map(c=>'author/'+c),'solution/solve'].map(c=>mode+'/'+c))
  assert.deepEqual(accepted.selfcheck.cases,expected)
  assert.deepEqual(accepted.players,data.players)
  assert.deepEqual(cli('verified',key),accepted)
  report.checks[key]={from:id+'@'+rev,hash:accepted.hash,selfcheck:accepted.selfcheck}
  if(id==='lab')return cli('export',key)
}

function detach(game){
  const detached=join(log,'detached')
  assert.equal(game.key,'lab@1')
  assert.equal(game.directory,join(kit,'output','lab','1'))
  cpSync(game.directory,detached,{recursive:true,errorOnExist:true,force:false})
  const manifest=file(join(detached,'manifest.json'))
  assert.equal(sha(manifest),game.hash)
  report.export=game.hash
  const names=new Set(['manifest.json'])
  for(const row of json(manifest).files){
    assert(!names.has(row.path))
    names.add(row.path)
    assert.doesNotMatch(row.path,/selfcheck|solution\.json|acceptance\.json|input\.json|evidence|controlled/)
    const bytes=file(join(detached,row.path))
    assert.equal(sha(bytes),row.sha256)
    assert.equal(bytes.length,row.bytes)
    assert.doesNotMatch(bytes.toString(),/CT_COMMAND|CT_UNCONFIRMED|window\.ct\b|controlledSession/)
  }
  for(const e of readdirSync(detached,{recursive:true,withFileTypes:true})){
    if(!e.isDirectory())assert(e.isFile()&&names.delete(relative(detached,join(e.parentPath,e.name)).split(sep).join('/')))
  }
  assert.equal(names.size,0)
  return detached
}

async function inspect(browser,label,base,{observation=false,desk=false,play=false}={}){
  const entry=new URL(base),offline=entry.protocol==='file:'
  const row={label,requests:[],denied:[],errors:[]}
  report.opened.push(row)
  if(!offline){
    assert.equal(entry.hostname,'127.0.0.1')
    for(const path of ['/qa/ct.mjs','/controlled/index.html','/ct-summary.json','/levels/lab/1/solution.json',
      '/levels/L03/6/acceptance.json',...(!desk?['/api/state']:[])]){
      const response=await fetch(new URL(path,entry),{redirect:'manual',signal:AbortSignal.timeout(5000)})
      assert.equal(response.status,404,label+' '+path)
      row.denied.push(path)
    }
    entry.searchParams.set('ct','1')
    entry.searchParams.set('CT_INTERNAL','true')
  }
  const page=await browser.newPage({viewport:desk?{width:1440,height:900}:{width:390,height:844},serviceWorkers:'block'})
  page.setDefaultTimeout(20000)
  page.on('pageerror',err=>row.errors.push(String(err)))
  page.on('response',r=>{if(!r.ok())row.errors.push(r.status()+' '+r.url())})
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    row.requests.push(url.href)
    const local=offline?url.href===entry.href:
      url.origin===entry.origin&&!/\/(?:qa|controlled|experiments|evidence)\//.test(url.pathname)
    if(local)return route.continue()
    row.errors.push('unexpected URL '+url.href)
    return route.abort()
  })
  try{
    if(offline)await page.context().setOffline(true)
    await page.goto(entry.href)
    const frame=desk?page.frameLocator('[data-testid=player]'):page
    const ready=()=>frame.locator('canvas[data-ready]').waitFor()
    await ready()
    for(const target of page.frames()){
      assert.equal(await target.evaluate(()=>('ct' in window)),false,label)
      assert.equal(await target.evaluate(()=>typeof window.observe),observation?'function':'undefined',label)
    }
    if(observation){
      const tick=await page.evaluate(()=>window.observe(-2).tick)
      await page.waitForFunction(start=>window.observe(-2).tick>start,tick)
      assert.equal(await page.evaluate(()=>typeof window.observe.send),'undefined')
    }
    if(desk&&ctSummary){
      await page.getByText('报告',{exact:true}).first().click()
      const tracks=page.getByTestId('test-tracks')
      await tracks.waitFor()
      assert((await tracks.innerText()).includes('实时偏移'))
      row.tracks=true
    }
    if(play){
      assert.equal(await page.locator('nav a').getAttribute('href'),'?id=lab&v=1')
      await page.waitForTimeout(2000)
      await page.mouse.move(195,422)
      await page.mouse.down()
      for(let i=1;i<=25;i++){
        await page.mouse.move(195+4.2*i,422)
        await page.waitForTimeout(18)
      }
      await page.mouse.up()
      await page.locator('dialog[open]').waitFor()
      assert.equal(await page.locator('dialog h2').innerText(),'挑战成功！')
      row.win=true
    }
    const shot=join(log,label+'.png')
    row.image=sha(await page.screenshot({path:shot}))
    if(play){
      await page.locator('#action').click()
      await page.locator('dialog[open]').waitFor({state:'hidden'})
      await ready()
      assert.equal(await page.evaluate(()=>'ct' in window||'observe' in window),false)
      row.reset=true
    }
    assert.deepEqual(row.errors,[])
  }finally{await page.close()}
}

async function openGames(browser,detached){
  const live=await preview({root:kit,id:'lab',revision:1})
  const server=spawn(process.execPath,['start.mjs'],{cwd:detached,env,windowsHide:true,stdio:['ignore','pipe','inherit']})
  try{
    const [line]=await once(server.stdout,'data',{signal:AbortSignal.timeout(15000)})
    const url=line.toString().trim()
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/)
    await inspect(browser,'preview',live.gameUrl,{play:true})
    await inspect(browser,'detached',url,{play:true})
    await inspect(browser,'offline',pathToFileURL(join(detached,'game.html')).href,{play:true})
  }finally{server.kill();live.close()}
  for(const [label,build,levels,key,observation] of [
    ['author-observe',join(kit,'runtime/dist-test'),join(kit,'projects/lab/data/levels'),'lab&v=1',true],
    ['main-player','dist',undefined,'L02&v=6',false],['main-observe','dist-test',undefined,'L02&v=6',true]
  ]){
    const navigation=levels?{schemaVersion:1,defaultKey:'lab@1',entries:[{id:'lab',revision:1,label:'lab'}]}:undefined
    const server=host(build,0,undefined,undefined,navigation,levels)
    try{
      await browserReady(server)
      await inspect(browser,label,'http://127.0.0.1:'+server.address().port+'/?id='+key,{observation})
    }finally{server.close()}
  }
  const desk=await startDesk({home:join(log,'desk'),port:0,mode:'演练',runs:run?[run]:[],qa:[],ctSummary,ctSha256})
  try{
    await inspect(browser,'workbench',desk.origin+'/desk/?key=L02%406',{desk:true})
    const share=await shareHost(desk.c,'127.0.0.1',0)
    try{
      await inspect(browser,'play-only',share.origin+'/play/'+desk.c.siteHash+'/?id=L02&v=6')
    }finally{share.server.close()}
  }finally{desk.close()}
}

let browser
try{
  assert.deepEqual(cli('list'),[])
  const doctor=cli('doctor')
  assert.deepEqual(doctor.players,data.players)
  assert(doctor.browserVersion)
  const tests=invoke(['--test','--test-reporter=tap','tests/author.test.mjs'])
  assert.match(tests,/# pass 8\b/)
  assert.match(tests,/# skipped 0\b/)
  const game=checkFixture('lab',1)
  const detached=detach(game)
  checkFixture('L03',6)
  browser=await chromium.launch({channel:'msedge'})
  report.browser=browser.version()
  await openGames(browser,detached)
  report.ok=true
}finally{
  await browser?.close()
  put('summary',report)
}
