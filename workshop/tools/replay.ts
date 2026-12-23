declare const __AUTHOR_KIT__: boolean
import {execFileSync} from 'node:child_process'
import {copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import type {Server} from 'node:http'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium,type Browser} from 'playwright'
import {validate,validateCaseReport} from '../contracts/validate'
import {validateArt} from '../contracts/art'
import {assess,options,plan,requireInteraction,type Options,type Selection,type Trial} from './replay-core'
import {drive,recorder} from './replay-browser'
import {bounded,cleanupMs,diagnosticsMs} from './replay-deadline'
import {checkInput} from './input-proof'
import {captureFailure} from './replay-failure'
import {diagnoseInput,readIntents,type Intent} from './input-diagnosis'

const parse=(bytes:Buffer)=>JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''))
// The read-only operator package is mounted separately from the run directory.
const kit=import.meta.url.endsWith('/replay.mjs')?fileURLToPath(new URL('../',import.meta.url)):undefined
const kitRoot=kit??'.'
const kitTrial=!!kit&&process.env.OPERATOR_TRIAL==='1'
const save=(path:string,value:unknown)=>writeFileSync(path,JSON.stringify(value,null,2)+'\n')
function manifest(root:string,out:string,...paths:string[]){
  return execFileSync(process.execPath,[resolve(kitRoot,'tools/hash.mjs'),root,out,...paths],
    {encoding:'utf8',env:{...process.env,CHECK:'0'}}).split(' ')[0]
}
function sourceFile(path:string){
  if(realpathSync(path)!==path) throw Error('E_PATH '+path)
  return path
}

mkdirSync('evidence',{recursive:true})
const run=mkdtempSync('evidence/replay-'+Date.now()+'-')
console.log(run)
const summary={
  inputHash:null as string|null,
  job:process.env.WORKSHOP_JOB,
  scope:'开发自检',command:process.argv.slice(2),runtimeVersion:parse(readFileSync(resolve(kitRoot,'package.json'))).version,
  commit:'',dirty:false,buildHash:'',levels:'',cases:[] as object[],errors:[] as string[]
}
const flush=()=>save(run+'/summary.json',summary)
function failure(e:unknown){
  summary.errors.push(String(e))
  console.error(String(e))
  process.exitCode=1
  flush()
}

// Snapshot exactly the selected public data. The server whitelist exposes only
// level/art/model files, never the authored actions, expected values or reports.
function prepare(sel:Selection,opts:Options,index:number){
  const sub=sel.id+'/'+sel.revision
  const inputs:Record<string,Buffer>={}
  function read(name:string){
    const path=resolve(opts.levels,sub,name+'.json')
    try{
      inputs[name]=readFileSync(sourceFile(path))
      return parse(inputs[name])
    }catch(e){throw Error('E_FILE '+path+' '+String(e))}
  }
  const source=read('level')
  const suite=plan(sel,opts,source,opts.kind==='author'?undefined:read('solution'),
    opts.kind==='solution'?undefined:read('acceptance'))
  const dir=run+'/levels/'+sub
  mkdirSync(dir,{recursive:true})
  const paths:string[]=[]
  for(const [key,doc] of Object.entries(suite.documents)){
    const name='levels/'+sub+'/'+key+'.json'
    if(source.seed===suite.level.seed) writeFileSync(run+'/'+name,inputs[key])
    else save(run+'/'+name,doc)
    paths.push(name)
  }
  if(suite.level.scene.art){
    const art=read('art')
    validateArt(art,suite.level)
    writeFileSync(dir+'/art.json',inputs.art)
    paths.push('levels/'+sub+'/art.json')
    mkdirSync(run+'/models',{recursive:true})
    for(const asset of art.assets){
      const name='models/'+asset.sha256+'.glb'
      copyFileSync(sourceFile(resolve(opts.levels,'..',name)),run+'/'+name)
      paths.push(name)
    }
  }
  const list=run+'/content-'+index+'.tsv'
  let intents:Intent[]=[]
  if(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__){
    const file=resolve('selfcheck',sel.id+'@'+sel.revision+'.input.json')
    if(existsSync(file)){
      const stat=lstatSync(sourceFile(file))
      if(!stat.isFile()||stat.nlink!==1)throw Error('E_PATH /selfcheck/input')
      const bytes=readFileSync(file)
      writeFileSync(run+'/input.json',bytes,{flag:'wx'})
      summary.inputHash=createHash('sha256').update(bytes).digest('hex')
      intents=readIntents(suite.level,suite.trials,parse(bytes))
    }
  }
  return {...suite,list,intents,contentHash:manifest(run,list,...paths)}
}

async function replay(browser:Browser,base:string,suite:ReturnType<typeof prepare>,test:Trial,mode:string,opts:Options){
  const touch=mode==='touch',viewport=touch||opts.viewport==='390x844'?{width:390,height:844}:{width:1280,height:720}
  const page=await bounded(browser.newPage({viewport,hasTouch:touch,isMobile:touch,serviceWorkers:'block'}),
    performance.now()+30000,'E_LOAD /page timeout',()=>{void browser.close().catch(()=>{})})
  page.setDefaultTimeout(12000)
  const {level}=suite
  const prefix=run+'/case-'+(summary.cases.length+1)
  const log=recorder(page,level),errors:string[]=[],requests:object[]=[],failures:string[]=[]
  const start=performance.now()
  let code:string|null=null,ready=false
  let measured:object={}
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('response',r=>{
    const path=new URL(r.url()).pathname
    requests.push({path,status:r.status()})
    if(!r.ok()) errors.push(r.status()+' '+path)
  })
  try{
    const loading=<T>(op:Promise<T>)=>bounded(op,performance.now()+30000,'E_LOAD /ready timeout',log.quarantine)
    await loading(page.goto(base+'?id='+level.id+'&v='+level.revision+(kitTrial?'&nav=1':'')))
    await loading(page.waitForSelector('canvas[data-ready],dialog[open]'))
    if(!await loading(page.locator('canvas[data-ready]').count()))
      throw Error('E_LOAD '+await loading(page.locator('dialog').innerText()))
    ready=true
    const offset=test.kind==='solution'?opts.offset:0
    await drive(page,touch,test,offset,log)
  }catch(e){
    code=String(e).match(/\bE_[A-Z_]+\b/)?.[0]??(ready?'E_INPUT':'E_LOAD')
    failures.push(String(e))
  }
  const elapsedMs=performance.now()-start,actionMs=log.actionMs
  let observationError:string|undefined
  try{
    const state=await log.capture()
    if(state.seed!==level.seed) throw Error('E_TRACE /seed mismatch')
    if(!state.frames?.length||state.frames.some((f:any)=>!Array.isArray(f.objects)||!f.objects.length))
      throw Error('E_TRACE /frames/objects missing')
    if(state.tick!==state.frames.at(-1)?.tick) throw Error('E_TRACE /tick mismatch')
    if(!Array.isArray(state.input)) throw Error('E_TRACE /input missing')
    const result=assess(state.frames,test.expected)
    measured=result.actual
    if(!code&&test.kind==='solution') requireInteraction(state.frames,state.input,result.actual.firstSettlementTick)
    if(!code)checkInput({...state,dispatch:log.input,timing:log.timing,timeline:log.timeline},
      mode,test.kind==='solution'?opts.offset:0,test,actionMs!,viewport)
    if(!code&&result.failures.length){
      code='E_ASSERT'
      failures.push(...result.failures)
    }
  }catch(e){
    observationError=String(e)
    // The first capture can precede the next draw. Preserve that fact in
    // the checkpoint. A pending draw alone is not a second input failure.
    if(!code||!observationError.startsWith('Error: E_TRACE /draws/received '))failures.push(observationError)
    code??=observationError.includes('E_INTERACTION')?'E_INTERACTION':'E_TRACE'
  }
  const evidence=[prefix+'.frames.json',suite.list,run+'/build.tsv']
  const execution=summary.job?summary.job+'/'+summary.cases.length:undefined
  let diagnosis:ReturnType<typeof diagnoseInput>|undefined
  const trace=()=>({...log.state,requests,errors,dispatch:log.input,timing:log.timing,timeline:log.timeline,execution,diagnosis})
  try{
    diagnosis=diagnoseInput(trace(),test,viewport,failures[0],suite.intents)
    if(!code&&diagnosis.firstError){
      const {reason,step}=diagnosis.firstError
      code=['incomplete-window','inconsistent-ray','viewport-changed','dispatch-missing','receipt-missing',
        'receipt-unmatched','cancelled'].includes(reason)?'E_TRACE':'E_INTENT'
      failures.push(code+' '+(step===null?'/observeMs':'/steps/'+step)+' '+reason)
    }
  }catch(e){
    code??='E_TRACE'
    failures.push('E_TRACE /diagnosis '+String(e))
  }
  let failureCapture:Awaited<ReturnType<typeof captureFailure>>|undefined
  async function checkpoint(errorCode:string){
    const path=prefix+'.first-error.json'
    const capture=await captureFailure(path,trace(),{errorCode,firstFailure:failures[0],elapsedMs,observationError},
      async(received,timeout)=>{
        await bounded(page.waitForFunction(seq=>(window as any).observe(-1,-1).draws.at(-1)?.received>=seq,
          received,{timeout,polling:'raf'}),performance.now()+timeout,'E_TRACE /checkpoint timeout',log.quarantine)
        // The recorder appends actual samples and reruns full validation.
        return log.capture()
      })
    evidence.push(path)
    if(capture.status==='missing'&&'reason' in capture)failures.push('E_TRACE /draws/received '+capture.reason)
    return capture
  }
  if(code)failureCapture=await checkpoint(code)
  try{
    if(log.abandoned)throw Error('E_SCREENSHOT /page quarantined')
    const png=await bounded(page.screenshot({timeout:diagnosticsMs}),performance.now()+diagnosticsMs,
      'E_SCREENSHOT /page timeout',log.quarantine)
    writeFileSync(prefix+'.png',png,{flag:'wx'})
    evidence.push(prefix+'.png')
  }catch(e){
    code??='E_SCREENSHOT'
    failures.push(String(e))
  }
  // Keep clock probes outside the verdict, observation and screenshot.
  const dispatchClock=await log.calibrate()
  try{await bounded(page.close(),performance.now()+cleanupMs,'E_BROWSER /page close timeout')}
  catch(e){
    code??='E_BROWSER'
    failures.push(String(e))
  }
  if(errors.length){
    code??='E_BROWSER'
    failures.push(...errors)
  }
  if(code&&!failureCapture)failureCapture=await checkpoint(code)
  if(dispatchClock?.bounds&&diagnosis){
    // Calibrate after the trial. Never use a later covering draw to replace
    // the verdict or its original observation window.
    const {events,risks}=diagnoseInput({...trace(),dispatchClock},test,viewport,failures[0],suite.intents)
    diagnosis={...diagnosis,events,risks}
  }
  writeFileSync(evidence[0],JSON.stringify({...trace(),failureCapture,dispatchClock}))
  const report={
    schemaVersion:1,levelId:level.id,revision:level.revision,seed:level.seed,
    runtimeVersion:summary.runtimeVersion,commit:summary.commit,buildHash:summary.buildHash,
    device:(process.env.WORKSHOP_BROWSER_PATH?'Chromium ':'Edge ')+browser.version()+' '+viewport.width+'x'+viewport.height+' '+mode,
    caseId:test.id,input:log.input,expected:{...test.expected,timeoutMs:test.timeoutMs,observeMs:test.observeMs},
    actual:{...measured,kind:test.kind,contentHash:suite.contentHash,actionMs,samples:log.state?.input,
      observedSeed:log.state?.seed,firstInputError:diagnosis?.firstError},
    result:code?'失败':'通过',errorCode:code,evidence,elapsedMs,manual:[],failures
  }
  const path=prefix+'.json'
  save(path,report)
  const expectedTimeout=test.kind==='probe'&&code==='E_TIMEOUT'&&failures.length===1
  summary.cases.push({execution,path,id:level.id,revision:level.revision,seed:level.seed,mode,kind:test.kind,
    caseId:test.id,result:report.result,code,expectedTimeout,firstFailure:failures[0],
    inputReason:diagnosis?.firstError?.reason,inputStep:diagnosis?.firstError?.step})
  if(test.kind==='author') validateCaseReport(report,level,suite.documents.acceptance)
  else validate('Report',report,level)
  console.log(level.id,level.revision,level.seed,mode,test.kind,test.id,report.result,failures[0]??'',path)
  if(test.kind==='probe'?!expectedTimeout:!!code) process.exitCode=1
  flush()
}

async function main(){
  const opts=options(summary.command)
  summary.levels=opts.levels
  if(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__){
    if(!kitTrial||!process.env.KIT_HASH)throw Error('E_SCOPE run via check')
    summary.commit='kit-'+process.env.KIT_HASH
  }else if(kit){
    const origin=parse(readFileSync(resolve(kit,'public/origin.json')))
    summary.commit=origin.commit
    summary.dirty=origin.dirty
  }else if(process.env.WORKSHOP_APPROVED_ORIGIN){
    const origin=JSON.parse(process.env.WORKSHOP_APPROVED_ORIGIN)
    summary.commit=origin.commit
    summary.dirty=origin.dirty
  }else{
    summary.commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
    summary.dirty=!execFileSync('git',['ls-files','index.html'],{encoding:'utf8'}).trim()||!!execFileSync('git',['status','--porcelain','--','.','../production'],{encoding:'utf8'}).trim()
  }
  const observe=resolve(kitRoot,'dist-test')
  summary.buildHash=manifest(observe,run+'/build.tsv')
  process.env.LEVELS=resolve(run,'levels')
  const modulePath='./serve.mjs'
  const {preview,browserReady}=await import(modulePath)
  if(kitTrial&&opts.selections.length!==1)throw Error('E_SCOPE /selections single draft only')
  const selected=opts.selections[0]
  const nav=kitTrial?{schemaVersion:1,defaultKey:selected.id+'@'+selected.revision,
    entries:[{...selected,label:selected.id}]}:undefined
  const server:Server=preview(observe,0,undefined,undefined,nav??(
    typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?undefined:process.env.WORKSHOP_APPROVED_NAV?JSON.parse(process.env.WORKSHOP_APPROVED_NAV):undefined))
  let browser:Browser|undefined
  try{
    await browserReady(server)
    const address=server.address()
    if(!address||typeof address==='string') throw Error('E_SERVER /port')
    const base='http://127.0.0.1:'+address.port+'/'
    for(const [index,sel] of opts.selections.entries()){
      try{
        const suite=prepare(sel,opts,index)
        browser??=await chromium.launch(process.env.WORKSHOP_BROWSER_PATH?{executablePath:process.env.WORKSHOP_BROWSER_PATH}:{channel:'msedge'})
        for(const mode of opts.modes) for(const test of suite.trials)
          await replay(browser,base,suite,test,mode,opts)
      }catch(e){failure(sel.id+'/'+sel.revision+' '+String(e))}
    }
  }finally{
    server.close()
    if(browser)await bounded(browser.close(),performance.now()+cleanupMs,'E_BROWSER /browser close timeout')
  }
}
await main().catch(failure).finally(flush)
// The worker has already flushed the original failure. A broken Playwright
// transport must not hold this dedicated CLI process open indefinitely.
if(process.exitCode)setTimeout(()=>process.exit(1),cleanupMs).unref()
