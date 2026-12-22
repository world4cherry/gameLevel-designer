// Internal R12 rehearsal only. All executable author tools come from the extracted kits.
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {cpSync,existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {isAbsolute,join,relative,resolve,sep} from 'node:path'
import {pathToFileURL} from 'node:url'

const [stage,...paths]=process.argv.slice(2)
const remote=stage==='export'?0:1
assert(['submit','repair','export'].includes(stage)&&
  (paths.length===3||stage==='submit'&&paths.length===4)&&paths.every((p,i)=>isAbsolute(p)||i===remote&&p==='-'),
  'node check-author-45.mjs submit|repair <source> - <base> [lab-folder for submit] | export - <receiver> <base>')
const [source,receiver,base,lab=resolve('../production/levels/lab/1')]=paths.map(p=>p==='-'?null:resolve(p))
const read=p=>readFileSync(p,'utf8')
const json=p=>JSON.parse(read(p).replace(/^\uFEFF/,''))
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const put=(p,v,flag='wx')=>writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag})
const at=name=>join(base,name)
const contents=root=>sha(join(root,'CONTENTS.sha256'))
const kit=contents(stage==='export'?receiver:source)
const roots=[source,receiver].filter(Boolean)
const dirs=[...roots,base]
for(const p of dirs){
  if(existsSync(p))assert.equal(realpathSync.native(p),p)
  for(const q of dirs)if(q!==p)assert(!p.startsWith(q+sep))
}
assert.equal(new Set(dirs).size,dirs.length)
for(const root of roots){
  assert(!existsSync(join(root,'.git')))
  assert.equal(contents(root),kit)
  if(stage==='submit')for(const name of ['projects','output','.author-check'])assert(!existsSync(join(root,name)))
}
if(stage==='submit')mkdirSync(base)
const log=mkdtempSync(at(stage+'-'))
const summary={stage,kit,node:process.version,platform:process.platform,ok:false}
const missing=join(log,'no-browser')
let count=0
function run(cwd,args,expected=0){
  const env={...process.env,NODE_OPTIONS:'',NODE_PATH:''}
  if(cwd===source)env.WORKSHOP_BROWSER_PATH=missing
  else delete env.WORKSHOP_BROWSER_PATH
  const {status,stdout,stderr,error}=spawnSync(process.execPath,['tools/level.mjs',...args],{
    cwd,env,windowsHide:true,encoding:'utf8',timeout:600000,maxBuffer:32*1024*1024})
  put(join(log,++count+'-'+args[0]+'.json'),{cwd,args,expected,status,stdout,stderr,error:error?.message})
  console.log(stage,count,args.slice(0,2).join(' '),status)
  if(error)throw error
  assert.equal(status,expected,stderr.slice(-800)+stdout.slice(-1000))
  return JSON.parse(stdout)
}
const author=(...args)=>run(source,args)
const input=rev=>join(source,'projects/lab/selfcheck/lab@'+rev+'.input.json')
const files=['level.json','solution.json','acceptance.json']
function staticProbe(){
  assert(!existsSync(missing))
  const blocked=run(source,['environment'],1)
  assert(blocked.staticReady&&!blocked.graphicsReady)
  assert.deepEqual(blocked.firstFailure,{stage:'browser',code:'E_BROWSER_MISSING'})
  const ready=author('environment','--static')
  assert(ready.staticReady&&!ready.graphicsReady&&ready.graphics==='pending')
  summary.author={host:blocked.host,blocked:blocked.firstFailure,graphics:ready.graphics}
}

function packet(rev){
  const file='lab-'+rev+'.json',key='lab@'+rev
  const m=author('transfer','create',key,at(file))
  assert.equal(m.key,key)
  assert.equal(m.kit.contents,kit)
  assert.equal(m.tasks.length,8)
  assert(m.pending.includes('check')&&m.pending.includes('export'))
  assert.equal(sha(at(file)),m.sha256)
  return {file,sha256:m.sha256}
}
function plan(name,items){
  const path=at(name+'.json')
  put(path,{schemaVersion:1,volumeBytes:1024**3,reserveBytes:0,items})
  summary.pin=sha(path)
  writeFileSync(at(name+'.pin'),summary.pin,{flag:'wx'})
}
function checkPlan(name,revisions){
  const path=at(name+'.json'),pin=read(at(name+'.pin'))
  assert.equal(sha(path),pin)
  const items=revisions.map(rev=>{
    const file='lab-'+rev+'.json'
    const {manifest}=json(at(file))
    assert.equal(manifest.key,'lab@'+rev)
    assert.equal(manifest.kit.contents,kit)
    return {file,sha256:sha(at(file))}
  })
  assert.deepEqual(json(path).items,items)
  return pin
}
function submit(){
  staticProbe()
  assert.deepEqual(author('list'),[])
  const dir=resolve(source,author('create','lab').path)
  for(const file of files){
    const data=json(join(lab,file))
    // Convert the legacy 390px-wide Lab gestures exactly as in check-author-43.
    for(const steps of [data.steps??[],...(data.cases??[]).map(c=>c.steps)]){
      for(const action of steps)if(action.x!==undefined){
        action.world=[(action.x-195)*9.5/390,.6,0]
        delete action.x
        delete action.y
      }
    }
    put(join(dir,file),data,'w')
  }
  const first=packet(1)
  assert.equal(author('revise','lab@1').key,'lab@2')
  put(input(2),{schemaVersion:1,levelId:'lab',revision:2,seed:42,
    intents:[{kind:'solution',caseId:'solve',step:1,object:'orb',result:'stationary'}]})
  plan('original',[first,packet(2)])
}

function feedback(){
  // Fail closed even on duplicate keys, extra fields, or embedded log strings.
  const fail={status:'failed',phase:'check',code:'E_CHECK'}
  const expected={schemaVersion:1,status:'failed',losses:0,passed:1,failed:1,remaining:1,items:[
    {index:1,status:'passed',loss:false,attempts:1,latest:{status:'passed'}},
    {index:2,status:'failed',loss:false,attempts:1,firstFailure:fail,latest:fail}]}
  const text=read(at('feedback.json')).replace(/^\uFEFF/,'')
  assert.deepEqual(JSON.parse(text),expected)
  assert.equal(text.replace(/\s/g,''),JSON.stringify(expected))
  return expected
}
function repair(){
  feedback()
  summary.feedback=sha(at('feedback.json'))
  summary.original=checkPlan('original',[1,2])
  staticProbe()
  // Only the author-side revision diff explains the E_CHECK category here.
  const original=json(at('lab-2.json')).sources
  assert.deepEqual(Object.keys(original),[...files.map(n=>'data/levels/lab/2/'+n),'selfcheck/lab@2.input.json'])
  for(const [name,body] of Object.entries(original))
    assert.equal(read(join(source,'projects/lab',name)),body)
  assert.equal(author('revise','lab@2').key,'lab@3')
  const revised=json(input(3))
  assert.equal(revised.intents[0].result,'stationary')
  revised.intents[0].result='moved'
  put(input(3),revised,'w')
  assert.equal(author('inputs','lab@3').intents,1)
  const fixed=packet(3)
  const updated=json(at(fixed.file)).sources
  const prior=JSON.parse(original['selfcheck/lab@2.input.json'])
  prior.intents[0].result='moved'
  assert.deepEqual(JSON.parse(updated['selfcheck/lab@3.input.json']),{...prior,revision:3})
  for(const name of files){
    const old=JSON.parse(original['data/levels/lab/2/'+name])
    assert.deepEqual(JSON.parse(updated['data/levels/lab/3/'+name]),{...old,revision:3})
  }
  assert.equal(checkPlan('original',[1,2]),summary.original)
  plan('repair',[fixed])
}

try{
  if(stage==='submit')submit()
  else if(stage==='repair')repair()
  else await exportRepair()
  summary.ok=true
}finally{
  put(join(log,'summary.json'),{...summary,commands:count})
  console.log(log)
}

// Only the receiver may inspect local history and launch a browser.
function inspect(){
  const original=checkPlan('original',[1,2]),repair=checkPlan('repair',[3])
  const batch=(op,name,pin)=>run(receiver,['batch',op,at(name+'.json'),pin,at(name+'-run')])
  assert.deepEqual(batch('feedback','original',original),feedback())
  const first=json(at('original-run/sessions/00000001/summary.json'))
  assert.equal(first.pause,'limit')
  assert.deepEqual(first.rows.map(r=>r.status),['passed','pending'])
  const resumed=batch('status','original',original)
  assert.deepEqual(resumed.rows[0],first.rows[0])
  assert.deepEqual(resumed.rows.map(r=>r.status),['passed','failed'])
  const fixed=batch('status','repair',repair)
  assert.equal(fixed.status,'complete')
  assert.equal(fixed.losses,0)
  assert.equal(fixed.rows[0].attempts,1)
  const attempts=[...resumed.rows,fixed.rows[0]].map((row,i)=>{
    assert.equal(row.key,'lab@'+(i+1))
    const dir=at((i===2?'repair':'original')+'-run/volume-'+row.volume+'/item-'+row.index+'/attempt-000001')
    const receipt=sha(join(dir,'result.json'))
    assert.equal(receipt,row.history[0].receipt)
    const env=JSON.parse(json(join(dir,'environment.json')).stdout)
    assert(env.graphicsReady&&env.stages.webgl2.status==='passed')
    assert.equal(env.stages.browser.source,'msedge')
    return {dir,receipt,host:env.host,edge:env.stages.browser.version,renderer:env.renderer}
  })
  const diag=JSON.parse(json(join(attempts[1].dir,'diagnose.json')).stdout)
  assert.equal(diag.key,'lab@2')
  assert(diag.failures.some(f=>f.cases?.some(c=>c.code==='E_INTENT'&&c.symptom.includes('unexpected-movement'))))
  return attempts
}

// Check every executable and dependency against the receiver's trusted inventory
// before starting any copied tool. Extra files outside the two data roots fail.
function checkCopy(copy){
  assert.equal(contents(copy),kit)
  const expected=new Map([['CONTENTS.sha256',kit]])
  for(const line of read(join(receiver,'CONTENTS.sha256')).trimEnd().split('\n')){
    const [,hash,name]=/^([a-f0-9]{64})  (.+)$/.exec(line)
    assert(!expected.has(name))
    expected.set(name,hash)
  }
  const count=expected.size
  for(const item of readdirSync(copy,{recursive:true,withFileTypes:true})){
    if(item.isDirectory())continue
    assert(item.isFile())
    const path=join(item.parentPath,item.name)
    const name=relative(copy,path).split(sep).join('/')
    if(name.startsWith('projects/')||name.startsWith('.author-check/'))continue
    assert.equal(sha(path),expected.get(name),name)
    expected.delete(name)
  }
  assert.equal(expected.size,0)
  return count
}

async function exportRepair(){
  summary.attempts=inspect()
  const original=summary.attempts[2].dir
  const copy=join(log,'kit')
  cpSync(join(original,'kit'),copy,{recursive:true,errorOnExist:true,force:false})
  summary.checkedKitFiles=checkCopy(copy)
  const key='lab@3',verified=run(copy,['verified',key])
  assert.deepEqual(verified,JSON.parse(json(join(original,'verified.json')).stdout))
  assert.equal(verified.selfcheck.cases.length,8)
  const game=run(copy,['export',key])
  assert.equal(game.key,key)
  const detached=join(log,'game')
  cpSync(game.directory,detached,{recursive:true,errorOnExist:true,force:false})
  const manifest=join(detached,'manifest.json')
  assert.equal(sha(manifest),game.hash)
  assert.equal(json(manifest).key,key)
  const expected=new Set(['manifest.json'])
  for(const row of json(manifest).files){
    assert(!expected.has(row.path))
    expected.add(row.path)
    assert.doesNotMatch(row.path,/selfcheck|solution\.json|acceptance\.json|input\.json|evidence/)
    assert.equal(sha(join(detached,row.path)),row.sha256)
  }
  for(const item of readdirSync(detached,{recursive:true,withFileTypes:true})){
    if(item.isDirectory())continue
    assert(item.isFile())
    assert(expected.delete(relative(detached,join(item.parentPath,item.name)).split(sep).join('/')),item.name)
  }
  assert.equal(expected.size,0)
  summary.export={key,directory:detached,hash:game.hash,cases:verified.selfcheck.cases}
  await reopen(copy,detached)
  assert.deepEqual(inspect(),summary.attempts)
  summary.preserved=true
}

async function reopen(root,game){
  const {chromium}=await import(pathToFileURL(join(root,'node_modules/playwright/index.mjs')))
  const {preview}=await import(pathToFileURL(join(root,'tools/play.mjs')))
  const server=await preview({root,id:'lab',revision:3})
  let browser,site
  const opened=summary.opened=[]
  try{
    browser=await chromium.launch({channel:'msedge'})
    summary.edge=browser.version()
    site=spawn(process.execPath,['start.mjs'],{cwd:game,windowsHide:true,stdio:['ignore','pipe','inherit'],
      env:{...process.env,NODE_PATH:'',NODE_OPTIONS:''}})
    const [line]=await once(site.stdout,'data',{signal:AbortSignal.timeout(15000)})
    const url=line.toString().trim()
    for(const local of [server.gameUrl,url]){
      assert.match(local,/^http:\/\/127\.0\.0\.1:\d+\/$/)
      for(const file of ['solution.json','acceptance.json'])
        assert.equal((await fetch(local+'levels/lab/3/'+file)).status,404)
    }
    const offline=pathToFileURL(join(game,'game.html')).href
    for(const [label,entry] of [['preview',server.gameUrl],['offline',offline],['site',url]]){
      const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'})
      const errors=[]
      page.setDefaultTimeout(18000)
      page.on('pageerror',e=>errors.push(e.message))
      page.on('response',r=>{if(!r.ok())errors.push(r.status()+' '+r.url())})
      await page.route('**/*',route=>{
        const target=route.request().url()
        if(label==='offline'?target===entry:target.startsWith(entry))return route.continue()
        errors.push('Unexpected URL '+target)
        return route.abort()
      })
      if(label==='offline')await page.context().setOffline(true)
      const ready=async()=>{
        await page.locator('canvas[data-ready]').waitFor()
        assert.equal(await page.locator('nav a').getAttribute('href'),'?id=lab&v=3')
        assert.equal(await page.evaluate(()=>'observe' in window),false)
      }
      await page.goto(entry)
      await ready()
      const title=await page.locator('h1').innerText()
      if(opened.length)assert.equal(title,opened[0].title)
      // Same direct pointer gesture as the independent Lab player exercise.
      await page.waitForTimeout(2000)
      await page.mouse.move(195,422)
      await page.mouse.down()
      for(let i=1;i<=25;i++){
        await page.mouse.move(195+i*4.2,422)
        await page.waitForTimeout(18)
      }
      await page.mouse.up()
      await page.locator('dialog[open]').waitFor()
      assert.equal(await page.locator('dialog h2').innerText(),'挑战成功！')
      const shot=join(log,label+'.png')
      await page.screenshot({path:shot})
      await page.locator('#action').click()
      await page.locator('dialog[open]').waitFor({state:'hidden'})
      await ready()
      await page.close()
      assert.deepEqual(errors,[])
      opened.push({label,title,win:true,restart:true,screenshot:sha(shot)})
    }
  }finally{
    site?.kill()
    server.close()
    await browser?.close()
  }
}
