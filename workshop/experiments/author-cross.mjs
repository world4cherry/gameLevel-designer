// Internal AU22. Use two fresh extractions of the same authenticated ZIP.
// No repository dependencies, editing of fixtures, or executable sender content.
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {copyFileSync,cpSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path'
import {pathToFileURL} from 'node:url'

const [mode,...args]=process.argv.slice(2)
const send=mode==='send'
assert(send&&args.length===4||mode==='receive'&&args.length===5,
  'node author-cross.mjs send <kit> <evidenceRoot> <fixturesRoot> <trustedContents> | receive <kit> <evidenceRoot> <trustedContents> <labHash> <galleryHash>')
const kit=resolve(args[0]),root=resolve(args[1]),fixtures=send?resolve(args[2]):null
const trusted=args[send?3:2].toLowerCase()
const ids=['lab','gallery'],sizes=['390x844','1280x720','360x800','430x932']
const pins=Object.fromEntries(ids.map((id,i)=>[id,args[i+3]?.toLowerCase()]))
for(const pin of send?[trusted]:[trusted,...Object.values(pins)])assert.match(pin,/^[a-f0-9]{64}$/)
const sha=b=>createHash('sha256').update(b).digest('hex')
const read=p=>readFileSync(p,'utf8').replace(/^\uFEFF/,'')
const json=p=>JSON.parse(read(p))
const hash=p=>sha(readFileSync(p))
const put=(p,data,flag='wx')=>writeFileSync(p,JSON.stringify(data,null,2)+'\n',{flag})
const packet=id=>join(root,id+'-1.json')
const work=id=>join(kit,'projects',id)
const level=id=>join(work(id),'data','levels',id,'1')
function directory(p){
  assert(lstatSync(p).isDirectory()&&realpathSync.native(p)===p,'E_DIRECTORY '+p)
}
function file(p){
  const st=lstatSync(p)
  assert(st.isFile()&&st.nlink===1&&realpathSync.native(p)===p,'E_FILE '+p)
  return st.size
}
const roots=[kit,root,fixtures].filter(Boolean)
assert.equal(new Set(roots).size,roots.length)
for(const a of roots)for(const b of roots)if(a!==b){
  const path=relative(a,b)
  assert(isAbsolute(path)||path==='..'||path.startsWith('..'+sep),'E_OVERLAP '+a+' / '+b)
}
if(send&&!existsSync(root)){directory(dirname(root));mkdirSync(root)}
directory(root)
const log=mkdtempSync(join(root,mode+'-'))
const report={mode,contents:trusted,kit,log,node:process.version,platform:process.platform,
  started:new Date().toISOString(),ok:false,commands:[],records:{},opened:[],manual:'Images, device and approval remain separate.'}
const env={...process.env,NODE_OPTIONS:'',NODE_PATH:''}
if(send)env.WORKSHOP_BROWSER_PATH=join(log,'missing-browser')
else delete env.WORKSHOP_BROWSER_PATH

// Hash before executing any file. Walk the actual tree instead of opening names from a manifest.
function inventory(base,skip=new Set()){
  const rows=[]
  function visit(dir){
    directory(dir)
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      if(dir===base&&skip.has(entry.name))continue
      const path=join(dir,entry.name)
      if(entry.isDirectory())visit(path)
      else{
        const bytes=file(path)
        rows.push({path:relative(base,path).split(sep).join('/'),bytes,sha256:hash(path)})
      }
    }
  }
  visit(base)
  return rows.sort((a,b)=>a.path<b.path?-1:1)
}
function verifyKit(after=false){
  directory(kit)
  const list=join(kit,'CONTENTS.sha256')
  file(list)
  assert.equal(hash(list),trusted)
  const generated=['projects','output','.author-check']
  if(!after)for(const name of [...generated,'.git'])assert(!existsSync(join(kit,name)),'Use a fresh extraction')
  const rows=inventory(kit,new Set(after?generated:[])).filter(r=>r.path!=='CONTENTS.sha256')
  assert.equal(sha(rows.map(r=>r.sha256+'  '+r.path+'\n').join('')),trusted,'E_INSTALLATION')
  return rows.length+1
}
function run(args,expected=0){
  const start=Date.now()
  const result=spawnSync(process.execPath,['tools/level.mjs',...args],{
    cwd:kit,env,windowsHide:true,timeout:600000,maxBuffer:32*1024*1024,encoding:'utf8'})
  const {status,stdout,stderr,signal,error}=result
  const name=String(report.commands.length+1).padStart(3,'0')+'-'+args[0]+'.json'
  const row={name,args,expected,status,signal,ms:Date.now()-start,error:error?.message}
  put(join(log,name),{...row,stdout,stderr})
  report.commands.push(row)
  console.log(mode,name,args.join(' '),status)
  if(error)throw error
  assert.equal(status,expected,(stderr+stdout).slice(-1300))
  return JSON.parse(stdout)
}

// Only these seven pre-existing source documents are used. Preserve all original
// conditions, delays, negatives and solution steps. See check-author-cli.py, 30–49.
const fixtureHashes={
  lab:['768bb452ac341121df91ea875657c80847bebcade5c14ed133d553ecff959e2c',
    '36f9c7359886455f8673fb3e7fdff9d30fe3f21884a79b0d8ab9564ff6c75103',
    '4c7bd11805b58e6e52db086d71ef8b5679c0de929e4505c7c4547fb50f2b1b54'],
  gallery:['7dd30c0d94964d1ac70561100c2797aa3eb4630aabe3717e5c7678a9e68fe8ff',
    'f2a58e4fef1a0778d46590ca98311efb0e5c75cb567702c6689b6f60e39e2b23',
    '03e1b86e14bc920726c36802f128316de1f6f6acaf69dbc4fbf9460f6b378a59',
    '3be836ac9fc62a1d00fedb9e500a3f74d5d55a3f88d2dbca7bb7b0e8ce1c68ac']
}
const names=id=>['level.json','solution.json','acceptance.json','layout.json'].slice(0,fixtureHashes[id].length)
function author(id,record){
  const key=id+'@1',src=join(fixtures,id,'1')
  directory(src)
  const docs=names(id).map((name,i)=>{
    const path=join(src,name)
    assert(lstatSync(path).isFile())
    const raw=read(path).replaceAll('\r\n','\n')
    assert.equal(sha(raw),fixtureHashes[id][i],'E_FIXTURE '+path)
    return JSON.parse(raw)
  })
  const [scene,solution,acceptance]=docs
  const y=id==='lab'?0.6:scene.objects.find(o=>o.id==='payload').size[1]/2
  const edits=[]
  for(const item of [solution,...acceptance.cases])for(const [i,step] of item.steps.entries()){
    if(!Object.hasOwn(step,'x'))continue
    const {x,y:screenY}=step
    step.world=[(x-195)*9.5/390,y,0]
    delete step.x
    delete step.y
    edits.push({caseId:item.id??'solve',step:i,from:[x,screenY],world:step.world})
  }
  assert.equal(edits.length,id==='lab'?5:3)
  record.source={hashes:fixtureHashes[id],edits}
  const created=run(['create',id,'42'])
  assert.equal(created.key,key)
  assert.equal(resolve(kit,created.path),level(id))
  assert.deepEqual(readdirSync(level(id)).sort(),names('lab').sort())
  names(id).forEach((name,i)=>put(join(level(id),name),docs[i],i===3?'wx':'w'))
}
const taskId=t=>[t.mode,t.kind,t.caseId].join('/')
function verifyManifest(id,m,pin){
  assert.equal(hash(packet(id)),pin)
  assert.equal(m.sha256,pin)
  assert.equal(m.key,id+'@1')
  assert.equal(m.seed,42)
  assert.equal(m.kit.contents,trusted)
  assert.equal(m.kit.digest,report.runtime)
  assert.deepEqual(m.kit.players,report.players)
  assert.deepEqual(m.viewports,['1280x720','390x844','360x800','430x932'])
  assert.deepEqual(m.files.map(f=>f.name),names(id).map(n=>'data/levels/'+id+'/1/'+n))
  const negatives=id==='lab'?['idle','edge','held']:['held']
  assert.deepEqual(m.tasks.map(taskId),['mouse','touch'].flatMap(mode=>
    [...negatives.map(n=>mode+'/author/'+n),mode+'/solution/solve']))
  for(const t of m.tasks)assert.equal(t.viewport,t.mode==='mouse'?'1280x720':'390x844')
  for(const op of ['preview','cover','check','human-review','real-device','approval','export'])assert(m.pending.includes(op))
}
function sourceMatches(id,m){
  for(const row of m.files){
    const path=join(work(id),row.name)
    assert.equal(file(path),row.bytes)
    assert.equal(hash(path),row.sha256)
  }
  const source=level(id)
  const solution=json(join(source,'solution.json')),acceptance=json(join(source,'acceptance.json'))
  for(const task of m.tasks){
    const data=task.kind==='solution'?solution:acceptance.cases.find(c=>c.id===task.caseId)
    assert.equal(task.sha256,sha(JSON.stringify(data)))
    assert.equal(task.steps,data.steps.length)
    assert.equal(task.durationMs,data.steps.reduce((n,step)=>n+step.durationMs,0))
    assert.equal(task.observeMs,data.observeMs??0)
  }
  const models=readdirSync(join(work(id),'data/models'))
  assert.equal(models.length>0,id==='gallery')
  for(const name of models)assert.equal(hash(join(work(id),'data/models',name))+'.glb',name)
  return models.sort()
}
function staticChecks(id,record){
  const key=id+'@1'
  if(send)run(['compose',key])
  const draft=run(['draft',key])
  assert(draft.draft&&draft.info.id===id&&draft.info.revision===1&&draft.info.seed===42)
  const layout=run(['layout',key])
  assert.equal(layout.stable.status,'unknown')
  const inputs=run(['inputs',key])
  assert.deepEqual(inputs,draft.inputs)
  const {review,failures}=run(['diagnose',key,'--review'])
  assert.deepEqual(failures,[])
  assert.equal(review.identity.hash,draft.info.hash)
  assert.equal(review.sections.graphics.status,'missing')
  assert.equal(review.sections.input.replay.status,'missing')
  record.static={hash:draft.info.hash,issues:layout.issues.length,pending:inputs.pending.length,
    findings:review.findings.length,models:draft.info.models}
}
function submit(){
  directory(fixtures)
  for(const id of ids)assert(!existsSync(packet(id)),'Use a new evidence root for a new send')
  assert(!existsSync(env.WORKSHOP_BROWSER_PATH))
  const blocked=run(['environment'],1)
  assert(blocked.staticReady&&!blocked.graphicsReady)
  assert.deepEqual(blocked.firstFailure,{stage:'browser',code:'E_BROWSER_MISSING'})
  report.injectedMissingBrowser=blocked.firstFailure
  for(const id of ids){
    const record=report.records[id]={}
    author(id,record)
    staticChecks(id,record)
    const m=run(['transfer','create',id+'@1',packet(id)])
    verifyManifest(id,m,m.sha256)
    record.models=sourceMatches(id,m)
    record.packet={file:id+'-1.json',sha256:m.sha256,manifest:m}
    assert.deepEqual(readdirSync(join(work(id),'evidence')),[])
  }
  assert(!existsSync(join(kit,'output')))
}

function checkGraphics(id,m,proposal){
  const key=id+'@1',dir=work(id)
  assert.equal(proposal.key,key)
  assert.equal(proposal.seed,m.seed)
  assert.deepEqual(proposal.players,m.kit.players)
  assert.deepEqual(proposal.selfcheck.cases,m.tasks.map(taskId))
  const {review,failures,unreadable,unattributed}=run(['diagnose',key,'--review'])
  for(const issues of [failures,unreadable,unattributed])assert.deepEqual(issues,[])
  assert.equal(review.identity.hash,proposal.hash)
  assert.equal(review.identity.kitHash,m.kit.digest)
  assert.deepEqual(review.identity.capture,proposal.capture)
  const {graphics,input:{replay}}=review.sections
  for(const item of [graphics,replay])assert(['current','review'].includes(item.status),JSON.stringify(item))
  assert.deepEqual(graphics.viewports.map(v=>v.viewport),sizes)
  const images=graphics.viewports.map(v=>{
    const prefix='selfcheck/'+proposal.capture.attempt+'/'
    const [width,height]=v.viewport.split('x').map(Number)
    const hashes={}
    for(const [role,basename] of [['image','layout'],['overlay','overlay']]){
      assert.equal(v[role],prefix+basename+'-'+v.viewport+'.png')
      const data=readFileSync(join(dir,v[role]))
      assert.equal(data.toString('hex',0,8),'89504e470d0a1a0a')
      assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],[width,height])
      hashes[role]=sha(data)
    }
    assert.notEqual(hashes.image,hashes.overlay)
    assert.equal(v.path,prefix+'inspection-'+v.viewport+'.json')
    const {observation}=json(join(dir,v.path))
    assert.deepEqual(observation.raw,{id,revision:1})
    assert.equal(observation.seed,m.seed)
    assert.deepEqual(observation.viewport,{width,height})
    return {...v,hashes,inspectionHash:hash(join(dir,v.path))}
  })
  assert.equal(replay.path,proposal.selfcheck.path)
  assert.match(replay.path,/^evidence\/replay-[\w-]+\/summary\.json$/)
  const summary=join(dir,replay.path)
  assert.equal(hash(summary),proposal.selfcheck.sha256)
  const runLog=json(summary)
  assert.deepEqual(runLog.errors,[])
  assert.deepEqual(runLog.cases.map(taskId),m.tasks.map(taskId))
  assert.deepEqual(replay.cases.map(taskId),m.tasks.map(taskId))
  const cases=replay.cases.map((row,i)=>{
    const task=m.tasks[i],base=dirname(summary),stem=join(base,'case-'+(i+1))
    const result=json(stem+'.json'),negative=task.kind==='author'
    assert.equal(row.seed,42)
    assert.equal(row.viewport,task.viewport)
    assert.equal(row.firstError,null)
    assert.equal(row.window.complete,true)
    assert.equal(row.window.settlements,negative?0:1)
    if(negative)assert(row.window.durationMs>=task.observeMs&&row.window.receiptMs>=task.observeMs)
    else assert.equal(row.presentation.pageShown,true)
    assert.equal(result.result,'通过')
    assert.equal(result.actual.settlements,negative?0:1)
    assert.deepEqual(result.actual.raw,result.expected.raw)
    if(task.steps){
      const drag=row.gestures.find(g=>g.drag)
      assert(drag&&drag.drag.differentIntermediate>=5&&drag.drag.receiptMs>=250&&drag.drag.eventMs>=250)
      assert.equal(drag.drag.released,task.caseId!=='held')
      assert.equal(drag.hit,id==='lab'?'orb':'payload')
    }
    return {...row,evidence:{report:hash(stem+'.json'),trace:hash(stem+'.frames.json'),image:hash(stem+'.png')}}
  })
  return {hash:proposal.hash,images,cases,summary:replay.path,sha256:replay.sha256,findings:review.findings.length}
}
function exportFiles(id,record){
  const key=id+'@1',game=run(['export',key])
  assert.equal(game.key,key)
  assert.equal(game.directory,join(kit,'output',id,'1'))
  const manifest=join(game.directory,'manifest.json')
  assert.equal(hash(manifest),game.hash)
  const data=json(manifest)
  assert.equal(data.key,key)
  const tree=inventory(game.directory)
  assert.deepEqual(tree.filter(r=>r.path!=='manifest.json'),data.files.slice().sort((a,b)=>a.path<b.path?-1:1))
  assert.equal(hash(game.start),hash(join(kit,'tools/site.mjs')))
  assert.deepEqual(json(join(game.site,'navigation.json')),{schemaVersion:1,defaultKey:key,entries:[{id,revision:1,label:id}]})
  const expected=['site/navigation.json','game.html','start.mjs','manifest.json',
    ...record.models.map(n=>'site/models/'+n),
    ...inventory(join(kit,'runtime/dist')).map(r=>'site/'+r.path),
    ...inventory(join(kit,'licenses')).map(r=>'site/licenses/'+r.path)]
  for(const name of id==='lab'?['level.json']:['level.json','art.json']){
    const path='site/levels/'+id+'/1/'+name
    expected.push(path)
    assert.equal(hash(join(game.directory,path)),hash(join(level(id),name)))
  }
  assert.deepEqual(tree.map(r=>r.path),expected.sort())
  for(const name of record.models)assert.equal(hash(join(game.site,'models',name))+'.glb',name)
  const out=join(log,id)
  mkdirSync(out)
  const html=join(out,'offline'),web=join(out,'web')
  for(const dir of [html,web])mkdirSync(dir)
  copyFileSync(game.html,join(html,'game.html'))
  cpSync(game.site,join(web,'site'),{recursive:true,force:false,errorOnExist:true})
  copyFileSync(game.start,join(web,'start.mjs'))
  assert.deepEqual(inventory(html),tree.filter(f=>f.path==='game.html'))
  assert.deepEqual(inventory(web),tree.filter(f=>f.path==='start.mjs'||f.path.startsWith('site/')))
  return {game,web,offline:join(html,'game.html')}
}

// Run the shipped local servers as processes. Bound startup and preserve stdout,
// stderr and page evidence even on a timeout or a failed assertion.
async function withServer(id,kind,cwd,params,visit){
  const server=spawn(process.execPath,params,{cwd,env,windowsHide:true,stdio:['ignore','pipe','pipe']})
  let stdout='',stderr='',alarm
  server.stderr.on('data',s=>stderr+=s)
  try{
    const entry=await new Promise((ok,bad)=>{
      alarm=setTimeout(()=>bad(Error('E_SERVER timeout '+stderr)),60000)
      server.once('error',bad)
      server.once('exit',code=>bad(Error('E_SERVER '+code+' '+stderr)))
      server.stdout.setEncoding('utf8').on('data',s=>{
        stdout+=s
        if(!stdout.endsWith('\n'))return
        try{ok(kind==='site'?stdout.trim():JSON.parse(stdout).gameUrl)}catch(e){bad(e)}
      })
    })
    clearTimeout(alarm)
    assert.match(entry,/^http:\/\/127\.0\.0\.1:\d+\/$/)
    await visit(entry)
  }finally{
    clearTimeout(alarm)
    put(join(log,id+'-'+kind+'-server.json'),{cwd,params,stdout,stderr})
    if(server.pid&&server.exitCode===null&&server.signalCode===null){
      const done=once(server,'exit',{signal:AbortSignal.timeout(12000)})
      server.kill()
      await done
    }
  }
}
async function play(id,label,entry){
  const local=label!=='offline',origin=new URL(entry).origin
  const {chromium}=await import(pathToFileURL(join(kit,'node_modules/playwright/index.mjs')).href)
  const rec={id,label,entry,requests:[],errors:[],denied:[],ok:false}
  report.opened.push(rec)
  const browser=await chromium.launch({channel:'msedge',headless:true})
  const prefix=join(log,id+'-'+label+'-')
  let page
  try{
    rec.browser=browser.version()
    page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',deviceScaleFactor:1})
    page.setDefaultTimeout(20000)
    page.on('pageerror',e=>rec.errors.push(e.message))
    const allowed=target=>{
      const u=new URL(target)
      if(u.protocol==='blob:')return u.origin===origin&&target.startsWith('blob:'+origin+'/')
      return local?u.protocol==='http:'&&u.origin===origin:target===entry
    }
    await page.route('**/*',route=>{
      const url=route.request().url()
      if(allowed(url))return route.continue()
      rec.errors.push('Unexpected resource '+url)
      return route.abort()
    })
    page.on('request',r=>{
      rec.requests.push(r.url())
      if(!allowed(r.url()))rec.errors.push('Unexpected request '+r.url())
    })
    page.on('response',r=>{if(!r.ok())rec.errors.push(r.status()+' '+r.url())})
    if(!local)await page.context().setOffline(true)
    else for(const name of ['solution.json','acceptance.json','layout.json','resources.json','preview.webp',
      'selfcheck','evidence','api/state','approval.log','manifest.json']){
      const url=entry+(/^(solution|acceptance|layout|resources|preview)\./.test(name)?'levels/'+id+'/1/':'')+name
      const {status}=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)})
      rec.denied.push({url,status})
      assert.equal(status,404)
    }
    const ready=async()=>{
      await page.locator('canvas[data-ready]').waitFor()
      assert.equal(await page.locator('nav a').count(),1)
      assert.equal(await page.locator('nav a').getAttribute('href'),'?id='+id+'&v=1')
      assert.equal(await page.locator('#step,#physics-overlay,#view-reset').count(),0)
      assert.equal(await page.evaluate(()=>'observe' in window),false)
    }
    await page.goto(entry)
    await ready()
    rec.title=await page.locator('h1').innerText()
    assert(rec.title.trim())
    assert.equal(rec.title,report.opened.find(o=>o.id===id).title)
    if(local)for(const name of report.records[id].models)assert(rec.requests.includes(entry+'models/'+name))
    // Preserve the same independent player gesture used in check-author-player.mjs.
    await page.waitForTimeout(1850)
    await page.screenshot({path:prefix+'ready.png'})
    await page.mouse.move(195,422)
    await page.mouse.down()
    for(let n=1;n<=25;n++){
      await page.mouse.move(195+4.2*n,422)
      await page.waitForTimeout(18)
    }
    await page.mouse.up()
    await page.locator('dialog[open]').waitFor()
    assert.equal(await page.locator('dialog h2').innerText(),'挑战成功！')
    await page.screenshot({path:prefix+'win.png'})
    await page.locator('#action').click()
    await page.locator('dialog[open]').waitFor({state:'hidden'})
    await ready()
    await page.screenshot({path:prefix+'restart.png'})
    assert.deepEqual(rec.errors,[])
    rec.ok=true
  }catch(e){
    if(page)await page.screenshot({path:prefix+'failure.png'}).catch(()=>{})
    throw e
  }finally{await browser.close()}
}

async function receive(){
  const projects=join(kit,'projects')
  // Neither a sender's log nor its sidecar is an authority. Verify both files
  // using the independent arguments before receive creates the first project.
  for(const id of ids){
    file(packet(id))
    const m=run(['transfer','verify',packet(id),pins[id]])
    verifyManifest(id,m,pins[id])
    assert.deepEqual(readdirSync(projects),[])
    report.records[id]={packet:{file:id+'-1.json',sha256:pins[id],manifest:m},verifiedEmpty:true}
  }
  for(const id of ids){
    const record=report.records[id]
    const m=run(['transfer','receive',packet(id),pins[id]])
    assert.deepEqual(m,record.packet.manifest)
    assert.deepEqual(json(join(work(id),'selfcheck/transfer.json')),m)
    assert.deepEqual(readdirSync(join(work(id),'evidence')),[])
    assert.deepEqual(readdirSync(level(id)).sort(),[...names(id),...(id==='gallery'?['art.json']:[])].sort())
    record.models=sourceMatches(id,m)
    staticChecks(id,record)
  }
  assert.deepEqual(run(['list']).sort((a,b)=>a.id.localeCompare(b.id)),[{id:'gallery',revisions:[1]},{id:'lab',revisions:[1]}])
  const doctor=run(['doctor'])
  assert.equal(doctor.kitHash,report.runtime)
  const environment=run(['environment'])
  assert(environment.staticReady&&environment.graphicsReady)
  assert.equal(environment.stages.browser.source,'msedge')
  assert.equal(environment.kitHash,report.runtime)
  assert(Object.values(environment.stages).every(s=>s.status==='passed'))
  report.environment=environment
  for(const id of ids){
    const record=report.records[id],key=id+'@1'
    await withServer(id,'preview',kit,['tools/level.mjs','preview',key],url=>play(id,'preview',url))
    const cover=run(['cover',key])
    const proposal=run(['check',key])
    assert.equal(proposal.hash,cover.hash)
    assert.deepEqual(run(['verified',key]),proposal)
    record.check=checkGraphics(id,record.packet.manifest,proposal)
    record.usage=run(['usage',key])
    record.export=exportFiles(id,record)
    const {web,offline}=record.export
    await play(id,'offline',pathToFileURL(offline).href)
    await withServer(id,'site',web,['start.mjs'],url=>play(id,'site',url))
    assert.deepEqual(sourceMatches(id,record.packet.manifest),record.models)
    assert.equal(hash(packet(id)),pins[id])
  }
  const records=Object.values(report.records)
  report.counts={imagePairs:records.reduce((a,r)=>a+r.check.images.length,0),
    cases:records.reduce((a,r)=>a+r.check.cases.length,0),reopens:report.opened.filter(r=>r.ok).length}
  assert.deepEqual(report.counts,{imagePairs:8,cases:12,reopens:6})
}

try{
  console.log(log)
  assert.equal(process.platform,send?'linux':'win32','Use Ubuntu for send and Windows Edge for receive')
  if(send){
    report.os=read('/etc/os-release').split('\n').filter(line=>/^(ID|PRETTY_NAME|VERSION_ID)=/.test(line))
    assert(report.os.some(line=>/^ID="?ubuntu"?$/.test(line)),'E_UBUNTU')
  }
  report.installationFiles=verifyKit()
  const initial=run(['environment','--static'])
  assert(initial.staticReady&&!initial.graphicsReady&&initial.graphics==='pending')
  const doctor=run(['doctor','--static'])
  assert.equal(doctor.kitHash,initial.kitHash)
  assert.equal(doctor.audit.models,499)
  report.host=initial.host
  report.version=initial.version
  report.runtime=initial.kitHash
  report.players=doctor.players
  assert.deepEqual(run(['list']),[])
  if(send)submit()
  else await receive()
  assert.equal(verifyKit(true),report.installationFiles)
  report.ok=true
  if(send)console.log('labHash galleryHash',...ids.map(id=>report.records[id].packet.sha256))
}catch(error){
  report.error=String(error.stack??error)
  const last=report.commands.at(-1)
  if(last&&last.status!==last.expected&&['compose','draft','inputs','layout','cover','check','verified','export'].includes(last.args[0])){
    report.diagnostics=[]
    for(const args of [['diagnose',last.args[1]],['diagnose',last.args[1],'--review']]){
      try{run(args);report.diagnostics.push({args,ok:true})}
      catch(e){report.diagnostics.push({args,error:String(e)})}
    }
  }
  throw error
}finally{
  report.finished=new Date().toISOString()
  put(join(log,'summary.json'),report)
  console.log(join(log,'summary.json'))
}
