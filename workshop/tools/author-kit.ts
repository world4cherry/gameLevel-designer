import {existsSync,readdirSync,lstatSync,realpathSync,renameSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {assistLayout} from './layout-assist'
import {auditAuthorCover,readAuthorCover,authorPlan as plan,authorSizes as viewports} from './kit-inspection'
import {execFileSync,spawnSync} from 'node:child_process'
import {workerBudget} from './replay-deadline'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {basename,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {selection,preflight,captureViews,type Choice,type Doc} from './author-capture'
import {capabilityReferences} from '../contracts/validate'
import {deliveryUsage,verifyDelivery} from './production'
import {digest} from './intake-assets'
import {config,settings,measure,subjects} from './author-quality'
import {visualPicks} from './visual-picks'
import {fitMaterials} from './visual-quality-plan'
import {captureVisualViews} from './visual-views'
import {auditVisualViews,visualBases} from './visual-views-audit'
import {captureLayout} from './framing-audit'
import {authorDiagnosis} from './author-diagnosis'
import {authorReview} from './author-review'

const kit=fileURLToPath(new URL('../',import.meta.url))
const [op,...args]=process.argv.slice(2)
const read=(file:string)=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const save=(file:string,value:unknown)=>writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const meta=read(join(kit,'kit.json')),catalog=process.env.CATALOG||join(kit,'catalog')
const installationBytes=Number(process.env.KIT_BYTES)
let budget=process.env.LEVEL_BUDGET===undefined?meta.budget:JSON.parse(process.env.LEVEL_BUDGET)
const attempt=process.env.ATTEMPT!
function verify(s:Choice,draft=false){
  return verifyDelivery(s.dir,{draft,catalog,budget,installationBytes})
}
async function capture(s:Choice,doc:Doc){
  const result=await captureViews(s,doc,verify,{touch:plan.touch,viewports})
  const cover={kitHash:process.env.KIT_HASH!,hash:result.info.hash,attempt:basename(attempt)}
  const captures=result.level.scene.framing?readAuthorCover(result,cover,coverFiles(attempt)).captures:undefined
  save(resolve('selfcheck',s.key+'.capture.json'),{...cover,captures})
  return result.info
}

const attemptId=/^\d{13}-[a-zA-Z0-9]{6}$/
function requirePath(file:string,folder=false){
  const stat=lstatSync(file)
  if(realpathSync(file)!==resolve(file)||!(folder?stat.isDirectory():stat.isFile()&&stat.nlink===1))
    throw Error('E_PATH '+file)
}
function coverFiles(dir:string){
  return (name:string)=>{
    const path=join(dir,name)
    requirePath(path)
    return readFileSync(path)
  }
}
function playerHash(build:string,target:string){
  return execFileSync(process.execPath,[join(kit,'tools/hash.mjs'),build,join(attempt,target+'.tsv')],
    {encoding:'utf8',env:{...process.env,CHECK:'0'}}).split(' ')[0]
}

// Preserve previous derived files and never overwrite the author's sources.
// Models are content-addressed and may be shared with earlier revisions.
async function rebuild(s:Choice,capturing:boolean){
  requirePath(s.dir,true)
  for(const name of readdirSync(s.dir))requirePath(join(s.dir,name))
  const models=resolve('data/models')
  if(existsSync(models)){
    requirePath(models,true)
    for(const name of readdirSync(models))requirePath(join(models,name))
  }
  const archive=join(attempt,'archived')
  mkdirSync(archive)
  const generated=[...['art.json','resources.json','preview.webp'].map(name=>join(s.dir,name)),
    resolve('selfcheck',s.key+'.capture.json')]
  const moved:string[]=[]
  let building=false
  try{
    for(const item of generated)if(existsSync(item)){
      requirePath(item)
      renameSync(item,join(archive,basename(item)))
      moved.push(item)
    }
    building=true
    if(read(join(s.dir,'level.json')).scene?.art){
      const child=spawnSync(process.execPath,[join(kit,'tools/compose.mjs'),s.dir],{encoding:'utf8'})
      if(child.error)throw child.error
      if(child.status!==0)throw Error('E_COMPOSE '+child.stderr)
    }
    const doc=verify(s,true)
    if(!capturing)return doc.info
    save(join(attempt,'draft-navigation.json'),s.nav)
    return await capture(s,doc)
  }catch(error){
    const failed=join(attempt,'failed')
    mkdirSync(failed)
    if(building)for(const item of generated)if(existsSync(item))renameSync(item,join(failed,basename(item)))
    for(const item of moved)renameSync(join(archive,basename(item)),item)
    throw error
  }
}

function logged(dir:string,op:string,key:string){
  const command=read(join(dir,'command.json')),result=read(join(dir,'result.json'))
  if(command.op!==op||!same(command.args,[key])||result.exitCode!==0||result.kitHash!==process.env.KIT_HASH)
    throw Error('E_STALE /'+op+' rerun '+op+' '+key)
  return JSON.parse(result.stdout)
}
function verifyCapture(s:Choice,doc:Doc){
  const capture=read(resolve('selfcheck',s.key+'.capture.json'))
  if(capture.kitHash!==process.env.KIT_HASH||capture.hash!==doc.info.hash||
    !attemptId.test(capture.attempt))throw Error('E_STALE /preview.webp rerun cover')
  const dir=resolve('selfcheck',capture.attempt)
  requirePath(dir,true)
  if(logged(dir,'cover',s.key).hash!==doc.info.hash)throw Error('E_STALE /capture')
  return {capture,observation:auditAuthorCover(doc,capture,coverFiles(dir))}
}

function checkResults(s:Choice,doc:Doc,run:string,capture:any){
  if(!/^evidence\/replay-[\w-]+$/.test(run))throw Error('E_REPLAY /path')
  const path=run+'/summary.json',report=read(path)
  const {binding}=settings('.',s.key,doc)
  if((report.inputHash??null)!==binding.input)throw Error('E_STALE /input 请用当前意图重新 check')
  const tests=read(join(s.dir,'acceptance.json')).cases.map((c:{id:string})=>'author/'+c.id)
  const want=['mouse','touch'].flatMap(mode=>[...tests,'solution/solve'].map(id=>mode+'/'+id))
  const seen=report.cases.map((c:any,i:number)=>{
    if(c.id!==s.id||c.revision!==s.revision||c.seed!==doc.info.seed||c.result!=='通过'||
       c.path!==run+'/case-'+(i+1)+'.json')throw Error('E_REPORT /case '+i)
    const row=read(c.path)
    if(!row.device.endsWith(' '+(c.mode==='mouse'?plan.mouse:plan.touch)+' '+c.mode)||
      row.actual.observedSeed!==doc.info.seed||row.result!=='通过'||row.buildHash!==meta.players.observe||
      row.caseId!==c.caseId||row.seed!==doc.info.seed||row.levelId!==s.id||row.revision!==s.revision)
      throw Error('E_REPORT /device or identity '+c.path)
    for(const ext of ['.frames.json','.png'])requirePath(run+'/case-'+(i+1)+ext)
    return c.mode+'/'+c.kind+'/'+c.caseId
  })
  if(report.buildHash!==meta.players.observe||report.errors.length||!same(seen,want)||
    verify(s).info.hash!==doc.info.hash)throw Error('E_REPORT /cases check input, build and coverage')
  return {schemaVersion:1,role:'author',binding,key:s.key,seed:doc.info.seed,
    path:'data/levels/'+s.id+'/'+s.v,hash:doc.info.hash,files:doc.info.files,models:doc.info.models,
    capabilities:capabilityReferences(doc.level),assets:doc.resources.externalAssets,
    capture,players:meta.players,kitHash:process.env.KIT_HASH,
    selfcheck:{path,sha256:digest(readFileSync(path)),cases:seen,
      runHash:playerHash(run,'run'),captureHash:playerHash(resolve('selfcheck',capture.attempt),'capture')}}
}
function selfcheck(s:Choice,doc:Doc){
  const {capture,observation}=verifyCapture(s,doc)
  const {binding,plan:visual}=settings('.',s.key,doc)
  if(visual.stage==='instance'){
    const quality=measure(doc,visual,meta.players,observation)
    if(quality.status==='fail')throw Error('E_VISUAL 正式实例存在明确违规，请先运行 visual 并修订')
  }
  const child=spawnSync(process.execPath,[join(kit,'tools/replay.mjs'),'--id',s.id,'--revision',s.v,
    '--levels','data/levels','--mode','both','--case','all'],
    {encoding:'utf8',env:{...process.env,OPERATOR_TRIAL:'1'},killSignal:'SIGKILL',
      timeout:workerBudget(read(join(s.dir,'solution.json')),read(join(s.dir,'acceptance.json')))})
  save(join(attempt,'replay.json'),{stdout:child.stdout,stderr:child.stderr,exitCode:child.status,
    error:child.error&&String(child.error)})
  if(child.error)throw child.error
  const run=child.stdout.split(/\r?\n/)[0].replaceAll('\\','/')
  if(child.status!==0)throw Error('E_REPLAY '+run+' '+child.stderr+' inspect selfcheck replay.json')
  if(doc.level.scene.framing&&!same(capture,verifyCapture(s,doc).capture))throw Error('E_CHANGED /capture')
  const proposal=checkResults(s,doc,run,capture)
  if(!same(proposal.binding,binding))throw Error('E_CHANGED /input or visual')
  save(join(attempt,'proposal.json'),proposal)
  return proposal
}

// A previous successful run cannot hide a later failed check of this key.
function verified(s:Choice,doc:Doc){
  const {capture}=verifyCapture(s,doc)
  for(const name of readdirSync('selfcheck').filter(n=>attemptId.test(n)).sort().reverse()){
    const dir=resolve('selfcheck',name)
    requirePath(dir,true)
    if(!existsSync(join(dir,'command.json')))throw Error('E_STALE 未知中断，请重新 check '+s.key)
    const command=read(join(dir,'command.json'))
    if(command.op!=='check'||!same(command.args,[s.key]))continue
    const proposal=logged(dir,'check',s.key)
    const replay=read(join(dir,'replay.json'))
    const run=replay.stdout.split(/\r?\n/)[0].replaceAll('\\','/')
    if(replay.exitCode!==0||!same(proposal,read(join(dir,'proposal.json')))||
      !same(proposal,checkResults(s,doc,run,capture)))
      throw Error('E_STALE /proposal rerun cover and check')
    return proposal
  }
  throw Error('E_MISSING /check run check '+s.key)
}

async function main(){
  if(!attemptId.test(basename(attempt))||resolve(attempt)!==resolve('selfcheck',basename(attempt))||
    !process.env.KIT_HASH)throw Error('E_PATH run via level CLI')
  requirePath(attempt,true)
  if(op==='preflight'&&(!args.length||args.length===1&&args[0]==='--static')){
    return preflight(!!args.length,catalog,installationBytes,budget,meta.players)
  }
  if(op==='diagnose'&&args.length===2&&args[1]==='--review'){
    const result=authorReview(selection(args[0]),basename(attempt),{
      version:read(join(kit,'package.json')).version,toolHash:process.env.KIT_HASH,
      defaultBudget:meta.budget,installationBytes,catalog,players:meta.players,
      // Only this short-lived reader defers the normal budget binding until
      // history has been recovered. Reuse the same capture and check guards.
      activate(hash,limits){process.env.KIT_HASH=hash;budget=limits},
      verify,verifyCapture,verified
    })
    save(join(attempt,'review.json'),result)
    return result
  }
  if(args.length!==1)throw Error('E_ARGS /'+op+' expected one level key')
  const s=selection(args[0])
  if(op==='diagnose'){
    const result=authorDiagnosis(s.key,process.cwd(),basename(attempt))
    save(join(attempt,'diagnosis.json'),result)
    return result
  }
  if(op==='fit'){
    const query=config('.',s.key,'fit')
    if(!query.hash)throw Error('E_FIT 请先填写 selfcheck/'+s.key+'.fit.json')
    const result=fitMaterials(read(join(catalog,'assets.json')),query.value)
    save(join(attempt,'fit.json'),result)
    return result
  }
  if(op==='compose'||op==='cover')return rebuild(s,op==='cover')
  if(op==='check')return selfcheck(s,verify(s))
  if(op==='verified')return verified(s,verify(s))
  const doc=verify(s,true)
  if(['inputs','visual','views','review-art'].includes(op)){
    const {plan:visual,inputs,binding}=settings('.',s.key,doc)
    if(op==='inputs'){
      save(join(attempt,'inputs.json'),inputs)
      return inputs
    }
    const {capture,observation}=op==='review-art'||existsSync(resolve('selfcheck',s.key+'.capture.json'))?
      verifyCapture(s,doc):{capture:undefined,observation:undefined}
    const picks=op==='review-art'&&visual.stage==='instance'?
      visualPicks('.',doc,verified(s,doc),process.env.KIT_HASH!,meta.players,binding):undefined
    const quality=measure(doc,visual,meta.players,observation,picks?.hits)
    save(join(attempt,'visual.json'),quality)
    if(op==='visual')return quality
    const objectIds=subjects(quality,visual)
    if(op==='review-art'&&(!objectIds.length||visual.stage==='graybox'||!visual.instances.length))
      throw Error('E_VISUAL 送审前请先指定样板、阶段和对应对象')
    const bases=visualBases(quality.objects,doc.level)
    await captureVisualViews(s,doc,{attempt,players:meta.players,objectIds,bases})
    const bytes=readFileSync(join(attempt,'visual-views.json'))
    const manifest=auditVisualViews(attempt,JSON.parse(bytes.toString()),{key:s.key,hash:doc.info.hash,
      seed:doc.info.seed,kitHash:process.env.KIT_HASH!,players:meta.players,objectIds,bases,scene:doc.level.scene,
      ...captureLayout(doc)})
    const current=verify(s,op!=='review-art')
    if(current.info.hash!==doc.info.hash||!same(binding,settings('.',s.key,current).binding))
      throw Error('E_CHANGED /visual 请重新采集')
    if(capture&&doc.level.scene.framing&&!same(capture,verifyCapture(s,current).capture))throw Error('E_CHANGED /capture')
    const result={schemaVersion:1,key:s.key,hash:doc.info.hash,stage:visual.stage,binding,
      kitHash:process.env.KIT_HASH,players:meta.players,capture,
      picks,views:manifest.views.length,viewHash:digest(bytes),qualityHash:digest(readFileSync(join(attempt,'visual.json'))),
      objects:objectIds,visual:quality.status,status:op==='views'?'已采集':'待工作台复核'}
    save(join(attempt,'submission.json'),result)
    return result
  }
  if(op==='layout'){
    const input=resolve('selfcheck/layout-plan.json')
    const result=assistLayout(doc,existsSync(input)?read(input):undefined)
    save(join(attempt,'layout-result.json'),result)
    return result
  }
  const usage=deliveryUsage([doc],installationBytes,budget)
  if(op==='usage')return usage
  if(op==='draft'){
    const {plan:visual,inputs,binding}=settings('.',s.key,doc)
    return {draft:true,info:doc.info,capabilities:capabilityReferences(doc.level),usage,binding,
      inputs,visual:{stage:visual.stage,status:binding.visual?measure(doc,visual,meta.players).status:'待补样板'}}
  }
  throw Error('E_ARGS /'+op+' unknown command')
}
main().then(value=>{if(value)console.log(JSON.stringify(value,null,2))}).catch(error=>{
  process.exitCode=1
  console.error(String(error))
})
