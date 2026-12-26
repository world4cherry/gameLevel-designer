import {lstatSync,readdirSync,realpathSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {crc32} from 'node:zlib'
import {verifyDelivery} from '../../tools/production'
import {checkCapture} from '../../tools/trace-audit'
import {assess} from '../../tools/replay-core'
import {auditAuthorCover,auditInspection} from '../../tools/kit-inspection'
import {measure,settings} from '../../tools/author-quality'
import type {Issue} from '../../tools/layout-inspect'
import {file,json,sha} from '../catalog/manifest'
import type {Details} from '../shared/batch-types'

type Task={mode:string,viewport:string,caseId:string,kind:string}
export type TransferInfo={
  key:string,id:string,revision:number,seed:number,sha256:string
  kit:{version:string,digest:string,players:Record<string,string>}
  files:{name:string,bytes:number,sha256:string}[]
  tasks:Task[]
}
type Evidence={details:Details,files:Map<string,Buffer>}
type Doc=ReturnType<typeof verifyDelivery>
const sizes=['1280x720','390x844','360x800','430x932']
const attemptId=/^\d{13}-[a-zA-Z0-9]{6}$/
const code=(value:unknown)=>typeof value==='string'&&/^E_[A-Z0-9_]{1,40}$/.test(value)?value:''
function expectValid(value:unknown):asserts value{
  if(!value)throw Error('E_EVIDENCE')
}
function folder(path:string){
  expectValid(lstatSync(path).isDirectory()&&realpathSync.native(path)===resolve(path))
  return path
}
function bytes(path:string){
  const stat=lstatSync(path)
  expectValid(stat.nlink===1&&stat.size>0&&stat.size<=64*1024**2)
  return file(path)
}
const read=(path:string)=>json(bytes(path))
function image(path:string,size:string,b:Buffer=bytes(path)){
  expectValid(b.readUInt32BE(16)+'x'+b.readUInt32BE(20)===size&&b.subarray(-12).toString('hex')==='0000000049454e44ae426082')
  checkCapture(b)
  for(let pos=8;pos<b.length;){
    const end=pos+8+b.readUInt32BE(pos)
    expectValid(end+4<=b.length&&crc32(b.subarray(pos+4,end))===b.readUInt32BE(end))
    pos=end+4
  }
  return b
}

function checkReplayFiles(dir:string,prefix:string,stem:string,task:Task,test:any){
  const {actual}=test
  expectValid(Array.isArray(test.evidence)&&['.png','.frames.json'].every(ext=>test.evidence.includes(prefix+'/'+stem+ext)))
  image(join(dir,stem+'.png'),task.viewport)
  const trace=read(join(dir,stem+'.frames.json'))
  expectValid(trace.raw?.id===test.levelId&&trace.raw.revision===test.revision&&
    trace.seed===test.seed&&trace.seed===actual.observedSeed&&
    Array.isArray(trace.input)&&same(trace.input,actual.samples)&&trace.raw.received===trace.input.length&&
    trace.input.every((e:any,i:number)=>e.seq===i+1&&Number.isSafeInteger(e.tick)&&e.tick>=0&&e.tick<=trace.tick)&&
    Array.isArray(trace.dispatch)&&same(trace.dispatch,test.input)&&
    Array.isArray(trace.frames)&&trace.frames.length>0&&trace.tick===trace.frames.at(-1).tick&&
    trace.frames.every((f:any,i:number)=>f.tick===i&&Array.isArray(f.objects)&&f.objects.length>0))
  // Failure capture can append diagnostic frames after the original verdict.
  // A passing case must match exactly, including the final measured tick.
  expectValid(trace.tick===actual.tick||(test.result==='失败'&&trace.failureCapture?.status==='appended'&&
    Number.isSafeInteger(actual.tick)&&actual.tick>=0&&trace.tick>actual.tick))
  if(test.result==='通过'){
    const result=assess(trace.frames,test.expected)
    expectValid(!trace.failureCapture&&same(trace.errors,[])&&!result.failures.length&&
      result.actual.settlements===actual.settlements&&
      result.actual.firstSettlementTick===actual.firstSettlementTick&&same({...result.actual.raw},actual.raw))
  }
  return trace.diagnosis?.window?.complete
}

const reasons=new Map(Object.entries({
  'unexpected-movement':'应静止的物体发生移动','no-movement':'未观察到预期移动','no-hit':'未命中',
  'wrong-object':'命中其他物体','occluded':'前景遮挡','camera-owned':'手势被相机接管',
  'incomplete-window':'观察时间不足','receipt-missing':'未收到输入事件','no-action':'未触发预期动作',
  'outside-viewport':'输入落在视口外','gesture-mismatch':'手势不匹配','cancelled':'输入被取消',
  'blocked-target-acted':'被挡物体仍响应','settlement':'结算不符','physical-assertion':'物理断言不符',
  'inconsistent-ray':'拾取射线记录不一致','motion-unobserved':'移动过程未观测完整',
  'camera-unchanged':'相机未发生预期变化','occlusion-unproven':'未能证实遮挡',
  'dispatch-missing':'缺少输入派发记录','receipt-unmatched':'输入事件无法配对',
  'viewport-changed':'视口改变','projection-depth':'投影深度异常','timeout':'超时',
  'target-not-confirmed':'未确认命中目标','offset-mismatch':'偏移不符','execution':'执行异常'
}))
const technicalFailures=new Set(['E_OFFSET','E_BROWSER','E_LOAD','E_TRACE','E_SCREENSHOT','E_NETWORK','E_DISK'])
// The driver keeps the first failure code, e.g. E_HIT before diagnosis
// determines that no pointer event arrived. Only a valid execution can
// establish a gameplay failure. Do not infer causes from free-form logs.
const invalidInput=new Set(['outside-viewport','projection-depth','incomplete-window','inconsistent-ray',
  'viewport-changed','dispatch-missing','receipt-missing','receipt-unmatched','cancelled'])
function caseDetail(row:any,test:any){
  const notes:string[]=[]
  if(row.code){
    notes.push(code(row.code))
    const reason=row.inputReason
    if(row.code==='E_OFFSET'){
      notes.push('未验证指定输入偏移，需复查动态采样和事件实收后复验')
    }else if(reasons.has(reason)){
      const step=Number.isSafeInteger(row.inputStep)?'步骤 '+row.inputStep:'观察期'
      notes.push('输入'+step+' '+reasons.get(reason)+' ('+reason+')')
    }else if(technicalFailures.has(row.code)){
      notes.push('技术检查异常，功能待复验')
    }else if(row.code==='E_ASSERT')notes.push('复核功能断言')
    else if(row.code==='E_TIMEOUT')notes.push('超过用例时限')
  }
  const actual=test.actual.settlements,want=test.expected?.settlements
  notes.push(Number.isSafeInteger(actual)&&Number.isSafeInteger(want)?'结算 '+actual+' 次，预期 '+want+' 次':'未取得结算次数')
  return notes.join(' · ')
}

// Read only the one replay from this isolated attempt. Never resolve a path
// supplied by a case, a proposal, a diagnostic message or a command log.
function replay(project:string,packet:TransferInfo,kitHash:string,details:Details,proposal:any){
  const evidence=folder(join(project,'evidence')),names=readdirSync(evidence)
  expectValid(names.length===1&&/^replay-\d{13}-[A-Za-z0-9]{6}$/.test(names[0]))
  const dir=folder(join(evidence,names[0])),prefix='evidence/'+names[0]
  const raw=bytes(join(dir,'summary.json')),summary=json(raw)
  const {id,revision,seed,kit,tasks,key}=packet
  const input=packet.files.find(f=>f.name==='selfcheck/'+key+'.input.json')?.sha256??null
  expectValid(summary.commit==='kit-'+kitHash&&summary.runtimeVersion===kit.version&&summary.inputHash===input&&
    summary.buildHash===kit.players.observe&&Array.isArray(summary.cases)&&Array.isArray(summary.errors))
  if(proposal)expectValid(proposal.key===key&&proposal.selfcheck.path===prefix+'/summary.json'&&
    proposal.selfcheck.sha256===sha(raw)&&proposal.binding.input===input&&
    !summary.errors.length&&summary.cases.length===tasks.length)
  if(summary.errors.length)details.issues.push('回放报告有运行错误，请检查本机诊断。')
  if(summary.cases.length!==tasks.length)details.issues.push('回放与移交清单的用例数不一致。')
  for(const [i,task] of tasks.entries()){
    const row=summary.cases[i],item=details.cases[i]
    if(!row)continue
    try{
      const stem='case-'+(i+1),{mode,kind,caseId,viewport}=task
      expectValid(row.path===prefix+'/'+stem+'.json'&&row.id===id&&row.seed===seed&&row.revision===revision&&
        row.mode===mode&&row.kind===kind&&row.caseId===caseId)
      const test=read(join(dir,stem+'.json'))
      expectValid(test.levelId===id&&test.seed===seed&&test.revision===revision&&test.caseId===caseId&&
        test.device.endsWith(' '+viewport+' '+mode)&&test.actual.kind===kind&&test.buildHash===kit.players.observe&&
        test.commit===summary.commit&&test.runtimeVersion===kit.version&&test.result===row.result&&test.errorCode===row.code)
      if(row.result==='通过'){
        expectValid(row.code===null&&test.actual.observedSeed===seed&&test.actual.firstInputError===null&&
          Number.isSafeInteger(test.actual.settlements)&&test.actual.settlements===test.expected?.settlements&&
          same(test.failures,[]))
        item.status='passed'
      }else{
        expectValid(row.result==='失败'&&code(row.code))
        item.status=technicalFailures.has(row.code)||invalidInput.has(row.inputReason)?'blocked':'failed'
      }
      item.detail=caseDetail(row,test)
      try{
        const observed=checkReplayFiles(dir,prefix,stem,task,test)
        // The driver may record the timeout before the diagnostic reports
        // the incomplete window. Only negative cases require this window.
        if(kind==='author'&&row.code==='E_TIMEOUT'&&observed===false){
          item.status='blocked'
          if(row.inputReason!=='incomplete-window')item.detail+=' · 观察时间不足 (incomplete-window)'
        }
      }catch{
        item.status='blocked'
        item.detail=(row.code?item.detail+' · ':'')+'回放截图或帧记录无法核对'
      }
    }catch{
      item.status='blocked'
      item.detail='用例身份、设备、判定或现场文件无法核对'
    }
  }
}

const labels=new Map(Object.entries({
  invisible:'缺少绑定模型','out-of-view':'不在视口内',clipped:'画面裁边','small-target':'目标偏小',
  'center-not-pickable':'中心无法拾取','possible-occlusion':'可能受遮挡','ui-overlap':'界面遮挡',
  overlap:'碰撞体重叠',floating:'支承待核对','weak-support':'支承偏弱'
}))
function inspect(dir:string,doc:Doc,packet:TransferInfo,visual:ReturnType<typeof settings>['plan'],out:Evidence,
  sealed?:Map<string,Buffer>){
  const {details,files}=out
  const risks=new Map<string,Set<string>>(),errors=new Set<string>()
  function note(id:string,text:string,error:boolean){
    if(!risks.has(id))risks.set(id,new Set())
    risks.get(id)!.add(text)
    if(error)errors.add(id)
  }
  let observation,smallControls=false
  for(const size of sizes){
    try{
      const name='inspection-'+size+'.json'
      const record=sealed?json(sealed.get(name)!):read(join(dir,name))
      if(!sealed)auditInspection(doc,size,record,'author')
      const src='layout-'+size+'.png',overlay='overlay-'+size+'.png'
      const raw=image(join(dir,src),size,sealed?.get(src)),layer=image(join(dir,overlay),size,sealed?.get(overlay))
      if(raw.equals(layer)){
        details.issues.push(size+' 实图与叠图完全相同，请重新采集。')
        continue
      }
      files.set(src,raw)
      files.set(overlay,layer)
      details.images.push({size,src,overlay})
      if(size==='390x844')observation=record.observation
      for(const issue of record.report.issues as Issue[]){
        if(issue.phase==='ui'){smallControls=true;continue}
        note(issue.id,size+' '+(issue.phase==='initial'?'初态':'稳定后')+' '+(labels.get(issue.code)??issue.code),issue.severity==='error')
      }
      if(record.report.stable.status!=='observed')details.issues.push(size+' 未确认稳定帧。')
    }catch{
      details.issues.push(size+' 实图、叠图或检查报告缺失或不匹配。')
    }
  }
  if(smallControls)details.issues.push('有界面控件小于 44 CSS 像素，需复核触摸操作。')
  if(!observation)return
  const quality=measure(doc,visual,packet.kit.players,observation)
  const ids=new Set(details.objects.map(o=>o.id))
  for(const obj of quality.objects)if(!ids.has(obj.id))
    details.objects.push({id:obj.id,label:'场景模型',status:'pending',detail:''})
  if(visual.stage==='graybox')details.issues.push('灰盒仅做布局筛查，正式美术待送审。')
  else{
    details.issues.push((visual.stage==='sample'?'样板':'实例')+'几何检查不含人工美术签收。')
    for(const issue of quality.issues){
      note(issue.id,issue.rule+' '+issue.code+' '+issue.next,issue.status==='fail')
    }
  }
  for(const obj of details.objects){
    const messages=[...risks.get(obj.id)??[]]
    obj.status=errors.has(obj.id)?'failed':details.images.length!==sizes.length?'blocked':messages.length?'review':'passed'
    obj.detail=messages.join(' · ')||(obj.status==='blocked'?'四尺寸证据不完整':'四尺寸布局未发现异常')
  }
}

// The operator has already checked the plan, receipts and entire attempt tree
// with the pinned batch status command. This projection never grants approval.
export function readEvidence(dir:string,packet:TransferInfo,status:string):Evidence{
  const {id,key,revision,kit}=packet
  const details:Details={graphics:false,environment:'图形能力未确认',objects:[],images:[],issues:[],
    cases:packet.tasks.map(t=>({id:t.caseId,mode:t.mode,kind:t.kind,status:'pending',detail:'未执行或未取得报告'}))}
  const out={details,files:new Map<string,Buffer>()}
  if(status!=='passed'&&status!=='failed')return out
  let problem='尝试收据或图形环境报告无法核对。'
  try{
    folder(dir)
    const receipt=read(join(dir,'result.json'))
    expectValid(receipt.sha256===packet.sha256&&receipt.status===status&&(status!=='passed'||receipt.phase==='evidence'))
    if(receipt.phase==='install')return out
    const result=read(join(dir,'environment.json')),env=JSON.parse(result.stdout)
    expectValid(env.kitHash===kit.digest&&env.version===kit.version)
    if(result.status!==0||env.graphicsReady!==true||env.graphics!=='passed'){
      details.environment='图形环境未通过 '+code(env.firstFailure?.code)
      return out
    }
    details.graphics=true
    details.environment='WebGL 2 · '+(env.renderer==='hardware'?'硬件渲染':env.renderer==='software'?'软件渲染':'渲染器未知')
    if(['environment','receive'].includes(receipt.phase))return out
    problem='无法核对已接收的源文件与移交清单。'
    expectValid(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(id)&&Number.isSafeInteger(revision)&&key===id+'@'+revision)
    const project=folder(join(dir,'kit','projects',id)),work=folder(join(project,'selfcheck'))
    expectValid(same(read(join(work,'transfer.json')),packet))
    let kitHash=kit.digest
    for(const f of packet.files){
      expectValid(f.name.split('/').every(s=>/^[a-zA-Z0-9][a-zA-Z0-9@_.-]*$/.test(s)))
      const source=bytes(join(project,f.name))
      expectValid(source.length===f.bytes&&sha(source)===f.sha256)
      if(f.name==='budget.json')kitHash=sha(kit.digest+JSON.stringify(json(source)))
    }
    const doc=verifyDelivery(join(project,'data','levels',id,String(revision)),
      {catalog:join(dir,'kit','runtime','catalog'),draft:receipt.phase==='cover'})
    expectValid(doc.info.id===id&&doc.info.revision===revision&&doc.info.seed===packet.seed)
    details.objects=doc.level.objects.map(o=>({id:o.id,label:o.prefab,status:'pending',detail:'未取得布局检查'}))
    if(receipt.phase==='cover'){
      const failure=code(read(join(dir,'cover.json')).stderr?.match(/\bE_[A-Z0-9_]+\b/)?.[0])
      details.issues.push('采图未完成，回放未执行。'+failure)
      return out
    }
    problem='采图与本修订或工具包不匹配。'
    const cap=read(join(work,key+'.capture.json'))
    expectValid(cap.hash===doc.info.hash&&cap.kitHash===kitHash&&attemptId.test(cap.attempt))
    const capture=folder(join(work,cap.attempt))
    // Display the same bytes that passed the author's capture check.
    const sealed=doc.level.scene.framing?new Map<string,Buffer>():undefined
    if(sealed)auditAuthorCover(doc,cap,name=>{
      const data=bytes(join(capture,name))
      sealed.set(name,data)
      return data
    },'author')
    else expectValid(bytes(join(capture,'release.webp')).equals(doc.data.get('preview.webp')!))
    const {plan,binding}=settings(project,key,doc)
    try{
      inspect(capture,doc,packet,plan,out,sealed)
    }catch{
      details.issues.push('物体布局或美术几何检查无法核对。')
    }
    problem='未取得匹配本修订、输入配置和播放器的回放报告。'
    const check=read(join(dir,'check.json'))
    const proposal=check.status===0?JSON.parse(check.stdout):null
    if(status==='passed'||proposal){
      expectValid(proposal&&same(proposal.binding,binding)&&same(proposal.capture,cap)&&proposal.hash===doc.info.hash)
    }else{
      const failure=code(check.stderr?.match(/\bE_[A-Z0-9_]+\b/)?.[0])
      if(failure==='E_VISUAL'){
        details.issues.push('E_VISUAL 正式实例几何违规，回放未执行。')
        return out
      }
      if(failure&&failure!=='E_REPLAY')details.issues.push(failure)
    }
    replay(project,packet,kitHash,details,proposal)
  }catch{
    details.issues.push(problem)
  }
  return out
}
