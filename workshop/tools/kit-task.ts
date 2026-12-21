import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {handoffContent,keyParts,readActiveTask,readProposal,taskHash,verifyParent,
  type HandoffProposal,type HandoffTask} from './handoff.ts'

function read(path:string){
  return JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
}
export function assignment(kit:string){
  const meta=read(resolve(kit,'kit.json'))
  if(meta.scope==='E03'&&meta.schemaVersion===1)return null
  const task=readActiveTask(read(resolve(kit,'task.json')))
  if(meta.schemaVersion!==2||meta.role!=='author'||meta.scope!=='H10'||taskHash(task)!==meta.taskHash||
    !same(task.base.origin,meta.origin)||!same(task.base.players,meta.players)||!same(task.budget,meta.budget))
    throw Error('E_BINDING /kit.json request a matching kit and task')
  return task
}
function parentPath(kit:string,task:HandoffTask){
  if(!task.parent)return
  const {id,revision}=keyParts(task.parent.key)
  return resolve(kit,'parent/levels',id,String(revision))
}
export function draftPath(task:HandoffTask){
  return 'data/levels/'+task.key.replace('@','/')
}
export function draftStatus(task:HandoffTask,work:string){
  const dir=resolve(work,draftPath(task))
  const sources=['level.json','solution.json','acceptance.json']
  if(existsSync(resolve(dir,'level.json'))&&read(resolve(dir,'level.json')).scene?.art)
    sources.push('layout.json','art.json')
  return {draft:true,key:task.key,seed:task.seed,path:draftPath(task),expiresAt:task.expiresAt,
    missing:sources.filter(name=>!existsSync(resolve(dir,name))),
    remaining:['preview.webp','resources.json'].filter(name=>!existsSync(resolve(dir,name))),
    needsChanges:!existsSync(resolve(work,'data/changes.json'))}
}
export function initialize(kit:string,work:string,task:HandoffTask){
  const dir=resolve(work,draftPath(task))
  const parent=verifyParent(task,parentPath(kit,task),resolve(kit,'catalog'))
  const {revision}=keyParts(task.key)
  mkdirSync(resolve(dir,'..'),{recursive:true})
  mkdirSync(dir)
  // Never copy a capture, generated art, resources or previous test result.
  if(parent){
    for(const name of ['level.json','solution.json','acceptance.json','layout.json']){
      const data=parent.data.get(name)
      if(!data)continue
      if(name==='layout.json')writeFileSync(resolve(dir,name),data,{flag:'wx'})
      else{
        const value=JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''))
        value.revision=revision
        value.seed=task.seed
        writeFileSync(resolve(dir,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'})
      }
    }
  }
  return {...draftStatus(task,work),parent:task.parent?.key??null,
    instructions:'参阅 DELIVERY.md、AUTHOR.md 和 contracts。编写草稿及 data/changes.json，使用模型时重新 compose。'}
}
export function readChanges(work:string){
  const value=read(resolve(work,'data/changes.json'))
  if(!value||!same(Object.keys(value).sort(),['changes','cost'])||
    ![value.changes,value.cost].every(s=>typeof s==='string'&&s.trim()))
    throw Error('E_HANDOFF /data/changes.json expected changes and cost text')
  return {changes:value.changes as string,cost:value.cost as string}
}
export function authorContent(kit:string,work:string,task:HandoffTask){
  return handoffContent(task,resolve(work,draftPath(task)),parentPath(kit,task),resolve(kit,'catalog'))
}
export function proposal(task:HandoffTask,kitHash:string,fields:Pick<HandoffProposal,
    'attempt'|'content'|'capture'|'selfcheck'|'changes'|'cost'|'repair'>){
  readActiveTask(task)
  return readProposal({schemaVersion:2,role:'author',scope:'H10',task:task.task,version:task.version,
    taskHash:taskHash(task),kitHash,key:task.key,parent:task.parent,seed:task.seed,base:task.base,budget:task.budget,
    ...fields},task,kitHash,fields.content)
}
