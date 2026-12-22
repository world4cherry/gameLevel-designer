import {existsSync,lstatSync,mkdirSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {resolve,join,relative,sep} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {verifyDelivery} from '../../tools/production'
import {settings,measure,subjects} from '../../tools/author-quality'
import {auditVisualViews,visualBases} from '../../tools/visual-views-audit'
import {visualPicks} from '../../tools/visual-picks'
import {auditInspection} from '../../tools/kit-inspection'
import {sha,json,file,tree,manifest as fileManifest} from '../catalog/manifest'
import type {Mode} from '../shared/types'

export type ArtOptions={home:string,mode:Mode,project:string,key:string,build:string}
const hash=(x:unknown)=>sha(JSON.stringify(x))
const assert=(ok:unknown,where:string)=>{if(!ok)throw Error('无法核对美术证据，请检查 '+where)}
const regular=(p:string)=>{
  assert(lstatSync(p).nlink===1,p.split(sep).at(-1)!)
  return file(p)
}
const read=(p:string)=>json(regular(p))
function folder(p:string){
  assert(lstatSync(p).isDirectory()&&realpathSync(p)===resolve(p),'目录')
  return p
}

// Only the operator supplies this trusted build directory. Do not import
// modules, execute scripts or use approval flags from an author project.
function trusted(build:string){
  const meta=read(join(build,'build.json'))
  assert(/^\d+\.\d+\.\d+(-rc\.\d+)?$/.test(meta.version)&&meta.origin.branch==='main','构建记录')
  const root=folder(join(build,'AI-Level-Authoring-v'+meta.version))
  const contents=regular(join(root,'CONTENTS.sha256'))
  assert(sha(contents)===meta.contents,'内容清单')
  const fixed=regular(join(root,'runtime-manifest.json'))
  assert(contents.toString().split('\n').includes(sha(fixed)+'  runtime-manifest.json'),'固定清单')
  const manifest=json(fixed)
  const inventory:Record<string,unknown>={}
  function visit(p:string){
    for(const f of readdirSync(folder(p),{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
      const path=join(p,f.name)
      if(f.isDirectory())visit(path)
      else{
        const key=relative(root,path).split(sep).join('/')
        const bytes=regular(path)
        inventory[key]=[bytes.length,sha(bytes)]
      }
    }
  }
  for(const d of ['runtime','licenses','tools','node_modules/playwright','node_modules/playwright-core'])visit(join(root,d))
  assert(same(inventory,manifest)&&same(read(join(root,'runtime/kit.json')).players,meta.players),'工具包与播放器')
  return {kit:hash(inventory),players:meta.players as Record<string,string>,version:String(meta.version),
    catalog:join(root,'runtime/catalog'),zip:String(meta.sha256)}
}

function locate(work:string,key:string,op='review-art'){
  for(const name of readdirSync(work).filter(n=>/^\d{13}-[a-zA-Z0-9]{6}$/.test(n)).sort().reverse()){
    const path=folder(join(work,name))
    const cmd=read(join(path,'command.json'))
    if(cmd.op===op&&same(cmd.args,[key])){
      const result=read(join(path,'result.json'))
      assert(result.exitCode===0&&same(JSON.parse(result.stdout),read(join(path,op==='check'?'proposal.json':'submission.json'))),'最新送审结果')
      return path
    }
  }
  throw Error('未找到送审记录，请先运行 review-art')
}

export function openArt(options:ArtOptions){
  const {key,mode}=options
  const match=/^([a-zA-Z0-9][a-zA-Z0-9_.-]{0,95})@([1-9]\d{0,9})$/.exec(key)
  if(!match||match[1].endsWith('.'))throw Error('请提供完整项目编号和修订')
  const [,id,rev]=match
  const project=folder(resolve(options.project)),build=folder(resolve(options.build))
  const home=resolve(options.home,'art-review',mode)
  const inside=(a:string,b:string)=>a===b||b.startsWith(a+sep)
  for(const root of [project,build]){
    const a=root.toLowerCase(),b=home.toLowerCase()
    assert(!inside(a,b)&&!inside(b,a),'审批库必须独立于作者项目和发行包')
  }
  const release=trusted(build)
  const work=folder(join(project,'selfcheck'))
  const dir=folder(join(project,'data/levels',id,rev))
  function inspect(){
    const attempt=locate(work,key)
    const submission=read(join(attempt,'submission.json'))
    const doc=verifyDelivery(dir,{catalog:release.catalog})
    const {plan,binding}=settings(project,key,doc)
    assert(plan.stage!=='graybox'&&plan.instances.length>0,'样板范围')
    const budget=join(project,'budget.json')
    const kitHash=existsSync(budget)?sha(release.kit+JSON.stringify(read(budget))):release.kit
    const cap=read(join(work,key+'.capture.json'))
    assert(cap.hash===doc.info.hash&&cap.kitHash===kitHash&&/^\d{13}-[a-zA-Z0-9]{6}$/.test(cap.attempt)&&
      same(cap,submission.capture),'关卡采集')
    const capture=folder(join(work,cap.attempt))
    // Author reports carry public-facing limits. Recompute the entire report,
    // including that wording, using the same audience as the author build.
    const images=tree(capture)
    const coverHash=fileManifest(images).hash
    assert(images.get('release.webp')?.equals(doc.data.get('preview.webp')!),'采集封面')
    const inspections=['390x844','1280x720','360x800','430x932'].map(size=>{
      for(const tag of ['layout','overlay'])
        assert(images.get(tag+'-'+size+'.png')?.length,'采集图 '+tag+' '+size)
      const bytes=images.get('inspection-'+size+'.json')!
      const record=json(bytes)
      auditInspection(doc,size,record,'author')
      return record
    })
    const observation=inspections[0]
    let picks,runHash
    if(plan.stage==='instance'){
      const check=locate(work,key,'check')
      const proposal=read(join(check,'proposal.json'))
      assert(same(proposal.capture,cap),'当前采集和输入回放')
      picks=visualPicks(project,doc,proposal,kitHash,release.players,binding)
      // visualPicks checked the relative summary path and project identity.
      runHash=fileManifest(tree(resolve(project,proposal.selfcheck.path,'..'))).hash
      assert(proposal.selfcheck.runHash===runHash&&proposal.selfcheck.captureHash===coverHash,'完整回放和采集目录')
    }
    assert(same(picks,submission.picks),'实际拾取证据')
    const quality=measure(doc,plan,release.players,observation.observation,picks?.hits)
    const result=regular(join(attempt,'visual.json'))
    assert(sha(result)===submission.qualityHash&&same(json(result),JSON.parse(JSON.stringify(quality))),'几何测量')
    const bytes=regular(join(attempt,'visual-views.json'))
    const objectIds=subjects(quality,plan)
    assert(submission.schemaVersion===1&&submission.key===key&&submission.hash===doc.info.hash&&
      same(binding,submission.binding)&&submission.stage===plan.stage&&same(submission.objects,objectIds)&&
      submission.kitHash===kitHash&&same(submission.players,release.players)&&sha(bytes)===submission.viewHash,'送审清单')
    const manifest=auditVisualViews(attempt,json(bytes),{key,hash:doc.info.hash,seed:doc.info.seed,
      kitHash,players:release.players,objectIds,bases:visualBases(quality.objects,doc.level),scene:doc.level.scene})
    const proof=hash([release.zip,submission,coverHash,runHash??null])
    return {submission,quality,manifest,proof,attempt,plan}
  }
  return createReview(home,mode,key,release,inspect)
}

type Evidence={proof:string,submission:{hash:string},attempt:string,plan:ReturnType<typeof settings>['plan'],
  quality:ReturnType<typeof measure>,manifest:ReturnType<typeof auditVisualViews>}
type Decision={index:number,previous:string,mode:Mode,proof:string,key:string,action:'confirm'|'return',
  target:string,sample:string,sampleId:string,specimen:string,zip:string,player:string,stage:string,fingerprint:string,reviewer:string,note:string,at:string}

export function createReview(home:string,mode:Mode,key:string,release:{zip:string,players:Record<string,string>,version:string},
  inspect:()=>Evidence){
  // Decisions live outside the author workspace. A stale UI cannot overwrite a newer decision.
  function history(){
    if(!existsSync(home))return []
    const rows:Decision[]=[]
    for(const name of readdirSync(folder(home)).sort()){
      const index=rows.length+1
      assert(name===String(index).padStart(8,'0')+'.json','美术复核序号')
      const row:Decision=read(join(home,name))
      assert(row.mode===mode&&row.index===index&&row.previous===hash(rows.at(-1)??null),'美术复核记录')
      rows.push(row)
    }
    return rows
  }
  function state(){
    const {proof,quality,manifest,plan,submission}=inspect()
    const all=history(),recent=[...all].reverse(),player=hash(release.players)
    const sampleStage=plan.stage==='sample'
    const missing=quality.objects.filter(o=>!plan.instances.some(i=>i.id===o.id)).map(o=>o.id)
    const rows=plan.instances.map(instance=>{
      const {id}=instance
      const object=quality.objects.find(o=>o.id===id)
      const sample=plan.samples.find(s=>s.id===instance.sample)
      if(!sample||!object?.sampleHash||!object.fingerprint||!object.specimenHash)throw Error('样板未对应对象 '+id)
      const decisions=recent.filter(r=>r.key===key&&r.target===id&&r.stage===plan.stage)
      const last=decisions[0]
      const decision=last?.proof===proof?last:undefined
      const previousSample=recent.find(r=>r.stage==='sample'&&r.key.split('@')[0]===key.split('@')[0]&&
        r.zip===release.zip&&r.player===player&&r.sampleId===sample.id)
      const reference=previousSample?.sample===object.sampleHash&&previousSample.specimen===object.specimenHash?
        previousSample:undefined
      const issues=quality.issues.filter(i=>i.id===id&&i.code!=='unapproved')
      const blocked=issues.some(i=>i.status==='fail')||(!sampleStage&&reference?.action!=='confirm')
      const previous=recent.find(r=>r.key.split('@')[0]===key.split('@')[0]&&r.target===id&&r.stage===plan.stage)
      const changed=!!previous&&previous.fingerprint!==object.fingerprint
      const componentValid=previous?.action==='confirm'&&!blocked&&!changed&&previous.zip===release.zip&&
        previous.specimen===object.specimenHash&&previous.sample===object.sampleHash&&previous.player===player&&
        (sampleStage?reference?.action==='confirm':!!reference&&previous.index>reference.index)
      const valid=decision?.action==='confirm'&&!blocked&&decision.zip===release.zip&&
        decision.specimen===object.specimenHash&&decision.sample===object.sampleHash&&decision.player===player&&
        (sampleStage?reference?.action==='confirm':!!reference&&decision.index>reference.index)
      return {id,sample,hash:object.sampleHash,object,
        checks:quality.checks.filter(i=>i.id===id&&i.code!=='unapproved'),issues,reference,blocked,changed,decision,componentValid,
        status:valid?'已确认':decision?.action==='return'?'已退回':blocked?'受阻':componentValid?'单件已核，场景待审':changed?'变更待复核':'待复核'}
    })
    const complete=rows.length>0&&rows.every(r=>r.status==='已确认')
    const eligible=mode==='正式'&&complete&&!sampleStage&&!missing.length&&quality.status!=='fail'
    return {key,mode,version:release.version,proof,contentHash:submission.hash,player,stage:plan.stage,rows,missing,
      eligible,complete,seq:all.length,history:recent.filter(r=>r.key===key),views:manifest.views}
  }
  function decide(body:any){
    const current=state(),row=current.rows.find(o=>o.id===body.target)
    if(!row||body.proof!==current.proof||body.seq!==current.seq)throw Error('证据或决定已变化，请刷新')
    if(!['confirm','return'].includes(body.action)||body.action==='confirm'&&row.blocked)
      throw Error('未满足样板或几何条件，不能确认')
    if(typeof body.note!=='string'||!body.note.trim()||body.note.length>1200||
       typeof body.reviewer!=='string'||!body.reviewer.trim()||body.reviewer.length>80)
      throw Error('请填写复核人和具体依据')
    const rows=history()
    if(rows.length!==current.seq)throw Error('记录已更新，请刷新')
    const index=rows.length+1
    const record:Decision={index,previous:hash(rows.at(-1)??null),key,mode,stage:current.stage,
      action:body.action,target:row.id,sample:row.hash,sampleId:row.sample.id,specimen:row.object.specimenHash,zip:release.zip,player:current.player,
      fingerprint:row.object.fingerprint,proof:current.proof,reviewer:body.reviewer.trim(),note:body.note.trim(),at:new Date().toISOString()}
    mkdirSync(home,{recursive:true})
    writeFileSync(join(folder(home),String(index).padStart(8,'0')+'.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'})
    return state()
  }
  let cache:Evidence|undefined
  function image(proof:string,index:number,overlay:boolean){
    if(!cache||cache.proof!==proof)cache=inspect()
    if(cache.proof!==proof||!Number.isSafeInteger(index)||index<0)throw Error('请刷新图像')
    const view=cache.manifest.views[index]
    if(!view)throw Error('未登记该画面')
    const item=overlay?view.overlay:view.image
    const bytes=regular(join(cache.attempt,item.file))
    assert(sha(bytes)===item.sha256,'图像摘要')
    return bytes
  }
  return {state,decide,image}
}
export type ReviewState=ReturnType<ReturnType<typeof createReview>['state']>
