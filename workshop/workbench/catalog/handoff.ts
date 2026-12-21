// This reader is for versioned H10 rehearsal tasks only. E03 retains its
// original import and viewport contract in author.ts.
import {resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {sizes,auditInspection} from '../../tools/kit-inspection'
import {verifyDelivery} from '../../tools/production'
import {isDeepStrictEqual as same} from 'node:util'
import {validate,validateCaseReport} from '../../contracts/validate'
import {handoffContent,keyParts,readProposal,type HandoffTask} from '../../tools/handoff.ts'
import {localPlan,repairOrder} from '../../tools/kit-repair'
import {options,plan} from '../../tools/replay-core'
import {checkCapture,checkObservation} from '../../tools/trace-audit'
import {json,manifest,sha,tree} from './manifest'

function check(ok:unknown,path:string):asserts ok{
  if(!ok)throw Error('E_INBOX 交件校验失败 /'+path)
}
export function checkAttempt(id:string){
  check(typeof id==='string'&&/^\d{13}-[\w-]{6}$/.test(id),'attempt')
}
function dimensions(png:Buffer,size:string){
  checkCapture(png)
  check(png.readUInt32BE(16)+'x'+png.readUInt32BE(20)===size,'截图尺寸 '+size)
}
function take(bytes:Map<string,Buffer>,name:string){
  const b=bytes.get(name)
  check(b,name+' 缺件')
  return b
}
function subdir(bytes:Map<string,Buffer>,prefix:string){
  const part=new Map<string,Buffer>()
  for(const [name,b] of bytes)if(name.startsWith(prefix+'/'))part.set(name.slice(prefix.length+1),b)
  return part
}
function dataFile(bytes:Map<string,Buffer>,name:string){
  try{return json(take(bytes,name))}
  catch{throw Error('E_INBOX 文件缺失或 JSON 错误 /'+name)}
}

export function auditSubmission(copy:string,task:HandoffTask,kitHash:string,attempt:string,
  parentDir?:string,catalog?:string){
  checkAttempt(attempt)
  const {key,seed,base}=task,{id,revision}=keyParts(key),v=String(revision)
  const prefix='levels/'+id+'/'+v+'/'
  const bytes=tree(copy)
  const get=(name:string)=>dataFile(bytes,name)
  const path='selfcheck/'+attempt+'/'
  const content=handoffContent(task,resolve(copy,'data',prefix),parentDir,catalog)
  const p=readProposal(get(path+'proposal.json'),task,kitHash,content)
  const cover=p.capture.attempt
  checkAttempt(cover)
  check(p.attempt===attempt&&same(get('data/changes.json'),{changes:p.changes,cost:p.cost}),'changes')
  const allowed=new Set(['changes.json',...content.files.map(f=>prefix+f.name),...content.models.map(m=>'models/'+m)])
  if(p.repair)allowed.add('repair.json')
  for(const name of subdir(bytes,'data').keys())check(allowed.has(name),'data/'+name)
  function command(folder:string,op:string,args:string[]){
    const pre='selfcheck/'+folder+'/'
    const cmd=get(pre+'command.json'),result=get(pre+'result.json')
    check(cmd.op===op&&cmd.issued===kitHash&&same(cmd.args,args)&&result.kitHash===kitHash&&
      result.exitCode===0&&!result.signal&&Date.parse(cmd.started)>=Date.parse(task.issuedAt)&&
      Date.parse(result.finished)>=Date.parse(cmd.started)&&Date.parse(result.finished)<Date.parse(task.expiresAt),pre+'command')
    const boundary=get(pre+'boundary.json')
    check(same(boundary,{scope:'H10',role:'author',session:task.session,key,assurance:'tool-only',
      independence:'blocked',read:['public'],write:['data','selfcheck','evidence']}),pre+'boundary')
    return {started:Date.parse(cmd.started),finished:Date.parse(result.finished),stdout:JSON.parse(result.stdout)}
  }
  const captureOp=get('selfcheck/'+cover+'/command.json').op
  check(captureOp==='cover'||captureOp==='refresh','封面采集命令')
  const capture=command(cover,captureOp,[key])
  const run=command(attempt,'check',[key,task.task])
  check(run.started>=capture.finished&&same(run.stdout,p),'check')
  const before='selfcheck/'+cover+'/'
  const preview=take(bytes,'data/'+prefix+'preview.webp')
  check(capture.stdout.hash===content.hash&&same(get('selfcheck/'+key+'.capture.json'),p.capture)&&
    take(bytes,before+'release.webp').equals(preview),'封面来源')
  for(const size of task.plan.layouts)dimensions(take(bytes,before+'layout-'+size+'.png'),size)
  dimensions(take(bytes,before+'colliders.png'),'390x844')
  const colliders=get(before+'colliders.json')
  const level=get('data/'+prefix+'level.json')
  const bodies=level.objects.map((o:any)=>o.id)
  if(!level.objects.some((o:any)=>o.physics.type==='fixed'))bodies.push('$base')
  check(same(colliders.initial.objects.map((o:any)=>o.id).sort(),bodies.sort()),'碰撞图对象')
  // The inventory of the issued kit is pinned by the registry at intake.
  // Pre-4.1 packages did not require the extra four paired views.
  if(p.repair||catalog&&existsSync(resolve(catalog,'../LAYOUT.md'))){
    const doc=verifyDelivery(resolve(copy,'data',prefix),{catalog})
    for(const size of sizes(task.plan)){
      for(const tag of ['layout','overlay'])dimensions(take(bytes,before+tag+'-'+size+'.png'),size)
      auditInspection(doc,size,get(before+'inspection-'+size+'.json'))
    }
    check(take(bytes,before+'colliders.png').equals(take(bytes,before+'overlay-'+task.plan.touch+'.png')),'触摸叠图')
  }
  const requests=get(before+'requests.json')
  for(const build of ['dist','dist-test']){
    const event=requests.find((r:any)=>r.build===build)
    check(event&&same(event.errors,[])&&event.requests.includes('/'+prefix+'level.json'),'封面请求 '+build)
  }
  const unique=new Set<string>()
  function auditReplay(path:string,reference:typeof p.selfcheck,subset?:ReturnType<typeof localPlan>){
    const directory=reference.path.slice(0,-'/summary.json'.length)
    const reports=subdir(bytes,directory)
    const bundle=manifest(reports),images=manifest(subdir(bytes,'selfcheck/'+cover))
    check(same(get(path+'proof.json'),{runHash:bundle.hash,captureHash:images.hash})&&
      take(bytes,path+'run.tsv').toString()===bundle.tsv&&take(bytes,path+'capture.tsv').toString()===images.tsv,'采集与运行清单')
    const replay=get(path+'replay.json')
    check(replay.exitCode===0&&replay.stdout.split(/\r?\n/)[0]===directory,'replay')
    const summary=get(reference.path)
    check(sha(take(bytes,reference.path))===reference.sha256&&same(summary.errors,[])&&
      summary.commit===base.origin.commit&&summary.dirty===base.origin.dirty&&
      summary.buildHash===base.players.observe&&sha(take(reports,'build.tsv'))===base.players.observe,'summary')
    // summary.levels is historical provenance only. Never open a producer path.
    const argv=['--id',id,'--revision',v,'--levels','data/levels','--mode',subset?.mode??'both','--case',subset?.kind??'all']
    check(same(summary.command,argv)&&summary.levels.replaceAll('\\','/').endsWith('/data/levels'),'运行命令')
    const sources=['level','art']
    if(subset?.kind!=='author')sources.push('solution')
    if(subset?.kind!=='solution')sources.push('acceptance')
    const expectedFiles=new Map<string,Buffer>()
    for(const name of allowed){
      if(name.startsWith('models/')||sources.some(n=>name===prefix+n+'.json')){
        const source=take(bytes,'data/'+name)
        check(take(reports,name).equals(source),'内容错版 '+name)
        expectedFiles.set(name,source)
      }
    }
    const expected=manifest(expectedFiles)
    check(take(reports,'content-0.tsv').toString()===expected.tsv,'content-0.tsv')
    const opts=options(argv)
    const suite=plan({id,revision},opts,level,get('data/'+prefix+'solution.json'),
      get('data/'+prefix+'acceptance.json'))
    const tests=opts.modes.flatMap(mode=>suite.trials.map(trial=>({mode,trial})))
    check(summary.cases.length===tests.length&&
      same(tests.map(({mode,trial})=>mode+'/'+trial.kind+'/'+trial.id).sort(),reference.cases),'自检矩阵')

    for(const [i,{mode,trial}] of tests.entries()){
      const stem='case-'+(i+1),file=directory+'/'+stem,row=summary.cases[i]
      const report=dataFile(reports,stem+'.json'),trace=dataFile(reports,stem+'.frames.json')
      const png=take(reports,stem+'.png')
      const viewport=mode==='mouse'?task.plan.mouse:task.plan.touch
      dimensions(png,viewport)
      check(row.path===file+'.json'&&row.id===id&&row.revision===revision&&row.mode===mode&&
        row.seed===seed&&row.kind===trial.kind&&row.caseId===trial.id&&row.result==='通过'&&
        row.code===null&&!row.expectedTimeout,stem+' 索引')
      if(trial.kind==='author')validateCaseReport(report,level,suite.documents.acceptance)
      else validate('Report',report,level)
      check(report.levelId===id&&report.revision===revision&&report.seed===seed&&
        report.device.endsWith(' '+viewport+' '+mode)&&report.caseId===trial.id&&
        report.commit===summary.commit&&report.buildHash===summary.buildHash&&report.result==='通过'&&
        !report.errorCode&&same(report.failures,[])&&report.actual.observedSeed===seed&&
        report.actual.kind===trial.kind&&report.actual.contentHash===expected.hash&&
        same(report.expected,{...trial.expected,timeoutMs:trial.timeoutMs,observeMs:trial.observeMs}),stem+' 报告')
      check(same(report.evidence,[file+'.frames.json',directory+'/content-0.tsv',directory+'/build.tsv',file+'.png'])&&
        trace.seed===seed&&same(trace.errors,[])&&trace.tick===trace.frames.at(-1)?.tick&&
        trace.projection.width+'x'+trace.projection.height===viewport,stem+' 实收视口')
      const legacy=!p.repair&&!!catalog&&!existsSync(resolve(catalog,'../INPUT.md'))
      checkObservation(trace,level,mode,0,trial.steps,png,true,{report,trial,viewport,seen:unique,legacy})
    }
    return {cases:tests.length,run:directory}
  }
  if(p.repair){
    const {local,...response}=p.repair
    const prior=command(local.attempt,'recheck',[key,task.task])
    check(prior.started>=capture.finished&&prior.finished<=run.started&&
      same(prior.stdout,{response,capture:p.capture,local})&&same(get('data/repair.json'),response),
      '返修说明或局部复测顺序不符')
    for(const name of bytes.keys()){
      const other=/^selfcheck\/([^/]+)\/command\.json$/.exec(name)?.[1]
      if(!other||other===local.attempt||get(name).op!=='recheck')continue
      const result=get('selfcheck/'+other+'/result.json')
      check(Number.isInteger(result.exitCode)&&Date.parse(result.finished)>=Date.parse(get(name).started)&&
        Date.parse(result.finished)<=prior.started&&other.slice(0,13)<local.attempt.slice(0,13),'局部复测记录缺失、更新或并发')
    }
    auditReplay('selfcheck/'+local.attempt+'/',local,localPlan(repairOrder(task)!))
  }
  const verified=auditReplay(path,p.selfcheck)
  const failedChecks=priorFailures(bytes,kitHash,attempt)
  return {proposalHash:sha(take(bytes,path+'proposal.json')),task:task.task,key,attempt,
    contentHash:content.hash,parent:task.parent?.key??null,changes:p.changes,failedChecks,
    ...verified,proof:manifest(bytes).hash}
}
export function priorFailures(bytes:Map<string,Buffer>,kitHash:string,selected:string){
  checkAttempt(selected)
  const latest=dataFile(bytes,'selfcheck/'+selected+'/command.json')
  const start=Date.parse(latest.started)
  check(latest.op==='check'&&Number.isFinite(start),'未找到本次全检')
  const failedChecks:string[]=[]
  for(const name of bytes.keys()){
    const prior=/^selfcheck\/([^/]+)\/command\.json$/.exec(name)?.[1]
    if(!prior)continue
    checkAttempt(prior)
    const cmd=dataFile(bytes,name)
    check(cmd.issued===kitHash,'跨包记录 '+name)
    if(cmd.op!=='check')continue
    if(prior!==selected)check(prior.slice(0,13)<selected.slice(0,13)&&Date.parse(cmd.started)<start,
      '存在更新或并发的全检 '+prior)
    const result=dataFile(bytes,'selfcheck/'+prior+'/result.json')
    check(Number.isInteger(result.exitCode)&&Date.parse(result.finished)>=Date.parse(cmd.started),
      '全检缺少有效退出记录 '+prior)
    if(prior===selected)check(result.exitCode===0,'所选全检未通过')
    else{
      check(Date.parse(result.finished)<=start,'全检仍在执行 '+prior)
      if(result.exitCode!==0)failedChecks.push(prior)
    }
  }
  return failedChecks.sort()
}
