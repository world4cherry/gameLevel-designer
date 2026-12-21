// Integration side only. Never bundled with the offline author entry.
import {resolve} from 'node:path'
import {authorizeReturn} from '../workbench/authorize'
import {repairOrder} from './kit-repair'
import {isDeepStrictEqual} from 'node:util'
import {pathToFileURL} from 'node:url'
import {file,json,sha} from '../workbench/catalog/manifest'
import {checkLive,loadApproval} from './approval'
import {guardOutput} from './production'
import {readTask,taskHash,type HandoffTask} from './handoff.ts'
import {issueTask,authorizeTask,revokeTask,rejectTask} from './handoff-register'

export function baseFor(approval:string){
  const a=loadApproval(approval)
  checkLive(a)
  const {commit,dirty}=a.source
  return {approval,origin:{commit,dirty},players:{release:a.playerHash,observe:a.observeHash}}
}

export function requireLive(task:HandoffTask){
  if(!isDeepStrictEqual(task.base,baseFor(task.base.approval)))
    throw Error('E_HANDOFF /base 请重新核对批准号、源和双包')
  if(task.parent){
    const parent=task.parent
    const prior=loadApproval(parent.approval)
    if(!prior.members.some(m=>m.key===parent.key&&m.delivery===parent.hash))
      throw Error('E_HANDOFF /parent 父交付与原批准快照不符')
  }
}

function run(args:string[]){
  const [op,root,taskFile,document,...extra]=args
  if(op==='base'&&root&&!taskFile)return baseFor(root)
  if(!root||!taskFile||extra.length&&!(op==='issue'&&extra.length===2&&extra[0]==='--return-home'))throw Error('E_ARGS 见 H10.md')
  guardOutput(resolve(root))
  const task=readTask(json(file(taskFile)))
  const identity={task:task.task,key:task.key,taskHash:taskHash(task)}
  if(op==='issue'){
    requireLive(task)
    // History and decisions are supplied by the integration operator, separately
    // from the task. A proposal itself cannot be used as a decision.
    const record=document?json(file(document)):undefined
    if(!record||!Array.isArray(record.history)||!Object.hasOwn(record,'parent')||
      Object.keys(record).length!==2||new Set(record.history).size!==record.history.length)
      throw Error('E_HANDOFF /issuer 需要受控历史键和独立的父版记录')
    if(task.parent){
      const order=repairOrder(task),p=task.parent
      if(!extra[1]||!order||!isDeepStrictEqual(p,authorizeReturn(extra[1],p.approval,p.key,p.batch,p.event,order,task)))
        throw Error('E_HANDOFF /parent 返修签发须提供 --return-home 与授权的结构化退回意见')
    }else if(extra.length)throw Error('E_HANDOFF /parent 初版无退回事件')
    const approved=loadApproval(task.base.approval).members.map(m=>m.key)
    issueTask(root,task,record.parent??undefined,[...new Set<string>([...approved,...record.history])])
    return {...identity,status:'issued'}
  }
  if(op==='check'){
    requireLive(task)
    authorizeTask(root,task,document)
    return {...identity,status:'authorized',bound:document!==undefined}
  }
  if(op==='revoke'&&!document){
    revokeTask(root,task)
    return {...identity,status:'revoked'}
  }
  if(op==='reject'&&document){
    const refusal=sha(file(document))
    rejectTask(root,task,refusal)
    return {...identity,status:'rejected',refusal}
  }
  throw Error('E_ARGS 见 H10.md')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(run(process.argv.slice(2)),null,2))}
  catch(e){console.error(String(e));process.exitCode=1}
}
