import {createHash} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,renameSync,writeFileSync} from 'node:fs'
import {basename,resolve} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import type {HandoffTask} from './handoff.ts'

function requireDraft(ok:unknown,field:string):asserts ok{
  if(!ok)throw Error('E_COMPOSE /'+field+' requires this task’s uncaptured draft. See DELIVERY.md')
}
function bytes(path:string){
  const stat=lstatSync(path)
  requireDraft(stat.isFile()&&stat.nlink===1&&realpathSync(path)===path,basename(path))
  return readFileSync(path)
}
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex')
const read=(path:string)=>JSON.parse(bytes(path).toString('utf8'))
const attemptName=(id:string)=>/^\d{13}-[\w-]{6}$/.test(id)

// The launcher has checked the signed-off kit inventory and all work paths.
// Only H10's direct compose enters here. The post-capture refresh transaction
// still owns all subsequent rebuilds, including capture and rollback.
export function composeDraft(work:string,dir:string,level:{id:string,revision:number,seed:number},
    task:HandoffTask,attempt:string,kitHash:string,art:Buffer,files:Map<string,Buffer>){
  const {key,seed,session}=task
  const checks=resolve(work,'selfcheck'),current=basename(attempt)
  const draft=resolve(work,dir),models=resolve(work,'data/models'),output=resolve(draft,'art.json')
  requireDraft(task.scope==='H10'&&task.purpose==='rehearsal'&&task.schemaVersion===2&&
    level.id+'@'+level.revision===key&&level.seed===seed&&/^[a-f0-9]{64}$/.test(kitHash)&&
    draft===resolve(work,'data/levels',level.id,String(level.revision))&&realpathSync(draft)===draft,'identity')
  requireDraft(work===realpathSync(work)&&attemptName(current)&&attempt===resolve(checks,current)&&
    realpathSync(attempt)===attempt,'attempt')
  const sources=['level.json','solution.json','acceptance.json','layout.json']
  const previous:{id:string,index:number,artHash:string,models:string[]}[]=[]
  requireDraft(!existsSync(resolve(checks,key+'.capture.json')),'captured')
  for(const entry of readdirSync(checks,{withFileTypes:true})){
    if(!entry.isDirectory())continue
    const id=entry.name,path=resolve(checks,id)
    const cmd=read(resolve(path,'command.json'))
    requireDraft(attemptName(id)&&cmd.issued===kitHash,'command')
    requireDraft(!existsSync(resolve(path,'proposal.json')),'submitted')
    if(id!==current){
      if(!['cover','refresh','check','recheck','compose'].includes(cmd.op))continue
      const result=read(resolve(path,'result.json'))
      if(result.exitCode!==0)continue
      requireDraft(cmd.op==='compose','captured')
      if(cmd.args[1]==='--check')continue
      requireDraft(result.kitHash===kitHash,'previous')
    }else requireDraft(cmd.op==='compose'&&same(cmd.args,[dir])&&!existsSync(resolve(path,'result.json')),'command')
    const boundary=read(resolve(path,'boundary.json'))
    requireDraft(cmd.args.length===1&&resolve(work,cmd.args[0])===draft&&boundary.session===session&&boundary.key===key&&
      boundary.scope==='H10'&&boundary.role==='author','boundary')
    if(id===current)continue
    const prior=read(resolve(path,'composition.json'))
    requireDraft(prior.kitHash===kitHash&&
      prior.id===id&&prior.key===key&&prior.seed===seed&&prior.session===session,'previous')
    previous.push(prior)
  }
  previous.sort((a,b)=>a.index-b.index)
  requireDraft(previous.every((p,i)=>p.index===i),'history')
  const old=previous.at(-1)
  requireDraft(same(readdirSync(draft).sort(),[...sources,...(old?['art.json']:[])].sort()),'draft/files')
  requireDraft(existsSync(models)===!!old,'models')
  if(old){
    requireDraft(hash(bytes(output))===old.artHash,'art.json')
    requireDraft(realpathSync(models)===models&&same(readdirSync(models).sort(),old.models),'models/files')
    for(const name of old.models)requireDraft(/^[0-9a-f]{64}\.glb$/.test(name)&&
      hash(bytes(resolve(models,name)))===name.slice(0,64),'models/hash')
  }

  const receipt={id:current,index:previous.length,kitHash,key,seed,session,artHash:hash(art),
    models:[...files.keys()].map(h=>h+'.glb').sort(),
    sources:Object.fromEntries(sources.map(name=>[name,hash(bytes(resolve(draft,name)))]))}
  const targets=[output,models],moved:string[]=[],created:string[]=[]
  const archive=resolve(attempt,'archived')
  try{
    if(old){
      mkdirSync(archive)
      for(const target of targets){
        renameSync(target,resolve(archive,basename(target)))
        moved.push(target)
      }
    }
    mkdirSync(models)
    created.push(models)
    for(const [digest,b] of files)writeFileSync(resolve(models,digest+'.glb'),b,{flag:'wx'})
    // A disk write can fail after exclusive creation but before all bytes land.
    created.push(output)
    writeFileSync(output,art,{flag:'wx'})
    writeFileSync(resolve(attempt,'composition.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'})
  }catch(error){
    if(created.length){
      const failed=resolve(attempt,'failed')
      mkdirSync(failed)
      for(const target of created)if(existsSync(target))renameSync(target,resolve(failed,basename(target)))
    }
    for(const target of moved)renameSync(resolve(archive,basename(target)),target)
    throw error
  }
}
