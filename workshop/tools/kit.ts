import {existsSync,readdirSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {assistLayout} from './layout-assist'
import {sizes,inspectView,auditInspection} from './kit-inspection'
import {execFileSync,spawnSync} from 'node:child_process'
import {createServer,type Server} from 'node:http'
import {copyFileSync,constants,mkdirSync,readFileSync,statfsSync,writeFileSync} from 'node:fs'
import {basename,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {capabilityReferences} from '../contracts/author'
import {deliveryUsage,verifyDelivery} from './production'
import {assignment,authorContent,draftPath,draftStatus,initialize,proposal as issueProposal,readChanges} from './kit-task'
import {refreshDraft} from './kit-refresh'
import {auditCatalog,digest} from './intake-assets'
import {taskHash} from './handoff'
import {localPlan,readResponse,repairOrder,type RepairProof} from './kit-repair'
import {diagnose} from './kit-diagnosis'

const kit=fileURLToPath(new URL('../',import.meta.url))
const [op,...args]=process.argv.slice(2)
const read=(file:string)=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const save=(file:string,value:unknown)=>writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const meta=read(join(kit,'kit.json')),catalog=join(kit,'catalog')
const issued=assignment(kit)
const installationBytes=Number(process.env.KIT_BYTES),budget=meta.budget
const attempt=process.env.ATTEMPT!
const launch=()=>chromium.launch(process.env.WORKSHOP_BROWSER_PATH?
  {executablePath:process.env.WORKSHOP_BROWSER_PATH}:{channel:'msedge'})
type Doc=ReturnType<typeof verifyDelivery>

function selection(key:string){
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}@[1-9][0-9]{0,9}$/.test(key))
    throw Error('E_ARGS /selection expected id@revision, got '+key)
  const [id,v]=key.split('@')
  const revision=Number(v),dir=resolve('data/levels',id,v)
  const nav={schemaVersion:1,defaultKey:key,entries:[{id,revision,label:id}]}
  return {key,id,v,revision,dir,nav}
}
type Choice=ReturnType<typeof selection>
function verify(s:Choice,draft=false){
  const doc=verifyDelivery(s.dir,{draft,catalog,budget,installationBytes})
  if(issued&&(s.key!==issued.key||doc.info.id!==s.id||doc.info.revision!==s.revision||doc.info.seed!==issued.seed))
    throw Error('E_HANDOFF /draft/identity check key and seed')
  return doc
}
async function serverFor(s:Choice,build:string){
  const modulePath='./serve.mjs'
  const {preview,browserReady}=await import(modulePath)
  const server:Server=preview(join(kit,build),0,undefined,undefined,s.nav)
  await browserReady(server)
  const address=server.address()
  if(!address||typeof address==='string')throw Error('E_SERVER no preview port')
  const base='http://127.0.0.1:'+address.port
  const url=base+'/?id='+s.id+'&v='+s.v+'&nav=1'
  return {server,base,url,browserReady}
}
async function previewDraft(s:Choice){
  const {url,server,browserReady}=await serverFor(s,'dist')
  const frame=createServer((_req,res)=>{
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
    res.end('<meta name="viewport" content="width=device-width, initial-scale=1"><title>草稿预览</title>'+
      '<body style="margin:0;text-align:center;background:#fee1ac;line-height:30px">草稿 · '+s.key+
      '<iframe title="试玩" style="border:0;display:block;width:100%;height:calc(100dvh - 30px)" src="'+url+'"></iframe>')
  }).listen(0,'127.0.0.1')
  try{await browserReady(frame)}
  catch(error){server.close();throw error}
  frame.on('close',()=>server.close())
  const address=frame.address()
  if(address&&typeof address!=='string')console.log('草稿 http://127.0.0.1:'+address.port+'/')
}
async function capture(s:Choice,doc:Doc){
  const browser=await launch()
  const prefix='/levels/'+s.id+'/'+s.v+'/'
  const evidence:object[]=[]
  let screenshot:Buffer|undefined
  try{
    for(const build of ['dist','dist-test']){
      const release=build==='dist'
      const {server,base,url}=await serverFor(s,build)
      try{
        const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'})
        page.setDefaultTimeout(15000)
        const errors:string[]=[],requests:string[]=[]
        page.on('pageerror',e=>errors.push(String(e)))
        page.on('response',r=>{
          requests.push(new URL(r.url()).pathname)
          if(!r.ok())errors.push(r.status()+' '+r.url())
        })
        const note={build,url,requests,errors}
        evidence.push(note)
        const expected=new Map<string,Buffer>([['/',readFileSync(join(kit,build,'index.html'))],
          ['/navigation.json',Buffer.from(JSON.stringify(s.nav))]])
        for(const {name,runtime} of doc.resources.files)if(runtime)expected.set(prefix+name,doc.data.get(name)!)
        for(const [name,bytes] of doc.models)expected.set('/models/'+name,bytes)
        for(const [path,b] of expected){
          const response=await fetch(base+path)
          if(!response.ok||!Buffer.from(await response.arrayBuffer()).equals(b))throw Error('E_HTTP '+path)
        }
        for(const path of ['solution.json','acceptance.json','layout.json','resources.json','preview.webp'])
          if((await fetch(base+prefix+path)).status!==404)throw Error('E_EXPOSURE '+path)
        await page.goto(url+(release?'':'&colliders=1'))
        await page.waitForSelector('canvas[data-ready],dialog[open]')
        if(await page.locator('dialog[open]').count())throw Error('E_LOAD '+await page.innerText('body'))
        await page.evaluate(async()=>{
          await document.fonts.ready
          const c=document.createElement('canvas').getContext('2d')!
          c.font='24px sans-serif'
          function glyph(text:string){
            c.clearRect(0,0,60,60)
            c.fillText(text,4,32)
            return c.canvas.toDataURL()
          }
          if(glyph('游')===glyph('戏'))throw Error('E_FONT 中文字体缺失，请配置本地中文字体')
        })
        await page.waitForTimeout(1200)
        for(const path of expected.keys())if(!requests.includes(path))throw Error('E_REQUEST '+path+' not loaded by '+build)
        if(release){
          if(await page.evaluate(()=>typeof Reflect.get(window,'observe'))!=='undefined')throw Error('E_RELEASE observe')
          const cdp=await page.context().newCDPSession(page)
          screenshot=Buffer.from((await cdp.send('Page.captureScreenshot',{format:'webp',quality:94})).data,'base64')
          writeFileSync(join(attempt,'release.webp'),screenshot,{flag:'wx'})
          if(issued)for(const size of sizes(issued.plan))await inspectView(page,attempt,doc,size,true)
        }else if(issued){
          for(const size of sizes(issued.plan)){
            const view=await inspectView(page,attempt,doc,size,false)
            if(size===issued.plan.touch&&view){
              save(join(attempt,'colliders.json'),view.state)
              writeFileSync(join(attempt,'colliders.png'),view.image,{flag:'wx'})
            }
          }
        }else{
          const state=await page.evaluate(()=>{
            const observed=Reflect.get(window,'observe')()
            return {initial:observed.frames[0],current:observed.frames.at(-1),projection:observed.projection}
          })
          if(!state.initial?.objects?.length)throw Error('E_TRACE /frames/0/objects')
          save(join(attempt,'colliders.json'),state)
          await page.getByRole('button',{name:'显示碰撞'}).click()
          await page.waitForSelector('#physics-overlay:visible')
          await page.screenshot({path:join(attempt,'colliders.png')})
        }
        await page.close()
        if(errors.length)throw Error('E_BROWSER '+errors.join(', '))
      }finally{server.close()}
    }
  }finally{save(join(attempt,'requests.json'),evidence);await browser.close()}
  if(!screenshot||verify(s,true).info.hash!==doc.info.hash)throw Error('E_CHANGED /draft retry in a fresh revision')
  writeFileSync(join(s.dir,'preview.webp'),screenshot,{flag:'wx'})
  save(join(s.dir,'resources.json'),verify(s,true).resources)
  const result=verify(s)
  // This provenance is outside the delivery and cannot replace the integrator's rerun.
  save(resolve('selfcheck',s.key+'.capture.json'),{kitHash:process.env.KIT_HASH,hash:result.info.hash,
    attempt:issued?basename(attempt):attempt})
  return issued?{...result.info,dir:draftPath(issued)}:result.info
}

function selfcheck(s:Choice,doc:Doc,task:string){
  if(!/^[\w.-]{1,96}$/.test(task))throw Error('E_ARGS /task expected controlled task ID')
  const capture=read(resolve('selfcheck',s.key+'.capture.json'))
  if(capture.kitHash!==process.env.KIT_HASH||capture.hash!==doc.info.hash)
    throw Error('E_STALE /preview.webp capture again in a new revision')
  const work=process.cwd()
  const changes=issued?readChanges(work):null
  const before=issued?authorContent(kit,work,issued):null
  if(issued){
    if(task!==issued.task||!/^\d{13}-[a-zA-Z0-9]+$/.test(capture.attempt))
      throw Error('E_SCOPE /task/capture')
    const dir=resolve('selfcheck',capture.attempt)
    const command=read(join(dir,'command.json')),result=read(join(dir,'result.json'))
    if(!['cover','refresh'].includes(command.op)||command.args.length!==1||command.args[0]!==issued.key||
      result.exitCode!==0||result.kitHash!==capture.kitHash||JSON.parse(result.stdout).hash!==capture.hash||
      !readFileSync(join(dir,'release.webp')).equals(doc.data.get('preview.webp')!))
      throw Error('E_STALE /capture')
    for(const size of sizes(issued.plan)){
      for(const tag of ['layout','overlay'])readFileSync(join(dir,tag+'-'+size+'.png'))
      auditInspection(doc,size,read(join(dir,'inspection-'+size+'.json')))
    }
  }
  const order=issued&&repairOrder(issued)
  const partial=op==='recheck'
  if(partial&&!order)throw Error('E_REPAIR /order requires an authorized repair')
  const local=partial&&order?localPlan(order):null
  const response=issued&&order&&before?readResponse(read('data/repair.json'),order,taskHash(issued),before):null
  let repair:RepairProof|undefined
  if(issued&&response&&!partial){
    const prior=readdirSync('selfcheck').filter(name=>/^\d{13}-[\w-]{6}$/.test(name)&&
      read(join('selfcheck',name,'command.json')).op==='recheck').sort().at(-1)
    if(!prior)throw Error('E_REPAIR /local run recheck before check')
    const dir=resolve('selfcheck',prior),result=read(join(dir,'result.json'))
    if(result.exitCode!==0||result.kitHash!==process.env.KIT_HASH)throw Error('E_REPAIR /local failed')
    const {local:record,...binding}=JSON.parse(result.stdout)
    if(!same(binding,{response,capture})||record.attempt!==prior||
      !/^evidence\/replay-[\w-]+\/summary\.json$/.test(record.path)||
      digest(readFileSync(record.path))!==record.sha256)throw Error('E_REPAIR /local stale')
    repair={...response,local:record}
  }
  const child=spawnSync(process.execPath,[join(kit,'tools/replay.mjs'),'--id',s.id,'--revision',s.v,
    '--levels',issued?'data/levels':resolve('data/levels'),'--mode',local?.mode??'both','--case',local?.kind??'all',
    ...(issued?[]:['--viewport','390x844'])],{
    encoding:'utf8',env:{...process.env,OPERATOR_TRIAL:'1'}})
  if(child.error)throw child.error
  save(join(attempt,'replay.json'),{stdout:child.stdout,stderr:child.stderr,exitCode:child.status})
  const run=child.stdout.split(/\r?\n/)[0]
  if(child.status!==0||!/^evidence[\\/]replay-[\w-]+$/.test(run))
    throw Error('E_REPLAY '+run+' '+child.stderr+' inspect selfcheck replay.json')
  const path=issued?run+'/summary.json':join(run,'summary.json'),report=read(path)
  const tests=read(join(s.dir,'acceptance.json')).cases.map((c:{id:string})=>'author/'+c.id)
  const all=['mouse','touch'].flatMap(mode=>[...tests,'solution/solve'].map(id=>mode+'/'+id))
  const want=local?local.cases(all):all
  const seen=report.cases.map((c:any)=>{
    if(c.id!==s.id||c.revision!==s.revision||c.seed!==doc.info.seed||c.result!=='通过')throw Error('E_REPORT '+c.path)
    if(issued){
      const row=read(c.path)
      if(!row.device.endsWith(' '+(c.mode==='mouse'?issued.plan.mouse:issued.plan.touch)+' '+c.mode)||
        row.actual.observedSeed!==issued.seed||row.result!=='通过')throw Error('E_REPORT /device '+c.path)
    }
    return c.mode+'/'+c.kind+'/'+c.caseId
  })
  if(report.buildHash!==meta.players.observe||report.errors.length||JSON.stringify(seen)!==JSON.stringify(want)||
    verify(s).info.hash!==doc.info.hash)throw Error('E_REPORT /cases check input, build and coverage')
  seen.sort() // Only the proposal inventory uses canonical rather than execution order.
  if(issued&&changes){
    const content=authorContent(kit,work,issued)
    if(content.hash!==before?.hash||JSON.stringify(changes)!==JSON.stringify(readChanges(work)))
      throw Error('E_CHANGED /draft changed during selfcheck')
    if(response&&!same(response,read('data/repair.json')))throw Error('E_CHANGED /repair')
    const seal=(dir:string,name:string)=>execFileSync(process.execPath,
      [join(kit,'tools/hash.mjs'),dir,join(attempt,name+'.tsv')],
      {encoding:'utf8',env:{...process.env,CHECK:'0'}}).split(' ')[0]
    save(join(attempt,'proof.json'),{runHash:seal(run,'run'),
      captureHash:seal(resolve('selfcheck',capture.attempt),'capture')})
    const selfcheck={path,sha256:digest(readFileSync(path)),cases:seen}
    if(partial)return {response,capture,local:{attempt:basename(attempt),...selfcheck}}
    const submission=issueProposal(issued,process.env.KIT_HASH!,{...changes,...(repair?{repair}:{}),
      attempt:basename(attempt),content,capture,selfcheck})
    save(join(attempt,'proposal.json'),submission)
    return submission
  }
  const proposal={schemaVersion:1,role:'author',task,scope:meta.scope,key:s.key,parent:null,
    seed:doc.info.seed,path:'data/levels/'+s.id+'/'+s.v,hash:doc.info.hash,
    files:doc.info.files,capabilities:capabilityReferences(doc.level),assets:doc.resources.externalAssets,
    changes:'既有样例原数据，重新生成派生文件与真实封面',cost:'未知',capture,
    origin:meta.origin,players:meta.players,kitHash:process.env.KIT_HASH,
    selfcheck:{path,sha256:digest(readFileSync(path)),cases:seen}}
  save(join(attempt,'proposal.json'),proposal)
  return proposal
}

async function main(){
  if(op==='preflight'&&(!args.length||args.length===1&&args[0]==='--static')){
    if(Number(process.versions.node.split('.')[0])<24)throw Error('E_NODE requires Node 24')
    const disk=statfsSync('.'),available=disk.bavail*disk.bsize
    if(available<=0)throw Error('E_DISK available='+available+' free space before recording evidence')
    const usage=deliveryUsage([],installationBytes,budget)
    const audit=auditCatalog(catalog)
    let browserVersion='未启动'
    if(!args.length){
      const browser=await launch()
      browserVersion=browser.version()
      await browser.close()
    }
    return {kitHash:process.env.KIT_HASH,usage,audit,available,browserVersion,players:meta.players}
  }
  if(issued){
    if(op==='init'&&!args.length)return initialize(kit,process.cwd(),issued)
    if(op==='source'||args[0]!==issued.key||op==='usage'&&args.length!==1)throw Error('E_SCOPE /key')
    if(op==='diagnose'&&args.length===1){
      const result=diagnose(issued,process.cwd(),basename(attempt))
      save(join(attempt,'diagnosis.json'),result)
      return result
    }
    if(op==='draft'&&args.length===1){
      const status=draftStatus(issued,process.cwd())
      save(join(attempt,'draft.json'),status)
      if(status.missing.length)throw Error('E_MISSING /draft '+status.missing.join(', ')+' see DELIVERY.md')
    }
  }
  if(op==='usage'&&args.length&&new Set(args).size===args.length)
    return deliveryUsage(args.map(key=>verify(selection(key))),installationBytes,budget)
  if(args.length!==(['check','recheck'].includes(op)?2:1))throw Error('E_ARGS /'+op+' see DELIVERY.md')
  const s=selection(args[0])
  if(op==='source'&&['lab@1','gallery@1'].includes(s.key)){
    mkdirSync(resolve(s.dir,'..'),{recursive:true})
    mkdirSync(s.dir)
    for(const file of ['level','solution','acceptance',...(s.id==='gallery'?['layout']:[])])
      copyFileSync(join(kit,'sources',s.id,s.v,file+'.json'),join(s.dir,file+'.json'),constants.COPYFILE_EXCL)
    return {draft:true,dir:s.dir}
  }
  if(issued&&op==='layout'){
    const plan=resolve('selfcheck/layout-plan.json')
    const result=assistLayout(verify(s,true),existsSync(plan)?read(plan):undefined)
    save(join(attempt,'layout-result.json'),result)
    return result
  }
  if(op==='check'||issued&&op==='recheck')return selfcheck(s,verify(s),args[1])
  if(issued&&op==='refresh'){
    return refreshDraft(process.cwd(),attempt,issued,process.env.KIT_HASH!,async compose=>{
      if(compose)execFileSync(process.execPath,[join(kit,'tools/compose.mjs'),draftPath(issued)])
      const doc=verify(s,true)
      save(join(attempt,'draft-navigation.json'),s.nav)
      return capture(s,doc)
    })
  }
  if(!['preview','cover','draft'].includes(op))throw Error('E_ARGS /'+op+' see DELIVERY.md')
  const doc=verify(s,true)
  save(join(attempt,'draft-navigation.json'),s.nav)
  if(op==='preview')return previewDraft(s)
  if(op==='cover')return capture(s,doc)
  return {draft:true,...(issued?draftStatus(issued,process.cwd()):{}),info:doc.info,capabilities:capabilityReferences(doc.level),
    usage:deliveryUsage([doc],installationBytes,budget)}
}
main().then(value=>{if(value)console.log(JSON.stringify(value,null,2))}).catch(error=>{
  process.exitCode=1
  console.error(String(error))
})
