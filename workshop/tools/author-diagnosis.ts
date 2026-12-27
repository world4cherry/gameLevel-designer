import {existsSync,readdirSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {isDeepStrictEqual as equal} from 'node:util'
import {diagnoseInput} from './input-diagnosis'
const authorRoutes={
  budget:'核对运行资源体积和预算，精简模型',environment:'检查 Node、浏览器、字体、目录和剩余空间',
  replay:'检查输入步骤、实际事件与绘制时序',engine:'记录缺失能力和最小复现，反馈维护者',
  physics:'对照碰撞、实收事件和物理步',gameplay:'核对交互反馈和反例的预期',
  solution:'核对解法步骤、投影、动作和等待条件',config:'检查关卡配置、资源和版本引用'
}

// These are hypotheses for the author. A failed observation cannot turn
// into a pass, or imply that the author is allowed to edit that layer.
export function classify(message:string,trial?:string):keyof typeof authorRoutes{
  if(/E_BUDGET/.test(message))return 'budget'
  if(/E_(NODE|DISK|FONT|BROWSER|SERVER|MOUNT|NETWORK)|ENOENT|ENOSPC|EACCES|browserType\.launch/.test(message))return 'environment'
  if(/E_(OFFSET|TRACE|SCREENSHOT)|\/offset\b/.test(message))return 'replay'
  if(/E_(ENGINE|RUNTIME|CAPABILITY)/.test(message))return 'engine'
  if(/E_(HIT|INTERACTION|PHYSICS)/.test(message))return 'physics'
  if(/E_INTENT/.test(message)&&trial)return trial==='author'?'gameplay':'solution'
  if(/E_ASSERT/.test(message)&&trial==='author')return 'gameplay'
  if(/E_(INPUT|TIMEOUT|SOLUTION)|Solution\b/.test(message)||trial==='solution'&&/E_ASSERT/.test(message))return 'solution'
  return 'config'
}

// Associate nth down with nth pointerdown. Moves may coalesce and are
// deliberately excluded. Keep incomplete checkpoints explicitly incomplete.
export function alignPresses(trace:any){
  const events=trace.input?.filter((e:any)=>e.type==='pointerdown')??[]
  return (trace.dispatch??[]).filter((e:any)=>e.type==='down').map((sent:any,i:number)=>{
    const timing=trace.timing?.find((t:any)=>t.step===sent.step)
    const received=events[i]
    const draw=received&&trace.draws?.find((d:any)=>d.received>=received.seq)
    const physics=received&&trace.frames?.find((f:any)=>f.tick>received.tick)
    const shift=timing?.offset
    const offset=!shift||!received?.center?'未知':
      Math.fround(received.center[0]+shift)===received.x&&Math.fround(received.center[1])===received.y?'匹配':'偏移失败'
    return {sample:timing?.sample??null,sent,received:received??null,physicsTick:physics?.tick??null,
      drawSeq:draw?.seq??null,drawTick:draw?.tick??null,offset}
  })
}

// A historical run has no embedded diagnosis. Use its own immutable input
// copies, never the current draft, a new sidecar or a path named by a report.
function archivedDiagnosis(key:string|undefined,run:string,row:any,trace:any,report:any,read:(file:string)=>any){
  const ref=key?.match(/^([a-zA-Z0-9][a-zA-Z0-9_.-]{0,95})@([1-9]\d{0,9})$/)
  const device=report?.device?.match(/ (\d+)x(\d+) (mouse|touch)$/)
  if(!ref||!device||!trace||device[3]!==row.mode||row.id!==ref[1]||row.revision!==Number(ref[2]))return null
  const solution=row.kind==='solution'
  const doc=read(run+'/levels/'+ref[1]+'/'+ref[2]+'/'+(solution?'solution':'acceptance')+'.json')
  if(!doc||doc.levelId!==row.id||doc.revision!==row.revision||doc.seed!==row.seed)return null
  const test=solution?{...doc,id:'solve',kind:'solution',observeMs:0}:
    {...doc.cases?.find((c:any)=>c.id===row.caseId),kind:'author'}
  if(test.id!==row.caseId||!Array.isArray(test.steps))return null
  return diagnoseInput(trace,test,{width:Number(device[1]),height:Number(device[2])},row.firstFailure)
}

type Routes=Record<keyof typeof authorRoutes,string>
type Reader=(file:string)=>any
type Problem={path:string,reason:string}
type ReportProblem=(path:string,reason:string)=>void

// Old archives did not carry all of these witnesses. Check each available
// witness independently. A case number alone cannot distinguish two devices
// running the same case on the same seed.
function deviceOf(report:any){
  return typeof report?.device==='string'?report.device.match(/(?:^| )(\d+)x(\d+) (mouse|touch)$/):null
}
function sameMode(samples:any,mode:string){
  return samples===undefined||Array.isArray(samples)&&samples.every(s=>
    s&&typeof s==='object'&&(s.pointerType===undefined||s.pointerType===mode))
}
// A replay may stop before it has a manifest. Only compare the witnesses
// that were actually written. The original kit may differ from today's kit.
function matchingRun(summary:any,key:string,result:any){
  const args=summary?.command
  if(args!==undefined){
    if(!Array.isArray(args))return false
    const [id,revision]=key.split('@')
    for(const [flag,value] of [['--id',id],['--revision',revision]]){
      const i=args.indexOf(flag)
      if(i>=0&&(args.lastIndexOf(flag)!==i||args[i+1]!==value))return false
    }
  }
  return !result?.kitHash||typeof summary?.commit!=='string'||
    !summary.commit.startsWith('kit-')||summary.commit==='kit-'+result.kitHash
}
function matchingReport(report:any,row:any,summary:any,stem:string){
  const attachments=report?.evidence
  if(attachments!==undefined&&(!Array.isArray(attachments)||attachments.some(path=>
    typeof path!=='string'||/\.(?:first-error|frames)\.json$/.test(path)&&
      path!==stem+'.first-error.json'&&path!==stem+'.frames.json')))return false
  return report&&report.levelId===row.id&&report.revision===row.revision&&
    report.seed===row.seed&&report.caseId===row.caseId&&report.result===row.result&&
    (report.device===undefined||deviceOf(report)?.[3]===row.mode)&&
    (report.actual?.kind===undefined||report.actual.kind===row.kind)&&
    (report.errorCode===undefined||report.errorCode===row.code)&&
    (report.failures===undefined||Array.isArray(report.failures)&&report.failures[0]===row.firstFailure)&&
    (row.inputReason===undefined||row.inputReason===report.actual?.firstInputError?.reason)&&
    (row.inputStep===undefined||row.inputStep===report.actual?.firstInputError?.step)&&
    ['buildHash','commit','runtimeVersion'].every(k=>summary[k]===undefined||report[k]===undefined||summary[k]===report[k])&&
    sameMode(report.actual?.samples,row.mode)
}
function matchingTrace(trace:any,report:any,row:any,first:boolean){
  if(!trace||typeof trace!=='object'||Array.isArray(trace))return false
  // Final frames can include later receipts and draws. Never substitute them
  // for the checkpoint, even if someone has removed its report entry.
  if(trace.failureCapture!==undefined||first&&trace.dispatchClock!==undefined)return false
  if(trace.diagnosis!==undefined&&(!trace.diagnosis||typeof trace.diagnosis!=='object'||
    Array.isArray(trace.diagnosis)||!Object.keys(trace.diagnosis).length))return false
  const registered=first&&Array.isArray(report.evidence)
  if(registered&&(!report.evidence.includes(row.path.slice(0,-5)+'.first-error.json')||
    trace.errorCode!==row.code||trace.firstFailure!==row.firstFailure||
    !Number.isFinite(trace.elapsedMs)||trace.elapsedMs<0))return false
  if(!registered&&!trace.diagnosis&&!Array.isArray(trace.frames)&&!Array.isArray(trace.input)&&
    !Array.isArray(trace.dispatch))return false
  if((row.execution!==undefined&&trace.execution!==row.execution)||
    ['id','revision','caseId','mode','kind'].some(k=>trace[k]!==undefined&&trace[k]!==row[k]))return false
  const device=deviceOf(report),view=trace.diagnosis?.viewport
  if(view!==undefined&&device&&(view?.width!==Number(device[1])||view?.height!==Number(device[2])))return false
  if(trace.seed!==undefined&&trace.seed!==row.seed||
    trace.raw!==undefined&&(trace.raw?.id!==row.id||trace.raw?.revision!==row.revision)||
    trace.errorCode!==undefined&&trace.errorCode!==row.code||
    trace.firstFailure!==undefined&&trace.firstFailure!==row.firstFailure||
    trace.elapsedMs!==undefined&&report.elapsedMs!==undefined&&trace.elapsedMs!==report.elapsedMs||
    !sameMode(trace.input,row.mode))return false
  const samples=report.actual?.samples
  if(samples!==undefined){
    // An extra draw after a failure may append receipts. It cannot replace
    // earlier receipts or backfill the first-error observation.
    if(!Array.isArray(trace.input))return false
    if(!equal(trace.input,first?samples.slice(0,trace.input.length):samples))return false
  }
  if(report.input!==undefined&&!equal(trace.dispatch,report.input))return false
  const expected=report.actual?.firstInputError
  return expected===undefined||equal(trace.diagnosis?.firstError,expected)
}

// Keep the ordinary and controlled diagnoses on their existing failure format.
// Only a review supplies a problem collector and checks each archived attachment.
function failure(id:string,command:any,result:any,optional:Reader,routes:Routes,onInterrupt:string,
  key?:string,problem?:ReportProblem){
  const prefix='selfcheck/'+id+'/'
  const replay=optional(prefix+'replay.json')
  const firstLine=problem&&typeof replay?.stdout!=='string'?undefined:replay?.stdout?.split(/\r?\n/)[0]
  const run=problem?firstLine?.replaceAll('\\','/'):firstLine
  const declared=problem?(result?.error||result?.stderr||'').replaceAll('\\','/')
    .match(/\bE_REPLAY\s+(evidence\/replay-[\w-]+)(?:\s|$)/)?.[1]:undefined
  const safe=!!run&&/^evidence\/replay-[\w-]+$/.test(run)&&(!problem||
    command.op==='check'&&(!declared||declared===run&&replay?.exitCode!==0))
  if((replay||declared)&&!safe)problem?.(prefix+'replay.json','无法核对同一次失败的回放路径和退出记录')
  let summary=safe?optional(run+'/summary.json'):null
  if(problem&&safe&&!Array.isArray(summary?.cases))problem(run+'/summary.json','缺少有效的用例记录')
  if(problem&&summary&&key&&!matchingRun(summary,key,result)){
    problem(run+'/summary.json','回放命令或原工具包与该次记录不一致')
    summary=null
  }
  const symptom=result?.error||result?.stderr||onInterrupt
  const kind=classify(symptom)
  const cases:object[]=[]
  for(const [i,row] of (problem&&!Array.isArray(summary?.cases)?[]:summary?.cases??[]).entries()){
    const stem=run+'/case-'+(i+1)
    if(problem&&(!row||typeof row.id!=='string'||!Number.isSafeInteger(row.revision)||
      row.id+'@'+row.revision!==key||!Number.isSafeInteger(row.seed)||
      !['mouse','touch'].includes(row.mode)||!['solution','author'].includes(row.kind)||
      row.result==='失败'&&(typeof row.code!=='string'||typeof row.firstFailure!=='string'||replay?.exitCode===0)||
      row.result==='通过'&&(row.code!=null||row.firstFailure!=null||row.inputReason!=null)||
      !['通过','失败'].includes(row.result)||typeof row.caseId!=='string'||row.path!==stem+'.json')){
      problem(run+'/summary.json#/cases/'+i,'回放条目与命令身份或固定文件名不符')
      continue
    }
    if(row.result==='通过')continue
    // Paths in an author's reports never grant read authority.
    const report=optional(stem+'.json')
    if(problem&&!matchingReport(report,row,summary,stem)){
      problem(stem+'.json','无法核实失败用例的归属')
      continue
    }
    if(report?.actual?.observedSeed!==undefined&&report.actual.observedSeed!==row.seed)
      problem?.(stem+'.json','运行中观测到的种子与本次任务不一致')
    const firstFile=stem+'.first-error.json',checkpoint=optional(firstFile)
    const first=problem?checkpoint!==undefined||
      Array.isArray(report?.evidence)&&report.evidence.includes(firstFile):!!checkpoint
    const traceFile=first?firstFile:stem+'.frames.json'
    let trace=first?checkpoint:optional(traceFile)
    if(problem&&!matchingTrace(trace,report,row,first)){
      problem(traceFile,'缺少与本用例、设备和首败实收匹配的输入轨迹')
      trace=null
    }
    const kind=classify(row.code+' '+row.firstFailure,row.kind)
    const source=row.kind==='author'?'acceptance.json':'solution.json'
    const reproduction=[command.op,...command.args]
    let presses:ReturnType<typeof alignPresses>=[],inputDiagnosis=null
    try{
      presses=trace?alignPresses(trace):[]
      inputDiagnosis=trace?.diagnosis??archivedDiagnosis(key,run!,row,trace,report,optional)
    }catch(error){
      if(!problem||(error as NodeJS.ErrnoException).code)throw error
      problem(traceFile,'无法读取输入诊断')
    }
    cases.push({case:row.mode+'/'+row.kind+'/'+row.caseId,seed:row.seed,kind,route:routes[kind],
      reproduction,source:['level.json',source],confidence:'按首个错误码初判，须核对原始轨迹及解法',
      symptom:row.firstFailure,code:row.code,evidence:stem+'.json',expected:report?.expected??null,
      actual:report?.actual??null,presses,inputDiagnosis})
  }
  // In a review an interrupted attempt links to its actual command. The
  // original diagnose entry retains its historical wire format.
  return {attempt:id,op:command.op,args:command.args,evidence:prefix+(problem&&!result?'command.json':'result.json'),
    symptom,kind:cases.length?null:kind,route:cases.length?null:routes[kind],cases}
}
export function collectFailures(work:string,current:string,routes:Routes,onInterrupt:string,key?:string){
  const read=(file:string)=>JSON.parse(readFileSync(resolve(work,file),'utf8'))
  const optional=(file:string)=>existsSync(resolve(work,file))?read(file):null
  const failures:object[]=[]
  for(const id of readdirSync(resolve(work,'selfcheck')).sort()){
    if(!/^\d{13}-[\w-]{6}$/.test(id)||id===current)continue
    const prefix='selfcheck/'+id+'/'
    const command=key?optional(prefix+'command.json'):read(prefix+'command.json'),result=optional(prefix+'result.json')
    if(!command){ failures.push({id,symptom:'中断的操作缺少命令记录，请保留现场'}); continue }
    if((key&&!command.args?.includes(key))||result?.exitCode===0)continue
    failures.push(failure(id,command,result,optional,routes,onInterrupt,key))
  }
  return failures
}
export function authorDiagnosis(key:string,work:string,current:string){
  return {schemaVersion:1,key,failures:collectFailures(work,current,authorRoutes,'缺少退出记录，保留中断现场后重试',key)}
}

type Attempt={id:string,op:string,state:'success'|'failed'|'interrupted'|'unreadable',kitHash?:string}
const operations=new Set(['compose','draft','layout','inputs','cover','check','verified','usage',
  'diagnose','visual','views','review-art','fit'])

// Some legacy commands omit a key. A supplied identity must always agree with
// the recorded command, including the nested draft and layout identities.
function sameSubject(output:any,key:string,op:string){
  const usage=op==='usage'?output:op==='draft'?output.usage:undefined
  if(usage?.levels!==undefined&&(!Array.isArray(usage.levels)||usage.levels.length!==1||
    usage.levels[0]?.key!==key))return false
  return [output,output.info,output.level,output.review?.identity].every(doc=>{
    if(!doc||typeof doc!=='object')return true
    const id=doc.id??doc.levelId
    return (doc.key===undefined||doc.key===key)&&
      (id===undefined&&doc.revision===undefined||
        typeof id==='string'&&Number.isSafeInteger(doc.revision)&&id+'@'+doc.revision===key)
  })
}

// The public entry point has already validated the key and walked the project
// (including all attempt directories) to reject redirects and linked files.
export function reviewHistory(key:string,work:string,current:string){
  const failures:ReturnType<typeof failure>[]=[],unreadable:Problem[]=[],unattributed:Problem[]=[]
  const attempts:Attempt[]=[]
  const problem=(path:string,reason:string)=>{
    if(!unreadable.some(p=>p.path===path))unreadable.push({path,reason})
  }
  const optional=(path:string)=>{
    try{return JSON.parse(readFileSync(resolve(work,path),'utf8').replace(/^\uFEFF/,''))}
    catch(error){
      if((error as NodeJS.ErrnoException).code==='ENOENT')return undefined
      if(!(error instanceof SyntaxError))throw error
      problem(path,'JSON 损坏')
      return null
    }
  }
  for(const id of readdirSync(resolve(work,'selfcheck')).sort()){
    if(!/^\d{13}-[\w-]{6}$/.test(id)||id===current)continue
    const prefix='selfcheck/'+id+'/',path=prefix+'command.json'
    const command=optional(path)
    if(command===undefined){unattributed.push({path,reason:'缺少命令，无法核对修订'});continue}
    if(!command||typeof command.op!=='string'||!Array.isArray(command.args)){
      problem(path,'命令结构损坏')
      continue
    }
    const {op,args}=command
    if(!operations.has(op)||typeof args[0]!=='string'||!/^([a-zA-Z0-9][a-zA-Z0-9_.-]{0,95})@[1-9]\d{0,9}$/.test(args[0])||
      args.length!==1&&!(op==='diagnose'&&args.length===2&&args[1]==='--review')){
      unattributed.push({path,reason:'无法确认命令及唯一修订'})
      continue
    }
    if(args[0]!==key)continue
    const resultPath=prefix+'result.json',result=optional(resultPath)
    const entry:Attempt={op,id,state:'unreadable'}
    attempts.push(entry)
    if(result!==undefined&&(!Number.isSafeInteger(result?.exitCode)||
      result.stdout!==undefined&&typeof result.stdout!=='string'||
      result.stderr!==undefined&&typeof result.stderr!=='string'||result.error!==undefined&&typeof result.error!=='string')){
      problem(resultPath,'退出记录结构损坏')
      continue
    }
    entry.kitHash=typeof result?.kitHash==='string'?result.kitHash:undefined
    if(result?.exitCode===0){
      try{
        const output=JSON.parse(result.stdout)
        if(!output||typeof output!=='object'||Array.isArray(output))throw Error()
        if(!sameSubject(output,key,op)){
          problem(resultPath,'成功记录与命令指定的修订不一致')
          continue
        }
      }
      catch{problem(resultPath,'成功记录缺少可读的输出');continue}
      entry.state='success'
      continue
    }
    entry.state=result===undefined?'interrupted':'failed'
    failures.push(failure(id,command,result,optional,authorRoutes,'缺少退出记录，保留中断现场后重试',key,problem))
  }
  return {failures,unreadable,unattributed,attempts}
}
