import {checkObservation} from '../../tools/trace-audit'
import {recordShortWindow} from './short-window'
import {existsSync} from 'node:fs'
import {basename,resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {checkScope,schedule} from '../../tools/runs'
import {jobStamp,matchRun,checkSets,digest} from '../../tools/approval'
import type {Approved} from './approved'
import required from '../../tools/candidate-cases.json'
import {options,plan} from '../../tools/replay-core'
import type {Entry,QAInput,Report} from '../shared/types'
import {file,json,manifest,sha,tree} from './manifest'
import type {Revision} from './snapshot'

type Case=NonNullable<Report['cases']>[number]
type Audit={report:Report; verify:()=>void}
type Images=Map<string,{path:string;hash:string}>
function assert(ok:unknown,reason:string):asserts ok {
  if(!ok) throw Error(reason)
}
const blocked=(run:string,summary:string):Report=>({run,result:'阻塞',summary,expected:0,actual:0})
const checkEqual=(a:unknown,b:unknown,why:string)=>assert(isDeepStrictEqual(a,b),why)
const safe=(error:unknown)=>error instanceof Error&&error.message.startsWith('核验')?error.message:'核验失败，文件缺失或格式异常'

type Job=ReturnType<typeof schedule>['jobs'][number]
function expectedCases(job:Job,levels:string){
  const opt=options(job.args)
  const negatives=opt.kind==='solution'?0:json(file(resolve(levels,job.id,job.rev,'acceptance.json'))).cases.length
  return opt.modes.length*(negatives+(opt.kind==='author'?0:1))
}
export function fullCount(entry:Entry,levels:string){
  if(!['current','history','lab','gallery'].includes(entry.group))return 0
  const {jobs}=schedule(['--all','--scope',entry.group],levels)
  if(entry.group==='current'){
    const cases=json(file(resolve(levels,entry.id,String(entry.revision),'acceptance.json'))).cases
    if(!isDeepStrictEqual(cases.map((c:{id:string})=>c.id).sort(),required[entry.key as keyof typeof required]))return 0
  }
  return jobs.filter(job=>job.id+'@'+job.rev===entry.key).reduce((sum,job)=>sum+expectedCases(job,levels),0)
}

export function readQA(path:string,entries:Entry[],levels='../production/levels') {
  const data=file(path),hash=sha(data)
  const list:QAInput[]=json(data)
  assert(Array.isArray(list)&&list.length>0,'核验失败，独立摘要为空')
  const results=new Map<string,Audit[]>()
  for(const row of list){
    const entry=entries.find(item=>item.key===row.key)
    assert(entry,'核验失败，独立摘要对应未知关卡')
    const {run,result,summary,expected,actual}=row
    const requiredCount=entry.playable?fullCount(entry,levels):0
    const valid=typeof run==='string'&&/^[\w.-]{1,90}$/.test(run)
    const matching=entry.playable&&entry.observeHash&&row.playerHash===entry.playerHash&&
      row.contentHash===entry.contentHash&&row.observeHash===entry.observeHash
    const ok=matching&&valid&&typeof summary==='string'&&summary.trim()&&summary.length<=1000&&
      ['通过','失败','未测','阻塞'].includes(result)&&Number.isSafeInteger(expected)&&
      Number.isSafeInteger(actual)&&actual>=0&&expected>=actual&&requiredCount>0&&expected===requiredCount&&
      (result!=='通过'||actual===requiredCount)
    const report=ok?{run,result,summary,expected,actual,proof:hash}:
      {...blocked(valid?run:'独立复验','独立复验的摘要、身份或数量不符，完整计划应测 '+requiredCount+' 局'),
        expected:requiredCount,actual:matching&&Number.isSafeInteger(actual)&&actual>=0?actual:0}
    const audits=results.get(row.key)??[]
    audits.push({report,verify:()=>assert(sha(file(path))===hash,'核验失败，独立摘要变动')})
    results.set(row.key,audits)
  }
  return results
}

// R07 report() writes an audit directory and mutates the CLI exit code. Reuse its
// schedule and input checks, auditing the original files strictly read-only.
export async function readRun(path:string,entries:Entry[],items:Map<string,Revision>,levels:string,images:Images,
  sourceCommit?:string,approved?:Approved){
  const dir=path.replaceAll('\\','/')
  assert(/^evidence\/suite-[\w-]+$/.test(dir),'核验失败，运行目录应为 evidence/suite-*')
  const run=basename(dir)
  const results=new Map<string,Audit>()
  const byKey=new Map<string,Case[]>(),totals=new Map<string,number>()
  const issues:string[]=[]
  const actualKeys:string[]=[]
  const where=(job:Job,mode?:string)=>{
    const opt=options(job.args),key=job.id+'@'+job.rev
    return [key,job.group,'seed',opt.seed??items.get(key)?.level.seed,mode??opt.modes.join('/')].join(' ')
  }
  let affected=entries
  const checks:(()=>void)[]=[]
  const verify=()=>checks.forEach(check=>check())
  function read(name:string) {
    const p=dir+'/'+name,bytes=file(p),h=sha(bytes)
    checks.push(()=>assert(sha(file(p))===h,'核验失败，报告文件变化 '+name))
    return bytes
  }
  try{
    const planBytes=read('plan.json'),saved=json(planBytes)
    const command:string[]=saved.command
    assert(Array.isArray(command)&&command[0]==='test'&&command.every(s=>typeof s==='string'),'核验失败，命令格式')
    const args=command.slice(1)
    if(approved){
      checkEqual(args,['--all','--approved',approved.id],'核验失败，运行未绑定本次批准范围')
      matchRun(approved.id,approved.a,saved,run)
    }else assert(!args.includes('--approved')&&!saved.approval,'核验失败，请指定批准范围')
    // Never ask the scheduler to read arbitrary locations from a report.
    assert(!args.some(arg=>arg.startsWith('--levels='))&&
      (!args.includes('--levels')||resolve(args[args.indexOf('--levels')+1])===resolve(levels)),
    '核验失败，运行来源目录不符')
    const {scope,jobs}=schedule(args,levels)
    const affectedKeys=new Set(jobs.map(job=>job.id+'@'+job.rev))
    // R07 --all resolves "current" when run. A later promotion must never
    // relabel that run (including its failures) against today's candidates.
    if(scope==='current'&&saved.scope===scope&&Array.isArray(saved.jobs)&&saved.jobs.length){
      const original=new Set(saved.jobs.map((job:Job)=>job.id+'@'+job.rev))
      const prior=entries.filter(e=>e.group==='history'&&original.has(e.key))
      if(prior.length===original.size){
        for(const entry of prior)results.set(entry.key,{verify,report:
          blocked(run,'旧候选 '+entry.key+' 的原始批次。请查阅当时的归档，历史范围需另行复测。')})
        return results
      }
    }
    const selected=entries.filter(e=>affectedKeys.has(e.key))
    assert(selected.length&&affectedKeys.size===selected.length,'核验失败，目录中无此版本')
    affected=selected
    assert(jobs.every(job=>!job.args.includes('--all')&&resolve(options(job.args).levels)===resolve(levels)),
      '核验失败，输入目录不符')
    for(const job of jobs){
      const key=job.id+'@'+job.rev
      totals.set(key,(totals.get(key)??0)+expectedCases(job,levels))
      byKey.set(key,[])
    }
    const indexBytes=read('index.json'),groups=json(indexBytes),original=read('report.json')
    const reissue=approved?.reissue
    const reportBytes=reissue?read(reissue.folder+'/report.json'):original
    const previous=json(original),report=reissue?json(reportBytes):previous
    assert(previous.reissue===undefined,'核验失败，原报告被重出件替换')
    const metadata:Partial<Report>=approved?{reportHash:sha(reportBytes)}:{}
    if(reissue){
      assert(previous.scope===scope&&isDeepStrictEqual(previous.command,command)&&isDeepStrictEqual(previous.groups,groups)&&
        ['失败','通过'].includes(previous.result),'核验失败，重出报告缺少可关联的原始结果')
      assert(sha(reportBytes)!==sha(original),'核验失败，重出报告与原件相同')
      checkEqual(report.reissue,{folder:reissue.folder,run,originalHash:sha(original),planHash:sha(planBytes),
          indexHash:sha(indexBytes)},'核验失败，重出报告不属于本次运行、原报告或重出目录')
      metadata.reissue={...reissue,originalHash:sha(original),originalResult:previous.result}
    }
    if(!isDeepStrictEqual(saved.jobs,jobs)){
      const lost=jobs.find(job=>!saved.jobs?.some((savedJob:Job)=>isDeepStrictEqual(savedJob,job)))
      issues.push('计划缺组或种子变化 '+(lost?where(lost):'次序异常'))
    }
    if(read('run.tsv').toString()!==sha(planBytes)+'\t'+sha(indexBytes)+'\n')issues.push('计划或索引变化')
    checkEqual(saved.inputs,await checkScope(scope,jobs),'核验失败，原始生产输入不符')
    if(!isDeepStrictEqual(report.groups,groups))issues.push('报告索引不符')
    checkEqual(report.command,command,'核验失败，报告命令不符')
    assert(scope===saved.scope&&scope===report.scope&&!saved.errors?.length,'核验失败，计划范围不符')
    if(jobs.length!==groups.length)issues.push('执行组数量不符')
    const partial=scope==='single'||(args.includes('--mode')&&args[args.indexOf('--mode')+1]!=='both')||
      args.some(a=>a.startsWith('--mode=')&&a!=='--mode=both')
    const paths=new Set<string>(),traces=new Set<string>()
    let count=0,failed=false,commit=''
    for(const [i,job] of jobs.entries()){
      let location=where(job)
      try{
        const key=job.id+'@'+job.rev
        const indexInRun=groups.findIndex((g:Job)=>g?.id===job.id&&g.rev===job.rev&&g.group===job.group)
        assert(indexInRun>=0,'核验失败，缺少执行组')
        if(indexInRun!==i&&groups.length===jobs.length)issues.push(location+' 执行组次序异常')
        const group=groups[indexInRun]
        const item=items.get(key)
        assert(item&&group.id===job.id&&group.rev===job.rev&&group.group===job.group&&
          /^evidence\/replay-[\w-]+$/.test(group.path),'核验失败，执行组不符')
        const p:string=group.path
        assert(!paths.has(p),'核验失败，重复使用同一组证据')
        paths.add(p)
        const fields=tree(p),digests=manifest(fields)
        const pinned=read((i+1)+'.tsv')
        assert(sha(pinned)===group.tree,'核验失败，证据清单不符')
        if(digests.hash!==group.tree){
          const original=new Set(pinned.toString().trimEnd().split('\n'))
          assert(digests.tsv.trimEnd().split('\n').every(line=>original.has(line)),'核验失败，证据清单内容变化')
          issues.push(location+' 证据清单缺文件')
        }
        const fingerprint=digests.hash
        checks.push(()=>assert(manifest(tree(p)).hash===fingerprint,'核验失败，原始证据变化'))
        const summaryBytes=fields.get('summary.json')!
        const summary=json(summaryBytes)
        assert(sha(summaryBytes)===group.digest&&summary.buildHash===sha(fields.get('build.tsv')!)&&
          summary.buildHash===affected.find(e=>e.key===key)?.observeHash,'核验失败，观测构建不符')
        if(approved)checkEqual(summary.job,jobStamp(run,i+1,job),'核验失败，执行组来自其他运行或轮次')
        checkEqual(summary.command,job.args,'核验失败，回放命令变化')
        commit ||= summary.commit
        assert(commit&&summary.commit===commit&&(!sourceCommit||commit===sourceCommit),'核验失败，源码提交不符')
        if(approved)assert(summary.dirty===approved.a.source.dirty&&commit===approved.a.source.commit&&
          summary.buildHash===approved.a.observeHash,'核验失败，批准基座不符')
        const opt=options(job.args),base='levels/'+item.id+'/'+item.revision+'/'
        const authored=(name:string)=>json(file(resolve(levels,item.id,job.rev,name+'.json')))
        const suite=plan(item,opt,item.level,opt.kind==='author'?undefined:authored('solution'),
          opt.kind==='solution'?undefined:authored('acceptance'))
        const selectedFiles=new Map(item.data)
        for(const [name,doc] of Object.entries(suite.documents)){
          const nameInRun=base+name+'.json',data=fields.get(nameInRun)!
          checkEqual(doc,json(data),'核验失败，种子或回放内容不符')
          selectedFiles.set(nameInRun,data)
        }
        const content=manifest(selectedFiles)
        assert(fields.get('content-0.tsv')?.toString()===content.tsv,'核验失败，内容清单不符')
        for(const [name,bytes] of selectedFiles)assert(fields.get(name)?.equals(bytes),'核验失败，实际回放内容变化')
        const tests=opt.modes.flatMap(mode=>suite.trials.map(trial=>({mode,trial})))
        if(tests.length!==group.count||tests.length!==summary.cases.length)issues.push(location+' 用例数量不符')
        const cases=byKey.get(key)??[]
        byKey.set(key,cases)
        for(const [index,{mode,trial}] of tests.entries()){
          location=where(job,mode)+' '+trial.id
          try{
            const raw=summary.cases[index],prefix='case-'+(index+1)
            const row=report.cases.find((r:{path:string})=>r.path===p+'/'+prefix+'.json')
            if(!issues.length)checkEqual(row,report.cases[count],'核验失败，报告用例次序不符')
            const data=json(fields.get(prefix+'.json')!),png=fields.get(prefix+'.png')
            const viewport=mode==='touch'||opt.viewport?'390x844':'1280x720'
            const passed=data.result==='通过'
            const seed=suite.level.seed
            if(approved){
              const trace=json(fields.get(prefix+'.frames.json')!)
              assert(raw.execution===summary.job+'/'+index&&trace.execution===raw.execution,'核验失败，原始轨迹跨轮次')
              const legacy=!existsSync(resolve(approved.root,'workshop/tools/input-proof.ts'))
              checkObservation(trace,suite.level,mode,opt.offset,trial.steps,png!,passed,
                {report:data,trial,viewport,legacy,seen:traces})
            }
            assert(raw.caseId===trial.id&&raw.kind===trial.kind&&raw.mode===mode&&raw.path===p+'/'+prefix+'.json'&&
              raw.id===job.id&&raw.revision===item.revision&&raw.seed===seed&&raw.result===data.result&&
              data.levelId===job.id&&data.revision===item.revision&&data.caseId===trial.id&&data.seed===seed&&
              data.actual.contentHash===content.hash&&data.actual.kind===trial.kind&&
              data.buildHash===summary.buildHash&&data.commit===commit&&data.device.endsWith(' '+viewport+' '+mode)&&
              data.expected.settlements===trial.expected.settlements&&['通过','失败'].includes(data.result)&&
              (!passed||(!raw.code&&!data.errorCode&&data.actual.observedSeed===seed&&
                data.actual.settlements===trial.expected.settlements)),'核验失败，逐局参数、结果或归属不符')
            assert(png&&png.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&
              fields.get(prefix+'.frames.json')?.length&&
              data.evidence.includes(raw.path.replace(/\.json$/,'.png'))&&data.evidence.includes(p+'/'+prefix+'.frames.json'),
            '核验失败，缺少截图或原始证据')
            // R07 can stop at input failure before the first settlement observation.
            // JSON omits that tick. Keep explicit null, measured ticks and passing cases strict.
            const tick=data.actual.firstSettlementTick
            assert(!Object.hasOwn(raw,'tick')&&(passed||raw.code&&raw.code===data.errorCode),
              '核验失败，摘要步号或错误码不符')
            const unmeasured=!passed&&tick===undefined&&
              ['settlements','raw','tick'].every(field=>!Object.hasOwn(data.actual,field))
            if(!unmeasured){
              // A copied summary can agree with a contradictory measurement.
              // assess() emits null iff no settlement was observed.
              const {settlements,tick:last}=data.actual
              assert(Number.isSafeInteger(settlements)&&settlements>=0&&
                (last===undefined||Number.isSafeInteger(last)&&last>=0)&&
                (settlements===0?tick===null:Number.isSafeInteger(tick)&&tick>=0&&(last===undefined||tick<=last)),
              '核验失败，结算次数、首结算步与最后观测步不符')
            }
            const settlement=unmeasured?{}:{tick}
            checkEqual(row,{...raw,group:job.group,device:data.device,commit,dirty:summary.dirty,build:summary.buildHash,
              content:content.hash,...settlement,evidence:data.evidence,firstFailure:raw.firstFailure??null},
            '核验失败，报告逐局结果不符')
            const token=sha(png)
            if(approved)actualKeys.push(digest({key,group:job.group,caseId:raw.caseId,kind:raw.kind,
              mode:raw.mode,viewport,seed:raw.seed,repeat:Number(job.group.split('-')[1]??1),offset:opt.offset}))
            count++
            images.set(token,{path:p+'/'+prefix+'.png',hash:token})
            const reason=!passed?' · '+(String(raw.code).match(/^E_[A-Z_]+$/)?.[0]??'执行失败'):''
            const repeat='复测 '+key+'，重置后以 '+mode+'、'+viewport+'、种子 '+seed+' 重跑 '+job.group+
              (opt.offset?'，水平偏移 '+opt.offset+' px':'')+'，定位 '+prefix
            cases.push({name:job.group+' · '+trial.id,mode,seed,result:data.result,viewport,image:token,
              detail:'结算次数：预期 '+trial.expected.settlements+'，实测 '+(data.actual.settlements??'未知')+reason+'。'+repeat})
            if(!passed&&raw.code==='E_TIMEOUT'&&trial.kind==='author')
              recordShortWindow(cases.at(-1)!,trial,data,fields.get(prefix+'.frames.json')!)
            failed ||= !passed
          }catch(error){issues.push(location+' '+safe(error))}
        }
        failed ||= !!(group.exit||group.errors.length||group.failed.length||summary.errors.length)
      }catch(error){issues.push(location+' '+safe(error))}
    }
    if(report.cases.length!==count||report.result!==(failed?'失败':'通过')||(!failed&&report.errors.length))
      issues.push('汇总不符')
    if(approved){
      try{checkSets(approved.a.matrix.map(digest),actualKeys)}
      catch{issues.push('逐局键与批准矩阵不符')}
    }
    for(const [key,cases] of byKey){
      const first=cases.find(c=>c.result==='失败')
      const failedRow=issues.length?report.cases.find((row:any)=>row?.id+'@'+row?.revision===key&&row.result==='失败'):null
      const label=(x:unknown)=>typeof x==='string'&&/^[\w.-]{1,96}$/.test(x)?x:'未知'
      const unverified=failedRow?' · 原报告首败（证据待核） '+label(failedRow.group)+' '+label(failedRow.caseId)+
        ' '+label(failedRow.mode)+' seed '+(Number.isSafeInteger(failedRow.seed)?failedRow.seed:'未知')+' '+label(failedRow.code):''
      const summary=(partial?(first?'局部测试失败':'局部核对，不能证明全量'):(issues.length?'待核验批次 ':'完整批次 ')+scope)+' · '+commit.slice(0,8)+
        (first?' · 首败 '+first.name+' '+first.mode+' seed '+first.seed:failed?' · 批次存在失败':'')+
        unverified+(issues.length?' · '+issues.slice(0,6).join('；'):'')
      if(approved){
        const extra=approved.a.members.find(m=>m.key===key)!.extra
        metadata.extras=[{label:'作者加测（已含在计划内）',expected:extra.length*2,
          actual:cases.filter(c=>extra.some(name=>c.name==='negative · '+name)).length}]
      }
      results.set(key,{verify,report:{...metadata,run,proof:issues.length?undefined:sha(indexBytes),result:first?'失败':partial||failed||issues.length?'阻塞':'通过',summary,
        actual:cases.length,expected:totals.get(key)!,cases}})
    }
  }catch(error){
    for(const entry of affected){
      const cases=byKey.get(entry.key)??[]
      results.set(entry.key,{report:{...blocked(run,safe(error)),expected:totals.get(entry.key)??0,actual:cases.length,cases},verify})
    }
  }
  return results
}
