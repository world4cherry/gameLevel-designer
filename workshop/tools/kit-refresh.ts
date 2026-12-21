import {createHash} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,renameSync} from 'node:fs'
import {basename,resolve} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {validate} from '../contracts/validate'
import {readActiveTask,type HandoffTask} from './handoff.ts'
import {draftPath,readChanges} from './kit-task'

function requireDraft(ok:unknown,field:string):asserts ok{
  if(!ok)throw Error('E_REFRESH /'+field+' expected a modified, unsubmitted draft with a complete previous capture')
}
function bytes(path:string){
  const file=lstatSync(path)
  requireDraft(file.isFile()&&file.nlink===1&&realpathSync(path)===path,basename(path))
  return readFileSync(path)
}
const sha=(path:string)=>createHash('sha256').update(bytes(path)).digest('hex')
const read=(dir:string,file:string)=>JSON.parse(bytes(resolve(dir,file)).toString().replace(/^\uFEFF/,''))

// Offline preparation only. The receiver independently rejects changed content
// at a previously received key. A successful local check is not a submission.
export async function refreshDraft<T>(work:string,attempt:string,task:HandoffTask,kitHash:string,
    rebuild:(compose:boolean)=>Promise<T>){
  readActiveTask(task)
  const dir=resolve(work,draftPath(task)),checks=resolve(work,'selfcheck')
  requireDraft(attempt===resolve(checks,basename(attempt))&&realpathSync(attempt)===attempt,'attempt')
  const marker=task.key+'.capture.json',prior=read(checks,marker)
  requireDraft(prior.kitHash===kitHash&&/^\d{13}-[a-zA-Z0-9]+$/.test(prior.attempt),'capture')
  const previous=resolve(checks,prior.attempt)
  const cmd=read(previous,'command.json'),result=read(previous,'result.json')
  requireDraft(['cover','refresh'].includes(cmd.op)&&same(cmd.args,[task.key])&&cmd.issued===kitHash&&
    result.exitCode===0&&result.kitHash===kitHash,'capture/command')
  const old=JSON.parse(result.stdout)
  requireDraft(old.hash===prior.hash&&old.id+'@'+old.revision===task.key&&old.seed===task.seed,'identity')
  const checked=readdirSync(checks,{withFileTypes:true}).some(entry=>{
    if(!entry.isDirectory()||entry.name===basename(attempt))return false
    const root=resolve(checks,entry.name),step=read(root,'command.json')
    if(!['check','recheck'].includes(step.op)||step.issued!==kitHash||!same(step.args,[task.key,task.task])||
      !(Date.parse(step.started)>=Date.parse(result.finished)))return false
    return existsSync(resolve(root,'result.json'))&&read(root,'result.json').kitHash===kitHash
  })
  requireDraft(checked,'check')
  const files=new Map<string,string>(old.files.map((r:{name:string,sha256:string})=>[r.name,r.sha256]))
  const names=['preview.webp','resources.json']
  if(files.has('art.json'))names.push('art.json')
  requireDraft(files.has('art.json')===existsSync(resolve(dir,'art.json')),'art.json')
  for(const name of names)requireDraft(files.get(name)===sha(resolve(dir,name)),name)
  requireDraft(sha(resolve(previous,'release.webp'))===files.get('preview.webp'),'release.webp')
  const items=names.map(name=>resolve(dir,name))
  const models=resolve(work,'data/models')
  if(existsSync(models)){
    requireDraft(files.has('art.json')&&realpathSync(models)===models&&
      same(readdirSync(models).sort(),[...old.models].sort()),'models')
    for(const name of old.models)
      requireDraft(/^[0-9a-f]{64}\.glb$/.test(name)&&sha(resolve(models,name))===name.slice(0,64),'models/hash')
    items.push(models)
  }else requireDraft(old.models.length===0,'models/missing')
  items.push(resolve(checks,marker))
  const level=read(dir,'level.json')
  validate('Level',level)
  requireDraft(level.id+'@'+level.revision===task.key&&level.seed===task.seed,'source/identity')
  validate('Solution',read(dir,'solution.json'),level)
  validate('Acceptance',read(dir,'acceptance.json'),level)
  readChanges(work)
  const source=['level.json','solution.json','acceptance.json']
  if(level.scene.art)source.push('layout.json')
  requireDraft(same(readdirSync(dir).sort(),[...source,...names].sort()),'source/files')
  requireDraft(source.some(name=>files.get(name)!==sha(resolve(dir,name)))||
    files.has('layout.json')!==!!level.scene.art,'source/unchanged')

  const archive=resolve(attempt,'archived'),moved:string[]=[]
  mkdirSync(archive)
  try{
    for(const item of items){
      renameSync(item,resolve(archive,basename(item)))
      moved.push(item)
    }
    return await rebuild(!!level.scene.art)
  }catch(error){
    // Keep failed derivatives away from both the active draft and its history.
    const failed=resolve(attempt,'failed')
    mkdirSync(failed)
    const generated=[...moved]
    if(moved.length===items.length&&level.scene.art){
      for(const path of [resolve(dir,'art.json'),models])if(!items.includes(path))generated.push(path)
    }
    for(const item of generated)if(existsSync(item))renameSync(item,resolve(failed,basename(item)))
    for(const item of moved)renameSync(resolve(archive,basename(item)),item)
    throw error
  }
}
