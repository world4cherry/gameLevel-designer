import {checkObservation} from './trace-audit'
import {spawnSync,execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {resolve,basename} from 'node:path'
import {jobStamp,loadApproval,approvalRoot,checkLive,runBinding,matchRun,checkSets,digest,type Approval} from './approval'
import {production} from './production'
import {options,plan as replayPlan,uniqueOptions} from './replay-core'
import required from './candidate-cases.json'
import suites from './suites.json'

const read=(path:string)=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
const save=(path:string,data:unknown)=>writeFileSync(path,JSON.stringify(data,null,2)+'\n')
const hashFile=(path:string)=>createHash('sha256').update(readFileSync(path)).digest('hex')
type Job={id:string,rev:string,group:string,args:string[]}
type Input={id:string,revision:number,seed:number,hash:string,docs:Record<string,string>}
function evidenceHash(run:string,list:string,verify=false){
  return execFileSync(process.execPath,['tools/hash.mjs',run,list],{
    encoding:'utf8',env:{...process.env,CHECK:verify?'1':'0'},stdio:['ignore','pipe','pipe']}).split(' ')[0]
}
function docHash(doc:any){
  return createHash('sha256').update(JSON.stringify(doc)).digest('hex')
}
export function targets(scope:string):string[]{
  if(!Object.hasOwn(suites,scope))throw Error('E_SCOPE /scope '+scope)
  const list=suites[scope as keyof typeof suites]
  if(!list.length||new Set(list).size!==list.length)throw Error('E_SCOPE /scope empty or duplicate')
  return list
}

// Pin each revision before starting any browser. Missing files remain planned failures.
export function schedule(args:string[],root:string){
  uniqueOptions(args)
  if(args.includes('--approved')){
    if(args.length!==3||args[0]!=='--all'||args[1]!=='--approved')throw Error('E_ARGS --all --approved <hash>')
    const id=args[2],a=loadApproval(id)
    const jobs:Job[]=[]
    for(const m of a.members){
      const add=(group:string,...extra:string[])=>jobs.push({id:m.id,rev:String(m.revision),group,
        args:['--levels','evidence/approved/'+id+'/production/levels','--id',m.id,'--revision',String(m.revision),...extra]})
      add('negative','--case','author','--mode','both')
      for(let i=1;i<=3;i++)add('normal-'+i,'--case','solution','--mode','both',...(m.random?['--seed',String(41+i)]:[]))
      add('offset','--case','solution','--mode','touch','--offset-x','4')
    }
    return {scope:'approved',jobs}
  }
  const single=!args.includes('--all')
  if(single){
    if(!args.includes('--id')||!args.includes('--revision'))throw Error('E_ID /id /revision or --all')
    const opts=options(args)
    const sel=opts.selections[0]
    return {scope:'single',jobs:[{id:sel.id,rev:String(sel.revision),group:'single',args}]}
  }
  const {values:{scope='current',mode='both',levels=root}}=parseArgs({args,options:{
    all:{type:'boolean'},scope:{type:'string'},mode:{type:'string'},levels:{type:'string'}}})
  if(!['mouse','touch','both'].includes(mode))throw Error('E_MODE /mode')
  const jobs:Job[]=[]
  for(const item of targets(scope)){
    const [id,rev]=item.split('@')
    const add=(group:string,...extra:string[])=>jobs.push({id,rev,group,args:[
      '--levels',levels,'--id',id,'--revision',rev,...extra]})
    if(scope!=='current'){
      add('all','--mode',mode,...(scope==='history'?[]:['--viewport','390x844']))
      continue
    }
    add('negative','--case','author','--mode',mode)
    let random=false
    try{
      const level=read(levels+'/'+id+'/'+rev+'/level.json')
      random=level.objects.some((o:any)=>o.behaviors?.some((b:any)=>b.type==='wander'))
    }catch{ /* replay reports malformed or missing data for this exact selection */ }
    for(let i=0;i<3;i++)add('normal-'+(i+1),'--case','solution','--mode',mode,...(random?['--seed',String(42+i)]:[]))
    if(mode!=='mouse')add('offset','--case','solution','--mode','touch','--offset-x','4')
  }
  return {scope,jobs}
}

export function evidenceRun(){
  mkdirSync('evidence',{recursive:true})
  return mkdtempSync('evidence/suite-'+Date.now()+'-')
}

type Group=Omit<Job,'args'>&{path:string,exit:number,count:number,failed:string[][],errors:string[],digest:string,tree?:string}
// Last resort for an unresponsive Node worker. The in-page step and trial
// deadlines remain the first line of defence and never borrow this allowance.
export function processBudget(args:string[]){
  const opt=options(args)
  const sel=opt.selections[0]
  const base=resolve(opt.levels,sel.id,String(sel.revision))
  let budget=60000
  try{
    const get=(name:string)=>read(resolve(base,name+'.json'))
    const suite=replayPlan(sel,opt,get('level'),opt.kind==='author'?undefined:get('solution'),
      opt.kind==='solution'?undefined:get('acceptance'))
    for(const trial of suite.trials)budget+=opt.modes.length*(trial.timeoutMs+240000)
  }catch{return 1800000} // Preserve the child diagnostic for invalid inputs.
  return Math.min(2147483647,budget)
}
function runOne(job:Job,dir:string,index:number,approval?:Approval,nav?:string):Group{
  const runner=import.meta.url.endsWith('.mjs')?['tools/replay.mjs']:['--import','tsx','tools/replay.ts']
  const proc=spawnSync(process.execPath,[...runner,...job.args],{encoding:'utf8',timeout:processBudget(job.args),killSignal:'SIGKILL',
    env:{...process.env,SHOWCASE:'0',WORKSHOP_JOB:approval?jobStamp(basename(dir),index,job):undefined,WORKSHOP_APPROVED_ORIGIN:approval?JSON.stringify(approval.source):undefined,WORKSHOP_APPROVED_NAV:nav}})
  const output=proc.stdout??'',path=output.trim().split(/\r?\n/)[0]
  writeFileSync(dir+'/'+index+'.log',output+'\n'+(proc.stderr??'')+(proc.error??''))
  const {id,rev,group}=job
  const row:Group={id,rev,group,path,exit:proc.status??1,count:0,failed:[],errors:[],digest:''}
  try{
    if(!/^evidence\/replay-[\w-]+$/.test(path))throw Error('E_RUN /path see '+index+'.log')
    const summary=read(path+'/summary.json')
    row.digest=hashFile(path+'/summary.json')
    row.tree=evidenceHash(path,dir+'/'+index+'.tsv')
    row.count=summary.cases.length
    row.failed=summary.cases.filter((c:any)=>c.code).map((c:any)=>[c.caseId,c.firstFailure])
    row.errors=summary.errors
    if(!row.count&&!row.errors.length)row.errors.push('E_EMPTY /cases')
  }catch(e){row.errors.push(String(e))}
  if(proc.error)row.errors.push('E_WORKER '+String(proc.error))
  if(row.errors.length||row.failed.length)row.exit=1
  return row
}

// Read the original run, never infer a pass from a missing group or from the
// number of error messages. Reports may be regenerated without playing again.
export function report(dir:string){
  if(!/^evidence[\\/]suite-[\w-]+$/.test(dir))throw Error('E_PATH /run '+dir)
  const plan=read(dir+'/plan.json')
  const groups:Group[]=read(dir+'/index.json')
  const errors:string[]=[...(plan.errors??[])],cases:any[]=[]
  if(!existsSync(dir+'/run.tsv')||readFileSync(dir+'/run.tsv','utf8')!==hashFile(dir+'/plan.json')+'\t'+hashFile(dir+'/index.json')+'\n')
    errors.push('E_HASH /plan or /index')
  if(!plan.jobs.length||plan.jobs.length!==groups.length)errors.push('E_INCOMPLETE /groups')
  const builds=new Set<string>(),seenPaths=new Set<string>(),traces=new Set<string>()
  for(const [i,g] of groups.entries()){
    try{
      const job=plan.jobs[i]
      if(!job||g.id!==job.id||g.rev!==job.rev||g.group!==job.group||
          !/^evidence\/replay-[\w-]+$/.test(g.path))throw Error('E_MISMATCH /group')
      if(seenPaths.has(g.path))throw Error('E_DUPLICATE /group/path')
      seenPaths.add(g.path)
      if(g.exit||g.errors.length||g.failed.length)errors.push(...g.errors,'E_RUN '+g.path)
      const file=g.path+'/summary.json'
      if(hashFile(file)!==g.digest)throw Error('E_HASH '+file)
      if(!g.tree||g.tree!==evidenceHash(g.path,dir+'/'+(i+1)+'.tsv',true))throw Error('E_HASH /evidence')
      const summary=read(file)
      if(plan.approval&&summary.job!==jobStamp(basename(dir),i+1,job))throw Error('E_BINDING /job')
      if(!g.count||summary.cases.length!==g.count||JSON.stringify(summary.command)!==JSON.stringify(job.args))
        throw Error('E_INCOMPLETE /cases')
      if(summary.errors.length)errors.push(...summary.errors)
      builds.add(summary.buildHash)
      const opts=options(job.args)
      if(opts.selections.length!==1||opts.selections[0].id!==g.id||String(opts.selections[0].revision)!==g.rev)
        throw Error('E_MISMATCH /selection')
      const source:Input|undefined=plan.inputs?.find((v:Input)=>v.id===g.id&&String(v.revision)===g.rev)
      if(!source)throw Error('E_INCOMPLETE /inputs')
      const seed=opts.seed??source.seed
      const content=hashFile(g.path+'/content-0.tsv')
      if(hashFile(g.path+'/build.tsv')!==summary.buildHash)throw Error('E_HASH /build')
      const names=['level',...(opts.kind==='author'?[]:['solution']),...(opts.kind==='solution'?[]:['acceptance'])]
      if(source.docs.art)names.push('art')
      for(const name of names){
        const doc=read(g.path+'/levels/'+g.id+'/'+g.rev+'/'+name+'.json')
        if(name!=='art'){
          if(doc.seed!==seed)throw Error('E_MISMATCH /seed '+name)
          doc.seed=source.seed
        }
        if(docHash(doc)!==source.docs[name])throw Error('E_HASH /inputs/'+name)
        if(plan.approval){
          const pinned=resolve(approvalRoot(plan.approval.id),'production/levels',g.id,g.rev,name+'.json')
          if(docHash(read(pinned))!==source.docs[name])throw Error('E_HASH /approved/inputs/'+name)
        }
      }
      const root=g.path+'/levels/'+g.id+'/'+g.rev+'/'
      const suite=replayPlan(opts.selections[0],opts,read(root+'level.json'),
        opts.kind==='author'?undefined:read(root+'solution.json'),
        opts.kind==='solution'?undefined:read(root+'acceptance.json'))
      const trials=opts.modes.flatMap(mode=>suite.trials.map(trial=>({mode,trial})))
      const expected=trials.map(({mode,trial})=>mode+'/'+trial.kind+'/'+trial.id)
      const actual=summary.cases.map((c:any)=>c.mode+'/'+c.kind+'/'+c.caseId)
      if(JSON.stringify(actual)!==JSON.stringify(expected))errors.push('E_INCOMPLETE '+g.path+'/modes')
      for(const [index,c] of summary.cases.entries()){
        const prefix=g.path+'/case-'+(index+1)
        if(c.path!==prefix+'.json')throw Error('E_MISMATCH /cases/'+index+'/path')
        const item=read(c.path)
        if(plan.approval){
          const trace=read(prefix+'.frames.json')
          if(c.execution!==summary.job+'/'+index||trace.execution!==c.execution)throw Error('E_BINDING /case')
          const {trial,mode}=trials[index]
          if(c.result!==item.result||c.code!==item.errorCode||c.expectedTimeout)throw Error('E_MISMATCH /result')
          const legacy=!existsSync(resolve(approvalRoot(plan.approval.id),'workshop/tools/input-proof.ts'))
          checkObservation(trace,suite.level,mode,opts.offset,trial.steps,readFileSync(prefix+'.png'),item.result==='通过',
            {report:item,trial,viewport:mode==='touch'?'390x844':'1280x720',legacy,seen:traces})
        }
        if(c.id!==g.id||String(c.revision)!==g.rev||item.buildHash!==summary.buildHash||
           item.levelId!==g.id||item.revision!==source.revision||c.seed!==seed||
           item.actual.contentHash!==content||item.actual.kind!==c.kind||item.commit!==summary.commit||item.actual.observedSeed!==seed||
           !item.device.endsWith(' '+c.mode)||!item.evidence.includes(prefix+'.frames.json')||
           !item.evidence.includes(prefix+'.png')||
           item.caseId!==c.caseId||item.seed!==c.seed||item.result!=='通过'||c.code||
           !item.evidence.length||!item.evidence.every((p:string)=>existsSync(p)))
          errors.push('E_CASE '+c.path)
        cases.push({...c,group:g.group,device:item.device,commit:summary.commit,dirty:summary.dirty,
          build:summary.buildHash,content:item.actual.contentHash,tick:item.actual.firstSettlementTick,
          evidence:item.evidence,firstFailure:c.firstFailure??null})
      }
    }catch(e){errors.push(g.path+' '+String(e).slice(0,400))}
  }
  if(plan.scope==='approved'||plan.approval||plan.command?.includes('--approved')){
    try{
      const id=plan.approval.id,a=loadApproval(id)
      matchRun(id,a,plan,basename(dir))
      const expected=schedule(['--all','--approved',id],'').jobs
      if(digest(expected)!==digest(plan.jobs))throw Error('E_PLAN /jobs')
      const actual=cases.map(c=>{
        const job=plan.jobs.find((j:Job)=>j.id===c.id&&j.group===c.group)
        if(c.build!==a.observeHash||c.commit!==a.source.commit||c.dirty!==a.source.dirty)throw Error('E_BINDING /case')
        return digest({key:c.id+'@'+c.revision,group:c.group,caseId:c.caseId,kind:c.kind,mode:c.mode,
          viewport:c.device.split(' ').at(-2),seed:c.seed,repeat:Number(c.group.split('-')[1]??1),offset:options(job.args).offset})
      })
      checkSets(a.matrix.map(digest),actual)
    }catch(e){errors.push(String(e))}
  }
  if(builds.size>1)errors.push('E_MISMATCH /build')
  const result=errors.length||!cases.length?'失败':'通过'
  const failed=cases.find(c=>c.code)
  const text=['# 自动试玩自检 · '+plan.scope,'',result+'，执行 '+cases.length+' 局。独立复算及人工签收另记。','',
    '| 关卡 | 分组 | 输入 | 种子 | 用例 | 结果 | 记录 |','|---|---|---|---|---|---|---|',
    ...cases.map(c=>'| '+[c.id+'@'+c.revision,c.group,c.mode,c.seed,c.caseId,c.result,
      '[报告](../'+c.path.slice('evidence/'.length)+')'].join(' | ')+' |'),
    '',...errors.map(e=>'- '+e),failed?.firstFailure??'','## 原始请求参数','',JSON.stringify(plan.command)]
  // Never replace the original outcome of a failed run during a later audit.
  const out=existsSync(dir+'/report.json')?mkdtempSync(dir+'/audit-')+'/report':dir+'/report'
  if(out!==dir+'/report')for(let i=0;i<text.length;i++)text[i]=text[i].replace('[报告](../','[报告](../../')
  // Identical conclusions still require a distinct report and QA receipt.
  const reissue=plan.approval&&out!==dir+'/report'?{
    folder:basename(resolve(out,'..')),run:basename(dir),originalHash:hashFile(dir+'/report.json'),
    planHash:hashFile(dir+'/plan.json'),indexHash:hashFile(dir+'/index.json')
  }:undefined
  save(out+'.json',{scope:plan.scope,result,errors,command:plan.command,groups,cases,reissue})
  writeFileSync(out+'.md',text.join('\n')+'\n')
  console.log(result,cases.length,out+'.md',failed?.firstFailure??errors[0]??'')
  if(result!=='通过')process.exitCode=1
  return {result,cases,errors}
}

export async function checkScope(scope:string,jobs:Job[]){
  const seen=new Set<string>(),inputs=[]
  for(const job of jobs){
    const dir=resolve(options(job.args).levels,job.id,job.rev)
    if(seen.has(dir))continue
    seen.add(dir)
    if(scope==='current'||scope==='history'){
      for(const name of ['preview.webp','resources.json']){
        if(!existsSync(resolve(dir,name)))throw Error('E_MISSING '+dir+'/'+name)
      }
    }
    const input=await production('validate',['--dir',dir])
    if(!('id' in input)||input.id!==job.id||String(input.revision)!==job.rev)
      throw Error('E_REF '+dir+'/level.json /id /revision')
    const docs:Record<string,string>={}
    for(const name of ['level','solution','acceptance','art']){
      const file=resolve(dir,name+'.json')
      if(existsSync(file))docs[name]=docHash(read(file))
    }
    if(scope==='current'){
      const key=job.id+'@'+job.rev
      const cases=read(resolve(dir,'acceptance.json')).cases
      const ids=cases.map((c:any)=>c.id).sort()
      if(!Object.hasOwn(required,key)||JSON.stringify(ids)!==JSON.stringify(required[key as keyof typeof required])||
          cases.some((c:any)=>c.expected.settlements!==0))throw Error('E_INCOMPLETE '+key+'/acceptance.json/cases')
    }
    inputs.push({id:input.id,revision:input.revision,seed:input.seed,hash:input.hash,docs})
  }
  return inputs
}

export async function runTests(args:string[],root:string){
  const dir=evidenceRun()
  console.log(dir)
  const groups:Group[]=[]
  let plan:{scope:string,jobs:Job[],errors?:string[],inputs?:unknown[]}
  try{plan=schedule(args,root)}
  catch(e){plan={scope:'invalid',jobs:[],errors:[String(e)]}}
  let approval:Approval|undefined,nav:string|undefined
  if(!plan.errors){
    try{
      if(plan.scope==='approved'){
        approval=loadApproval(args[2])
        checkLive(approval)
        nav=readFileSync(resolve(approvalRoot(args[2]),'site/navigation.json'),'utf8')
        Object.assign(plan,{approval:runBinding(args[2],approval,basename(dir))})
      }
      plan.inputs=await checkScope(plan.scope,plan.jobs)
    }
    catch(e){plan.errors=[String(e)]}
  }
  save(dir+'/plan.json',{...plan,command:['test',...args]})
  save(dir+'/index.json',groups)
  for(const job of plan.errors?[]:plan.jobs){
    const row=runOne(job,dir,groups.length+1,approval,nav)
    groups.push(row)
    save(dir+'/index.json',groups)
    console.log(row.id,row.rev,row.group,row.path,row.count,row.failed,row.errors)
  }
  writeFileSync(dir+'/run.tsv',hashFile(dir+'/plan.json')+'\t'+hashFile(dir+'/index.json')+'\n',{flag:'wx'})
  return report(dir)
}
