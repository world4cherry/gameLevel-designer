import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {Choice,Doc} from './author-capture'
import {reviewHistory} from './author-diagnosis'
import {config,measure,settings} from './author-quality'
import {layoutFindings,outsideFindings,visualFindings,type Finding,type Section,type Status} from './author-review-evidence'
import {reviewReplay} from './author-review-input'
import {latest,requireAttempt,reviewGraphics,reviewViews} from './author-review-visual'
import {framingCoverage} from './framing-coverage'
import {digest} from './intake-assets'
import {assistLayout} from './layout-assist'
import {deliveryUsage,type DeliveryBudget} from './production'
import {fitMaterials,visualPlan} from './visual-quality-plan'

type Reader={
  version:string,players:Record<string,string>,toolHash:string,installationBytes:number,
  defaultBudget:DeliveryBudget,catalog:string,
  activate:(kitHash:string,budget:DeliveryBudget)=>void,
  verify:(choice:Choice,draft?:boolean)=>Doc,
  verifyCapture:(choice:Choice,doc:Doc)=>{capture:any,observation:unknown},
  verified:(choice:Choice,doc:Doc)=>unknown
}
type Domain=Finding['section']
const bytes=(path:string)=>readFileSync(path)
const hash=(path:string)=>existsSync(path)?digest(bytes(path)):null
function json(path:string){
  try{return JSON.parse(bytes(path).toString('utf8').replace(/^\uFEFF/,''))}
  catch(error){
    if(error instanceof SyntaxError)throw Error('E_JSON /'+path)
    throw error
  }
}
function missing(evidence:string,reason:string):Section{return {status:'missing',evidence,reason}}
function message(error:unknown){
  if(['EACCES','EPERM','ELOOP','EISDIR','ENOTDIR'].includes((error as NodeJS.ErrnoException)?.code??''))throw error
  const text=error instanceof Error?error.message:String(error)
  return text.replaceAll(process.cwd(),'.').replaceAll('\\','/').trim()
}

// A review has its own attempt directory. It never rebuilds a draft, captures
// a scene, runs a browser, modifies an old attempt or issues an approval.
export function authorReview(s:Choice,current:string,reader:Reader){
  const {id,revision,key}=s
  const history=reviewHistory(key,'.',current)
  const {failures,unreadable,unattributed,attempts}=history
  const {players,toolHash,version,installationBytes}=reader
  const path='data/levels/'+id+'/'+revision+'/'
  const self='selfcheck/',prefix=self+key+'.',planPath=self+'layout-plan.json'
  const rawPath=self+current+'/review-static.json'
  const raw:Record<string,unknown>={schemaVersion:1,key}
  const findings:Finding[]=[]
  const next:string[]=[]
  const command=(op:string)=>'node tools/level.mjs '+op+' '+key
  const configs={input:hash(prefix+'input.json'),visual:hash(prefix+'visual.json'),
    fit:hash(prefix+'fit.json'),layoutPlan:hash(planPath),budget:hash('budget.json')}
  const identity={
    key,id,revision,version,toolHash,kitHash:null as string|null,players,seed:null as number|null,
    source:path,hash:null as string|null,files:[] as Doc['info']['files'],configs,
    binding:null as ReturnType<typeof settings>['binding']|null,capture:null as unknown,
    scope:'工具摘要覆盖运行清单。整包版本与 ZIP 摘要须通过独立渠道核对，布局计划和 fit 建议单独重算'
  }
  const captureFile=prefix+'capture.json'
  const prior=(op:string,evidence:string,reason:string):Section=>{
    const row=latest(history,op)
    if(!row&&!(op==='cover'&&existsSync(captureFile)))return missing(evidence,reason)
    return {status:'stale',evidence,attempt:row?.id,reason:'尚未核实与当前源及配置的关联，保留历史记录'}
  }
  const sections:Record<Domain,Section>={
    data:{status:'unknown',evidence:'static',path},
    framing:{status:'unknown',evidence:'static'},
    layout:{status:'unknown',evidence:'static'},
    visual:{status:'unknown',evidence:'static',views:prior('views','views','尚无视图'),
      submission:prior('review-art','views','尚无送审材料'),approval:'本地工具不作正式审批'},
    graphics:prior('cover','capture','尚无四屏采集'),
    input:{status:'unknown',evidence:'static',preflight:{status:'unknown',evidence:'static'},
      replay:prior('check','replay','尚无完整双端回放')},
    export:{status:'unknown',evidence:'manual',
      reason:'此处不读取项目外的导出物。完成自检且尚未导出时运行 export，已有版本直接复开，不要覆盖'}
  }
  const finish=()=>{
    writeFileSync(rawPath,JSON.stringify(raw,null,2)+'\n',{flag:'wx'})
    if(unreadable.length||unattributed.length)next.push('保留损坏或缺命令的现场。核对原件并重新采集受影响的证据')
    next.push('核对近裁、遮挡、所需支承区和最窄操作面。滚轮、双指、转屏与真机另验')
    return {schemaVersion:2,key,failures,unreadable,unattributed,review:{
      identity,sections,findings,next,staticEvidence:rawPath,
      history:attempts.filter(a=>a.op!=='diagnose').map(a=>({...a,
        association:identity.kitHash&&a.kitHash&&identity.kitHash!==a.kitHash?'stale':'historical',
        path:self+a.id+'/'+(a.state==='interrupted'?'command':'result')+'.json'})),
      scope:'当前静态推算、采集和回放分别列示。历史命令成功只记录退出状态，技术自检及送审材料不代表正式批准'}}
  }
  const problem=(section:Domain,status:Status,source:string,path:string,error:unknown,advice:string):Section=>{
    const reason=message(error)
    const code=reason.match(/\bE_[A-Z_]+\b/)?.[0]??(error instanceof SyntaxError?'E_JSON':'E_EVIDENCE')
    findings.push({section,source,status,path,reason,code,next:advice})
    return {status,evidence:source,path,reason,code}
  }

  let doc:Doc
  try{
    const budget=configs.budget?json('budget.json'):reader.defaultBudget
    const kitHash=configs.budget?digest(toolHash+JSON.stringify(budget)):toolHash
    deliveryUsage([],installationBytes,budget)
    identity.kitHash=kitHash
    reader.activate(kitHash,budget)
    doc=reader.verify(s,true)
    const {hash,seed,files}=doc.info
    Object.assign(identity,{hash,seed,files})
    const usage=deliveryUsage([doc],installationBytes,budget)
    sections.data={status:'current',evidence:'static',path,usage}
  }catch(error){
    const reason=message(error)
    const target=/E_BUDGET|\/budget\.json/.test(reason)?'budget.json':path
    const rebuild=target!=='budget.json'&&/(?:^|[ /])resources\.json(?:[ /]|$)/.test(reason)
    const advice=target==='budget.json'?'恢复或修正预算，再按原预算重验':
      rebuild?'先保留原件并核对源和派生清单。已交付作品先 revise，改用返回的新修订号。确认源正确的未交付草稿先 compose 再 draft，随后重新采集和自检':
        '核对本修订的源文件、版本与派生资源。已交付作品先建立新修订'
    sections.data=problem('data','blocked','static',target,error,advice)
    next.push(advice,...(rebuild?[command('compose')]:[]),command('draft'))
    return finish()
  }
  const kitHash=identity.kitHash!
  const {level}=doc,area=level.scene.framing
  let active:ReturnType<typeof settings>|undefined
  let projectionError:Section|undefined
  try{
    active=settings('.',key,doc)
    identity.binding=active.binding
    const {inputs}=active
    raw.inputs=inputs
    const count=inputs.issues.length+inputs.pending.length
    sections.input.preflight={status:count?'review':'current',evidence:'static',
      path:rawPath+'#/inputs',viewports:['1280x720','390x844'],intents:inputs.intents,
      issues:inputs.issues.length,pending:inputs.pending.length,
      note:'每段移动的九个内点是静态采样，实收点数和双时钟时长另查回放'}
    for(const group of ['issues','pending'] as const)for(const [i,item] of inputs[group].entries()){
      const row=item as {reason:string,caseId:string,step:number,mode:string,target?:string,kind:string}
      findings.push({section:'input',source:'inputs',stage:group,status:'review',code:row.reason,
        id:row.target,caseId:row.caseId,step:row.step,mode:row.mode,kind:row.kind,
        viewport:row.mode==='mouse'?'1280x720':'390x844',path:rawPath+'#/inputs/'+group+'/'+i,
        next:'在对应视口复查步骤和投影，运动或转镜后重新采样实际命中'})
    }
  }catch(error){
    const reason=message(error)
    const target=/E_FRAMING/.test(reason)?path+'level.json#/scene/framing':
      /visual|E_VISUAL/.test(reason)?prefix+'visual.json':prefix+'input.json'
    const section=/E_FRAMING/.test(reason)?'framing':'input'
    const blocked=problem(section,'blocked','static',target,error,'核对配置与投影，修正后重新运行 draft 和 inputs')
    sections.input.preflight=blocked
    if(section==='framing')projectionError=blocked
  }

  if(area){
    const coverage=active?.inputs.framing?.coverage??framingCoverage(level,doc)
    const pointer=rawPath+(active?'#/inputs/framing/coverage':'#/coverage')
    if(!active)raw.coverage=coverage
    const groups=outsideFindings(area,coverage.outside,'level',pointer+'/outside')
    findings.push(...groups)
    for(const [i,row] of coverage.pending.entries())findings.push({
      section:'framing',code:'framing-live-required',id:row.id,stage:'motion',status:'review',
      source:'level',path:pointer+'/pending/'+i,next:row.reason})
    sections.framing={status:groups.length||coverage.pending.length?'review':'current',
      ...projectionError,evidence:'static',path:pointer,area,camera:level.scene.camera,
      checked:coverage.checked,outside:coverage.outside.length,groups:groups.length,pending:coverage.pending,
      limits:'规则点仅作参考。额外提起、自由旋转、间接推动、条件分支和全程遮挡待实测，终局从实际结算位姿另验'}
  }else sections.framing={status:'not-applicable',evidence:'static',
    camera:level.scene.camera??'orthographic',reason:'原取景，未声明 scene.framing 活动区'}

  try{
    const source=assistLayout(doc)
    raw.layout=source
    findings.push(...layoutFindings(source.issues,rawPath+'#/layout/issues','level'))
    sections.layout={status:source.issues.length?'review':'current',evidence:'static',
      path:rawPath+'#/layout',issues:source.issues.length,stable:source.stable.status,
      plan:{status:'not-applicable',evidence:'layout-plan'}}
    if(configs.layoutPlan){
      const planned=assistLayout(doc,json(planPath))
      raw.plan=planned
      const pointer=rawPath+'#/plan'
      const changed=planned.steps.filter(step=>JSON.stringify(step.before)!==JSON.stringify(step.after)).map(step=>step.id)
      sections.layout.plan={status:changed.length||planned.issues.length?'review':'current',
        evidence:'layout-plan',path:pointer,steps:planned.steps.length,changed:[...new Set(changed)],
        issues:planned.issues.length,note:'计划仅给建议位姿，采集和回放均以源数据为准'}
      if(changed.length||planned.issues.length)sections.layout.status='review'
      findings.push(...layoutFindings(planned.issues,pointer+'/issues','layout-plan'))
      if(area){
        const rows=planned.issues.filter(i=>i.code==='framing-outside')
          .map(i=>i.evidence) as ReturnType<typeof framingCoverage>['outside']
        raw.planOutside=rows
        findings.push(...outsideFindings(area,rows,'layout-plan',rawPath+'#/planOutside'))
      }
    }
  }catch(error){
    const blocked=problem('layout','blocked','static',raw.layout?planPath:path,error,'核对布局计划、约束与实际源文件')
    if(raw.layout){sections.layout.plan=blocked;sections.layout.status='blocked'}
    else sections.layout=blocked
  }

  let cover:ReturnType<Reader['verifyCapture']>|undefined
  const captured=latest(history,'cover')
  if(captured||existsSync(captureFile)){
    try{
      if(!captured)throw Error('E_STALE /capture 缺少采集命令')
      requireAttempt(history,captured,kitHash)
      const current=reader.verify(s)
      if(current.info.hash!==doc.info.hash)throw Error('E_CHANGED /capture')
      const checked=reader.verifyCapture(s,current)
      if(checked.capture.attempt!==captured.id)throw Error('E_STALE /capture 采集与最近记录不符')
      const graphics=reviewGraphics(captured.id,!!area)
      cover=checked
      identity.capture=checked.capture
      findings.push(...graphics.findings)
      sections.graphics={status:graphics.findings.length?'review':'current',evidence:'capture',
        path:captureFile,attempt:captured.id,viewports:graphics.viewports,imageBinding:graphics.imageBinding,
        next:'逐一打开四组原图与叠图，按初态和稳定态核对目标、碰撞与遮挡'}
    }catch(error){
      const image=message(error).match(/(?:layout|overlay)-\d+x\d+\.png/)?.[0]
      const source=image&&captured?self+captured.id+'/'+image:captureFile
      sections.graphics=problem('graphics','stale','capture',source,error,
        '缺少或损坏的原图、叠图及观测不能用于复核。保留原件，重新采集完整四屏')
    }
  }

  const checked=latest(history,'check')
  let picks:ReturnType<typeof reviewReplay>['picks']|undefined
  if(checked){
    try{
      requireAttempt(history,checked,kitHash)
      if(!active||!cover)throw Error('E_STALE /check 缺少当前有效的配置或四屏采集')
      const proposal=reader.verified(s,doc)
      const replay=reviewReplay(doc,proposal,kitHash,players,active.binding)
      picks=replay.picks
      findings.push(...replay.findings)
      sections.input.replay={status:replay.findings.length?'review':'current',evidence:'replay',
        attempt:checked.id,...replay.details,note:'鼠标与模拟触摸实收，自检结果不代表设备验收'}
    }catch(error){
      sections.input.replay=problem('input','stale','replay',self+checked.id+'/command.json',error,
        '查看首败和原始轨迹，核对版本、意图、采集及完整双端用例，再运行 check')
    }
  }
  const replay=sections.input.replay as Section
  sections.input.status=!active?'blocked':replay.status
  if(picks)sections.input.evidence='replay'
  if(picks&&active?.inputs.issues.length)sections.input.status='review'

  try{
    const plan=active?.plan??visualPlan(level,config('.',key,'visual').value)
    const quality=measure(doc,plan,players,cover?.observation,picks?.hits)
    raw.visual=quality
    const status:Status=plan.stage==='instance'&&quality.status==='fail'?'blocked':
      quality.issues.length||plan.stage==='graybox'?'review':'current'
    Object.assign(sections.visual,{status,evidence:cover?'static+capture':'static',
      stage:plan.stage,quality:quality.status,path:rawPath+'#/visual',issues:quality.issues.length,
      observation:cover?'390x844':null,stableTick:quality.stableTick,
      next:plan.stage==='graybox'?'灰盒可做技术自检，正式美术仍待样板和实例复核':
        '核对对应样板、版本、实例映射、支承和路径，送审后等候独立审核'})
    findings.push(...visualFindings(quality,rawPath+'#/visual/issues'))
    for(const [op,field] of [['views','views'],['review-art','submission']] as const){
      const attempt=latest(history,op)
      if(!attempt)continue
      try{
        requireAttempt(history,attempt,kitHash)
        if(!active||!cover&&existsSync(captureFile))throw Error('E_STALE /visual 配置或采集已过期')
        sections.visual[field]=reviewViews(attempt,s,doc,active,players,kitHash,cover,picks)
      }catch(error){
        sections.visual[field]=problem('visual','stale',op,self+attempt.id+'/submission.json',error,
          '核对当前源、样板、视图和实收，重新采集对应材料')
      }
    }
  }catch(error){
    Object.assign(sections.visual,problem('visual','blocked','static',prefix+'visual.json',error,
      '核对三维质量配置、绑定和几何'))
  }
  if(configs.fit){
    try{
      const fit=fitMaterials(json(join(reader.catalog,'assets.json')),config('.',key,'fit').value)
      raw.fit=fit
      sections.visual.fit={status:fit.candidates.length?'current':'review',evidence:'static',
        candidates:fit.candidates.length,path:rawPath+'#/fit',next:fit.next}
    }catch(error){
      sections.visual.fit=problem('visual','blocked','fit',prefix+'fit.json',error,'核对选材查询，重新运行 fit')
    }
  }
  if(!active||sections.layout.status==='blocked')next.push(command('draft'),command('layout'),command('inputs'))
  else if(sections.visual.status==='blocked')next.push('修订明确的三维质量问题后重新量测',command('visual'))
  else if(!cover)next.push(command('preview'),command('cover'))
  else if(!picks)next.push(command('check'))
  else next.push(command('verified'),command('usage'),'若此修订尚未导出，运行 '+command('export'),
    '已有版本直接复开独立文件与本机站，不要覆盖。另记实测范围')
  return finish()
}
