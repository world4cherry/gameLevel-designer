// Batch inputs are data. The operator supplies the trusted kit and expected plan digest.
import {createHash} from 'node:crypto'
import {existsSync,lstatSync,readFileSync,writeFileSync,readdirSync,realpathSync,
  mkdirSync,statfsSync,renameSync} from 'node:fs'
import {resolve,join,dirname,relative,sep} from 'node:path'
import {spawnSync} from 'node:child_process'
import {verifyTransfer,receiveTransfer} from './transfer.mjs'

const digest=data=>createHash('sha256').update(data).digest('hex')
const MiB=1024**2
const sha=/^[0-9a-f]{64}$/
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
function requireOk(value,code){
  if(!value)throw Object.assign(Error(code),{code})
}
function normal(file,dir=false){
  const info=lstatSync(file)
  requireOk((dir?info.isDirectory():info.isFile()&&info.nlink===1)&&realpathSync.native(file)===resolve(file),'E_PATH')
  return info
}
function read(file,max=64*MiB){
  requireOk(normal(file).size<=max,'E_SIZE')
  return readFileSync(file)
}
const json=file=>JSON.parse(read(file))
function put(path,value){
  writeFileSync(path,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
}
function folder(dir){
  if(!existsSync(dir))mkdirSync(dir)
  normal(dir,true)
  return dir
}
function fields(obj,keys){
  return obj&&typeof obj==='object'&&same(Object.keys(obj).sort(),keys.sort())
}
export function parsePlan(bytes){
  const text=bytes.toString('utf8').replace(/^\uFEFF/,'')
  const p=JSON.parse(text)
  // No escaped or repeated property names. Member names and values are ASCII.
  const tokens=text.match(/"(?:[^"\\]|\\.)*"\s*:/g)??[]
  requireOk(fields(p,['schemaVersion','items','volumeBytes','reserveBytes'])&&p.schemaVersion===1&&
    Number.isSafeInteger(p.volumeBytes)&&p.volumeBytes>0&&Number.isSafeInteger(p.reserveBytes)&&p.reserveBytes>=0&&
    Array.isArray(p.items)&&p.items.length>0&&p.items.length<=256&&tokens.length===4+2*p.items.length&&
    !text.includes('\\'),'E_PLAN')
  for(const item of p.items){
    requireOk(fields(item,['file','sha256'])&&typeof item.file==='string'&&typeof item.sha256==='string'&&
      /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,118}\.json$/.test(item.file)&&sha.test(item.sha256),'E_PLAN_ITEM')
  }
  return p
}
export function allocate(items,volumeBytes){
  let size=0,total=0,volume=1
  const rows=items.map((item,i)=>{
    const {bytes,key,sha256}=item
    requireOk(Number.isSafeInteger(bytes)&&bytes>0&&bytes<=volumeBytes,'E_VOLUME item-'+(i+1))
    if(size+bytes>volumeBytes){volume++;size=0}
    size+=bytes
    total+=bytes
    return {index:i+1,key,sha256,bytes,volume}
  })
  return {totalBytes:total,volumes:volume,rows}
}
function inventory(root){
  const bytes=read(join(root,'CONTENTS.sha256'))
  const files=bytes.toString().trimEnd().split('\n').map(line=>{
    const m=/^([a-f0-9]{64})  ([^\\:\r\n]+)$/.exec(line)
    requireOk(m&&!m[2].split('/').some(s=>!s||s==='.'||s==='..'),'E_INVENTORY')
    return {name:m[2],hash:m[1]}
  })
  files.push({name:'CONTENTS.sha256',hash:digest(bytes)})
  const size=files.reduce((n,f)=>n+normal(join(root,f.name)).size,0)
  return {files,size,contents:digest(bytes)}
}
function install(root,inv,kit){
  mkdirSync(kit)
  for(const {name,hash} of inv.files){
    const data=read(join(root,name))
    requireOk(digest(data)===hash,'E_INTEGRITY')
    const to=join(kit,name)
    mkdirSync(dirname(to),{recursive:true})
    writeFileSync(to,data,{flag:'wx'})
  }
}
function prepare(root,filePath,pin){
  const bytes=read(filePath,MiB)
  const sha256=digest(bytes)
  requireOk(pin===undefined||pin===sha256,'E_PLAN_HASH')
  const {items,reserveBytes,volumeBytes}=parsePlan(bytes)
  const inv=inventory(root),seen=new Set()
  const jobs=items.map((item,i)=>{
    const file=resolve(dirname(filePath),item.file)
    let data
    try{data=verifyTransfer({root,file,sha256:item.sha256})}
    catch(e){throw Error((e.code??'E_PACKET')+' item-'+(i+1))}
    requireOk(data.kit.contents===inv.contents,'E_CHANGED')
    const key=data.key.toLowerCase()
    requireOk(!seen.has(key),'E_DUPLICATE '+data.key)
    seen.add(key)
    // Per-attempt estimate includes a private installation, images and replay traces.
    const seconds=data.tasks.reduce((n,t)=>n+Math.ceil((t.durationMs+t.observeMs)/1000),0)
    const bytes=inv.size+normal(file).size*3+(128+16*data.tasks.length+seconds)*MiB
    return {file,data,key:data.key,sha256:item.sha256,bytes}
  })
  const plan={schemaVersion:1,sha256,kit:jobs[0].data.kit,reserveBytes,volumeBytes,...allocate(jobs,volumeBytes)}
  return {plan,jobs,inv}
}

export function evidenceHash(base){
  const h=createHash('sha256')
  function scan(dir){
    normal(dir,true)
    for(const name of readdirSync(dir).sort()){
      if(dir===base&&name==='result.json')continue
      const path=join(dir,name)
      if(lstatSync(path).isDirectory())scan(path)
      else h.update(JSON.stringify([relative(base,path).split(sep).join('/'),digest(read(path,512*MiB))]))
    }
  }
  scan(base)
  return h.digest('hex')
}
function call(kit,path,op,key){
  const r=spawnSync(process.execPath,['tools/level.mjs',op,...key?[key]:[]],{
    cwd:kit,windowsHide:true,encoding:'utf8',maxBuffer:32*MiB,
    env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''}})
  const {stdout,stderr,status}=r
  put(join(path,op+'.json'),{stdout,stderr,status,error:r.error?.message})
  if(r.error)throw r.error
  if(op==='environment'&&status!==0&&stdout){
    const code=JSON.parse(stdout).firstFailure?.code
    if(environmentCodes.has(code))requireOk(false,code)
  }
  requireOk(status===0,/\bENOSPC\b/.test(stderr)?'E_DISK':'E_'+op.toUpperCase())
  return JSON.parse(stdout)
}
function checkResult(path,data){
  const work=join(path,'kit','projects',data.id)
  for(const file of data.files){
    requireOk(digest(read(join(work,file.name)))===file.sha256,'E_SOURCE')
  }
  const budget=join(work,'budget.json')
  const kitHash=existsSync(budget)?digest(data.kit.digest+JSON.stringify(JSON.parse(read(budget).toString().replace(/^\uFEFF/,'')))):data.kit.digest
  function output(op){
    const r=json(join(path,op+'.json'))
    requireOk(r.status===0,'E_INCOMPLETE')
    return JSON.parse(r.stdout)
  }
  const result=output('verified'),env=output('environment')
  const cases=data.tasks.map(t=>[t.mode,t.kind,t.caseId].join('/'))
  requireOk(env.graphicsReady===true&&env.kitHash===data.kit.digest&&
    result.key===data.key&&result.seed===data.seed&&same(result.players,data.kit.players)&&
    same(result.selfcheck?.cases,cases)&&result.kitHash===kitHash&&same(result,output('check'))&&
    same(json(join(work,'selfcheck','transfer.json')),data),'E_COVERAGE')
}
const environmentCodes=new Set(['E_DEPENDENCY','E_NODE','E_INTEGRITY','E_PERMISSION','E_BROWSER','E_BROWSER_MISSING',
  'E_FONT','E_WEBGL2','E_READBACK','E_SCENE','E_SCREENSHOT','E_DISK','E_VERSION'])
function reason(phase,code){
  if(['ENOSPC','E_DISK','EDQUOT'].includes(code))return 'E_DISK'
  if(phase==='environment'&&environmentCodes.has(code))return code
  return 'E_'+phase.toUpperCase()
}
const phases=['install','environment','receive','cover','check','verified','evidence']
function execute(root,inv,path,job,planHash){
  const kit=join(path,'kit'),{data}=job
  const result={sha256:data.sha256,planHash,phase:'install',status:'failed'}
  try{
    install(root,inv,kit)
    result.phase='environment'
    requireOk(call(kit,path,'environment').graphicsReady,'E_ENVIRONMENT')
    result.phase='receive'
    receiveTransfer({root:kit,file:job.file,sha256:job.sha256})
    for(const op of ['cover','check','verified']){
      result.phase=op
      call(kit,path,op,data.key)
    }
    result.phase='evidence'
    checkResult(path,data)
    result.evidence=evidenceHash(path)
    result.status='passed'
  }catch(error){
    result.code=reason(result.phase,error.code)
    put(join(path,'failure.json'),{message:error.message,code:error.code})
    if(result.phase==='check'&&result.code!=='E_DISK'){
      try{call(kit,path,'diagnose',data.key)}catch{/* The first failure stays authoritative. */}
    }
    result.evidence=evidenceHash(path)
  }
  put(join(path,'result.tmp'),result)
  renameSync(join(path,'result.tmp'),join(path,'result.json'))
  return result
}
function itemDir(out,row){
  return join(out,'volume-'+row.volume,'item-'+row.index)
}
export function inspect(out,row,data,planHash,prior){
  // A stopped process may never have produced a receipt. An attempt that
  // previously had one must keep that exact result, including failed attempts.
  function lost(i,status){
    const old=prior?.history[i-1]
    const record={status}
    if(old?.receipt)record.receipt=old.receipt
    if(phases.includes(old?.phase)){
      record.phase=old.phase
      record.code=reason(old.phase,old.code)
    }
    return record
  }
  const dir=itemDir(out,row)
  const history=[]
  if(existsSync(dir)){
    normal(dir,true)
    const names=readdirSync(dir).sort()
    requireOk(names.every(n=>/^attempt-\d{6}$/.test(n)&&+n.slice(8)>0),'E_ATTEMPTS item-'+row.index)
    const highest=Math.max(Number(names.at(-1)?.slice(8)??0),prior?.attempts??0)
    for(let i=1;i<=highest;i++){
      const name=attemptName(i)
      if(!existsSync(join(dir,name))){history.push(lost(i,'missing'));continue}
      const path=join(dir,name)
      normal(path,true)
      const file=join(path,'result.json')
      const old=prior?.history[i-1]
      if(!existsSync(file)){
        history.push(lost(i,old&&old.status!=='interrupted'?'missing':'interrupted'))
        continue
      }
      try{
        const bytes=read(file),receipt=digest(bytes)
        if(old)requireOk(old.receipt===receipt,'E_STALE')
        const result=JSON.parse(bytes)
        requireOk(result.planHash===planHash&&result.sha256===row.sha256&&phases.includes(result.phase),'E_STALE')
        requireOk(result.evidence===evidenceHash(path),'E_STALE')
        if(result.status==='passed'){
          requireOk(result.phase==='evidence','E_STALE')
          checkResult(path,data)
          history.push({status:'passed',receipt})
        }else{
          requireOk(result.status==='failed','E_STALE')
          history.push({status:'failed',receipt,phase:result.phase,code:reason(result.phase,result.code)})
        }
      }catch{history.push(lost(i,'invalid'))}
    }
  }
  while(history.length<(prior?.attempts??0))history.push(lost(history.length+1,'missing'))
  const loss=history.some(h=>['missing','invalid'].includes(h.status))
  return {...row,attempts:history.length,history,loss,status:history.at(-1)?.status??'pending'}
}
const attemptName=n=>'attempt-'+String(n).padStart(6,'0')
export function summarize(rows,pause){
  const passed=rows.filter(r=>r.status==='passed').length
  const failed=rows.filter(r=>['failed','invalid','interrupted','missing'].includes(r.status)).length
  const losses=rows.filter(r=>r.loss).length
  return {losses,status:passed===rows.length?(losses?'review':'complete'):pause?'paused':failed?'failed':'pending',
    pause,passed,failed,remaining:rows.length-passed,rows}
}
export function feedback(summary){
  const brief=h=>h&&({status:h.status,phase:h.phase,code:h.code})
  return {schemaVersion:1,status:summary.status,losses:summary.losses,pause:summary.pause,passed:summary.passed,
    failed:summary.failed,remaining:summary.remaining,items:summary.rows.map(r=>({
      index:r.index,status:r.status,loss:r.loss,attempts:r.attempts,
      firstFailure:brief(r.history.find(h=>h.status!=='passed')),latest:brief(r.history.at(-1))
    }))}
}

export function enough(free,bytes,reserve){
  return BigInt(free)>=BigInt(bytes)+BigInt(reserve)
}
// Each invocation claims the next unique session before reading attempt state.
// A crash leaves the PID in the journal. Only a dead process can be superseded.
function claim(out){
  const sessions=folder(join(out,'sessions'))
  const names=readdirSync(sessions).sort(),last=names.at(-1)
  if(last){
    const dir=join(sessions,last)
    normal(dir,true)
    if(!existsSync(join(dir,'finished'))){
      const owner=join(dir,'owner.json')
      if(existsSync(owner)){
        const {pid}=json(owner)
        requireOk(Number.isSafeInteger(pid)&&pid>0,'E_OWNER')
        try{process.kill(pid,0);throw Error('E_BUSY')}
        catch(e){if(e.code!=='ESRCH')throw Error('E_BUSY')}
      }
    }
  }
  const dir=join(sessions,String(names.length+1).padStart(8,'0'))
  mkdirSync(dir)
  put(join(dir,'owner.tmp'),{pid:process.pid})
  renameSync(join(dir,'owner.tmp'),join(dir,'owner.json'))
  requireOk(readdirSync(sessions).length===names.length+1,'E_BUSY')
  return dir
}
function inside(base,target){
  const r=relative(base,target)
  return r===''||(!r.startsWith('..'+sep)&&r!=='..'&&resolve(base,r)===target&&!/^(?:[A-Za-z]:|[\\/])/.test(r))
}
export function changed(old,next){
  const previous=new Map(old.rows.map(r=>[r.key,r]))
  const keys=new Set([...previous.keys(),...next.rows.map(r=>r.key)])
  return [...keys].filter(k=>!same(old.kit,next.kit)||!same(previous.get(k),next.rows.find(r=>r.key===k)))
}
function previousRun(out){
  const sessions=join(out,'sessions')
  if(!existsSync(sessions))return
  normal(sessions,true)
  for(const name of readdirSync(sessions).sort().reverse()){
    const path=join(sessions,name,'summary.json')
    if(existsSync(path))return json(path)
  }
}
// Local reviewers may hold returned revisions. Never rewrite their status,
// exclude them from the summary, or let a held row exhaust the next limit.
export function schedule(rows,held=[]){
  const frozen=new Set(held)
  return rows.map((row,i)=>[i,row])
    .filter(([,r])=>r.status!=='passed'&&!frozen.has(r.key))
    .sort((a,b)=>a[1].attempts-b[1].attempts)
}
export function batchCLI(args,root,held=[]){
  const [op,file,pin,dest,limit]=args
  const writing=['run','resume'].includes(op)
  requireOk(op==='plan'?args.length===2:
    (writing||['status','feedback'].includes(op))&&
    (args.length===4||writing&&args.length===5&&/^[1-9]\d{0,2}$/.test(limit))&&sha.test(pin),'E_BATCH_ARGS')
  const {plan,jobs,inv}=prepare(root,resolve(file),pin)
  if(op==='plan')return plan
  const out=resolve(dest)
  requireOk(!inside(root,out)&&!inside(out,root),'E_OUTPUT')
  const manifest=join(out,'plan.json')
  if(op==='run'){
    normal(dirname(out),true)
    mkdirSync(out)
    normal(out,true)
    put(manifest,plan)
  }else{
    normal(out,true)
    const old=json(manifest)
    if(!same(old,plan))throw Error('E_PLAN_CHANGED '+JSON.stringify(changed(old,plan)))
  }
  const session=writing?claim(out):null
  try{
    const last=previousRun(out)
    const rows=plan.rows.map((r,i)=>inspect(out,r,jobs[i].data,pin,last?.rows?.[i]))
    let count=0,pause
    if(!writing&&['space','limit'].includes(last?.pause)&&same(last.rows,rows))pause=last.pause
    if(writing)for(const [i,row] of schedule(rows,held)){
      if(count>=Number(limit??jobs.length)){pause='limit';break}
      const {bavail,bsize}=statfsSync(out,{bigint:true})
      if(!enough(bavail*bsize,row.bytes,plan.reserveBytes)){pause='space';break}
      try{
        const volume=folder(join(out,'volume-'+row.volume))
        const dir=folder(join(volume,'item-'+row.index))
        const path=join(dir,attemptName(row.attempts+1))
        mkdirSync(path)
        const result=execute(root,inv,path,jobs[i],pin)
        count++
        rows[i]=inspect(out,plan.rows[i],jobs[i].data,pin,row)
        if(result.code==='E_DISK'){pause='space';break}
      }catch(e){
        if(!['ENOSPC','EDQUOT'].includes(e.code))throw e
        pause='space'
        rows[i]=inspect(out,plan.rows[i],jobs[i].data,pin,row)
        break
      }
    }
    const summary=summarize(rows,pause)
    if(session){
      put(join(session,'summary.tmp'),summary)
      renameSync(join(session,'summary.tmp'),join(session,'summary.json'))
    }
    return op==='feedback'?feedback(summary):{...summary,planHash:pin}
  }finally{
    if(session)writeFileSync(join(session,'finished'),'',{flag:'wx'})
  }
}
