import {spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {createServer,type Server} from 'node:http'
import {copyFileSync,constants,mkdirSync,readFileSync,statfsSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {capabilityReferences} from '../contracts/author'
import {deliveryUsage,verifyDelivery} from './production'
import {auditCatalog,digest} from './intake-assets'

const kit=fileURLToPath(new URL('../',import.meta.url))
const [op,...args]=process.argv.slice(2)
const read=(file:string)=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const save=(file:string,value:unknown)=>writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const meta=read(join(kit,'kit.json')),catalog=join(kit,'catalog')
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
  return verifyDelivery(s.dir,{draft,catalog,budget,installationBytes})
}
async function serverFor(s:Choice,build:string){
  const modulePath='./serve.mjs'
  const {preview}=await import(modulePath)
  const server:Server=preview(join(kit,build),0,undefined,undefined,s.nav)
  await once(server,'listening')
  const address=server.address()
  if(!address||typeof address==='string')throw Error('E_SERVER no preview port')
  const base='http://127.0.0.1:'+address.port
  const url=base+'/?id='+s.id+'&v='+s.v+'&nav=1'
  return {server,base,url}
}
async function previewDraft(s:Choice){
  const {url,server}=await serverFor(s,'dist')
  const frame=createServer((_req,res)=>{
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
    res.end('<meta name="viewport" content="width=device-width, initial-scale=1"><title>草稿预览</title>'+
      '<body style="margin:0;text-align:center;background:#fee1ac;line-height:30px">草稿 · '+s.key+
      '<iframe title="试玩" style="border:0;display:block;width:100%;height:calc(100dvh - 30px)" src="'+url+'"></iframe>')
  }).listen(0,'127.0.0.1')
  frame.on('close',()=>server.close())
  await once(frame,'listening')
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
  save(resolve('selfcheck',s.key+'.capture.json'),{kitHash:process.env.KIT_HASH,hash:result.info.hash,attempt})
  return result.info
}

function selfcheck(s:Choice,doc:Doc,task:string){
  if(!/^[\w.-]{1,96}$/.test(task))throw Error('E_ARGS /task expected controlled task ID')
  const capture=read(resolve('selfcheck',s.key+'.capture.json'))
  if(capture.kitHash!==process.env.KIT_HASH||capture.hash!==doc.info.hash)
    throw Error('E_STALE /preview.webp capture again in a new revision')
  const child=spawnSync(process.execPath,[join(kit,'tools/replay.mjs'),'--id',s.id,'--revision',s.v,
    '--levels',resolve('data/levels'),'--mode','both','--case','all','--viewport','390x844'],{
    encoding:'utf8',env:{...process.env,OPERATOR_TRIAL:'1'}})
  if(child.error)throw child.error
  save(join(attempt,'replay.json'),{stdout:child.stdout,stderr:child.stderr,exitCode:child.status})
  const run=child.stdout.split(/\r?\n/)[0]
  if(child.status!==0||!/^evidence[\\/]replay-[\w-]+$/.test(run))
    throw Error('E_REPLAY '+run+' '+child.stderr+' inspect selfcheck replay.json')
  const path=join(run,'summary.json'),report=read(path)
  const tests=read(join(s.dir,'acceptance.json')).cases.map((c:{id:string})=>'author/'+c.id)
  const want=['mouse','touch'].flatMap(mode=>[...tests,'solution/solve'].map(id=>mode+'/'+id)).sort()
  const seen=report.cases.map((c:any)=>{
    if(c.id!==s.id||c.revision!==s.revision||c.seed!==doc.info.seed||c.result!=='通过')throw Error('E_REPORT '+c.path)
    return c.mode+'/'+c.kind+'/'+c.caseId
  }).sort()
  if(report.buildHash!==meta.players.observe||report.errors.length||JSON.stringify(seen)!==JSON.stringify(want)||
    verify(s).info.hash!==doc.info.hash)throw Error('E_REPORT /cases check input, build and coverage')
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
  if(op==='usage'&&args.length&&new Set(args).size===args.length)
    return deliveryUsage(args.map(key=>verify(selection(key))),installationBytes,budget)
  if(args.length!==(op==='check'?2:1))throw Error('E_ARGS /'+op+' see DELIVERY.md')
  const s=selection(args[0])
  if(op==='source'&&['lab@1','gallery@1'].includes(s.key)){
    mkdirSync(resolve(s.dir,'..'),{recursive:true})
    mkdirSync(s.dir)
    for(const file of ['level','solution','acceptance',...(s.id==='gallery'?['layout']:[])])
      copyFileSync(join(kit,'sources',s.id,s.v,file+'.json'),join(s.dir,file+'.json'),constants.COPYFILE_EXCL)
    return {draft:true,dir:s.dir}
  }
  if(op==='check')return selfcheck(s,verify(s),args[1])
  if(!['preview','cover','draft'].includes(op))throw Error('E_ARGS /'+op+' see DELIVERY.md')
  const doc=verify(s,true)
  save(join(attempt,'draft-navigation.json'),s.nav)
  if(op==='preview')return previewDraft(s)
  if(op==='cover')return capture(s,doc)
  return {draft:true,info:doc.info,capabilities:capabilityReferences(doc.level),
    usage:deliveryUsage([doc],installationBytes,budget)}
}
main().then(value=>{if(value)console.log(JSON.stringify(value,null,2))}).catch(error=>{
  process.exitCode=1
  console.error(String(error))
})
