// Read-only metering of an explicit, already archived approval. The policy
// comes from the integrator, never from an author's proposal or directory scan.
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual as same} from 'node:util'
import {file,json,manifest,sha,tree} from '../workbench/catalog/manifest'
import {approvalRoot,digest,loadApproval,validHash,type Approval} from './approval'
import {keyParts,readTask,taskHash} from './handoff.ts'
import {deliveryUsage,verifyDelivery,type DeliveryBudget} from './production'

type Item={key:string,kit:string,kitHash:string,budget:Omit<DeliveryBudget,'collection'>}
export type BudgetPolicy={
  source:string,approval:string,defaultKey:string,collection?:number,members:Item[]
}

function check(ok:unknown,field:string):asserts ok{
  if(!ok)throw Error('E_BUDGET /'+field)
}
const text=(v:unknown)=>typeof v==='string'&&v.trim().length>0
const known=(v:unknown,fields:string[])=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).every(k=>fields.includes(k))

export function measureInstallation(dir:string,expected:string){
  check(text(dir)&&validHash(expected),'installation/input')
  const files=tree(dir),list=files.get('public.tsv')
  files.delete('public.tsv')
  check(list&&sha(list)===expected&&manifest(files).hash===expected,'installation/public.tsv')
  const bytes=[...files.values()].reduce((sum,b)=>sum+b.length,list.length)
  const meta=json(files.get('kit.json')!)
  check(meta?.budget!==undefined,'installation/budget')
  deliveryUsage([],bytes,meta.budget)
  let task
  if(meta.scope==='H10'){
    task=readTask(json(files.get('task.json')!))
    check(meta.schemaVersion===2&&meta.role==='author'&&taskHash(task)===meta.taskHash&&
      same(task.budget,meta.budget)&&same(task.base.players,meta.players)&&same(task.base.origin,meta.origin),'installation/task')
  }else check(meta.schemaVersion===1&&meta.scope==='E03'&&!files.has('task.json'),'installation/scope')
  return {bytes,files:files.size+1,kitHash:expected,scope:meta.scope,players:meta.players,
    origin:meta.origin,budget:meta.budget as DeliveryBudget,task}
}

export function checkScope(id:string,approved:Approval,policy:BudgetPolicy,prior?:Approval){
  check(known(policy,['source','approval','defaultKey','collection','members'])&&text(policy.source)&&
    validHash(id)&&policy.approval===id&&policy.defaultKey===approved.defaultKey&&
    Array.isArray(policy.members)&&policy.members.length>0&&policy.members.length===approved.members.length&&
    approved.members.some(m=>m.key===policy.defaultKey),'scope')
  deliveryUsage([],0,{collection:policy.collection})
  const ids=new Set<string>()
  for(const [index,m] of approved.members.entries()){
    const item=policy.members[index]
    const parsed=keyParts(m.key)
    check(known(item,['key','kit','kitHash','budget'])&&item.key===m.key&&text(item.kit)&&validHash(item.kitHash)&&
      known(item.budget,['installation','level']),'members/'+index)
    deliveryUsage([],0,item.budget)
    check(parsed.id===m.id&&parsed.revision===m.revision&&!ids.has(m.id.toLowerCase()),'duplicate or wrong key '+m.key)
    ids.add(m.id.toLowerCase())
    const prev=prior?.members.find(p=>p.id===m.id)
    if(m.parent!==null){
      const parent=keyParts(m.parent)
      check(parent.id===m.id&&parent.revision<m.revision,'parent/'+m.key)
    }
    if(prev)check(prev.key===m.key?same(prev,m):m.parent===prev.key,'previous/'+m.key)
  }
  if(prior)for(const prev of prior.members)check(approved.members.some(m=>m.id===prev.id),'removed/'+prev.key)
}

function reconcile(original:DeliveryBudget,requested:DeliveryBudget,prefix:string){
  for(const k of ['level','installation','collection'] as const){
    if(original[k]!==undefined)check(requested[k]===original[k],prefix+'/limits/'+k+' 先核定已发包的授权上限')
  }
}

export function measureApproved(id:string,policy:BudgetPolicy){
  const root=approvalRoot(id)
  const a=loadApproval(id)
  const prior=a.previous?loadApproval(a.previous):undefined
  checkScope(id,a,policy,prior)
  const kits=new Map<string,ReturnType<typeof measureInstallation>>()
  const docs:ReturnType<typeof verifyDelivery>[]=[]
  const models=new Map<string,number>()
  const levels=policy.members.map((item,index)=>{
    const member=a.members[index],key=member.key
    const path=resolve(item.kit)
    if(!kits.has(path))kits.set(path,measureInstallation(path,item.kitHash))
    const kit=kits.get(path)!
    check(kit.kitHash===item.kitHash&&kit.players.release===a.playerHash&&kit.players.observe===a.observeHash&&
      kit.origin.commit===a.source.commit&&kit.origin.dirty===a.source.dirty,key+'/kit')
    if(kit.task)check(kit.task.key===key&&kit.task.seed===member.seed&&
      (kit.task.parent?.key??null)===member.parent,key+'/task')
    reconcile(kit.budget,{...item.budget,collection:policy.collection},key)
    const doc=verifyDelivery(resolve(root,'production/levels',member.id,String(member.revision)),{
      catalog:resolve(root,'art-review/catalog'),installationBytes:kit.bytes,budget:item.budget
    })
    check(doc.info.hash===member.delivery&&doc.info.seed===member.seed,key+'/delivery')
    for(const [name,b] of doc.models)models.set(name,b.length)
    docs.push(doc)
    const previous=prior?.members.find(p=>p.id===member.id)
    return {key,previous:previous?.key??null,delivery:doc.info.hash,
      runtimeFiles:doc.resources.files.filter(f=>f.runtime),models:doc.info.models,
      installation:{kitHash:kit.kitHash,bytes:kit.bytes,files:kit.files,scope:kit.scope},
      task:kit.task?taskHash(kit.task):null,limits:item.budget}
  })
  const usage=deliveryUsage(docs,undefined,{collection:policy.collection})
  return {source:policy.source,policyHash:digest(policy),approval:id,previous:a.previous,defaultKey:a.defaultKey,
    levels,models:[...models].map(([name,bytes])=>({name,bytes})),usage,unit:'bytes',
    status:policy.collection===undefined&&policy.members.every(m=>!Object.keys(m.budget).length)?
      '已计量，未设上限':'已声明的上限均满足'}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    const [id,path,...extra]=process.argv.slice(2)
    if(!id||!path||extra.length)throw Error('batch-budget.ts <approvalId> <policy.json>')
    console.log(JSON.stringify(measureApproved(id,json(file(path))),null,2))
  }catch(e){
    console.error(e instanceof Error?e.message:e)
    process.exitCode=1
  }
}
