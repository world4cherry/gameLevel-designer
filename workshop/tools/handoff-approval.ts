// H10 integrates a named selection of receipts. No scan of the author tree,
// latest-version fallback, live-site replacement or human decision writes.
import {existsSync,mkdirSync,mkdtempSync,realpathSync,renameSync,rmdirSync,rmSync,writeFileSync} from 'node:fs'
import {basename,dirname,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual as same} from 'node:util'
import {file,json,manifest,tree} from '../workbench/catalog/manifest'
import {approvalRoot,checkLive,digest,loadApproval,validHash,validKey,type Approval} from './approval'
import {readIntake} from './approval-intake'
import {taskHash} from './handoff.ts'
import {deliveryUsage,guardOutput,verifyDelivery,type DeliveryBudget} from './production'
import {approve,restore} from './release'

type Selection={
  key:string,proof:string,classification:'A'|'B'|'C',reason:string,
  negative:string[],random:boolean,limits:Omit<DeliveryBudget,'collection'>
}
export type Decision={
  label:string,actor:string,source:string,base:string,previous:string|null,
  defaultKey:string,collection:number,members:Selection[]
}
type Receipt=ReturnType<typeof readIntake>
type Evidence=Omit<Receipt,'doc'|'task'>&{key:string,taskHash:string,proof:string}
type Review={schemaVersion:1,event:'approved-rehearsal',at:string,decision:Decision,
  receipts:Evidence[],usage:ReturnType<typeof deliveryUsage>,range:string,matrix:string}
function requireValue(ok:unknown,path:string):asserts ok{
  if(!ok)throw Error('E_REVIEW /'+path)
}
const text=(v:unknown)=>typeof v==='string'&&v.trim().length>0
const shape=(x:unknown,keys:string)=>x&&typeof x==='object'&&!Array.isArray(x)&&
  same(Object.keys(x).sort(),keys.split(' ').sort())
export function checkDecision(d:Decision){
  requireValue(shape(d,'label actor source base previous defaultKey collection members')&&
    typeof d.label==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(d.label)&&text(d.actor)&&text(d.source)&&
    validHash(d.base)&&(d.previous===null||validHash(d.previous))&&
    Number.isSafeInteger(d.collection)&&d.collection>=0&&Array.isArray(d.members)&&d.members.length,'decision')
  const ids=new Set<string>()
  for(const m of d.members){
    requireValue(shape(m,'key proof classification reason negative random limits')&&validKey(m.key)&&
      validHash(m.proof)&&text(m.reason)&&typeof m.random==='boolean'&&Array.isArray(m.negative)&&
      m.negative.length&&m.negative.every(text)&&new Set(m.negative).size===m.negative.length,'member')
    requireValue(m.classification==='A','classification/'+m.key+' 本轮只批准沿用基座的 A 类，B 另议授权，C 记复用失败')
    const id=m.key.split('@')[0].toLowerCase()
    requireValue(!ids.has(id),'duplicate/'+id)
    ids.add(id)
    requireValue(m.limits&&typeof m.limits==='object'&&!Array.isArray(m.limits)&&!Object.hasOwn(m.limits,'collection'),'limits')
    deliveryUsage([],0,m.limits)
  }
  requireValue(d.members.some(m=>m.key===d.defaultKey),'defaultKey')
}
const reviewAt=(id:string):Review=>json(file(resolve(approvalRoot(id),'handoff.json')))
function sameSource(a:Approval,b:Approval){
  requireValue(same(a.source,b.source)&&a.playerHash===b.playerHash&&a.observeHash===b.observeHash,'source/players')
}

// Verify the entire chain by immutable ID, including the original public plan.
// This is an archive check, so a newer live compiler cannot replace an old one.
export function verifyReview(id:string){
  const visited=new Set<string>()
  let cursor:string|null=id
  while(cursor){
    requireValue(!visited.has(cursor),'cycle')
    visited.add(cursor)
    const a:Approval=loadApproval(cursor),r:Review=reviewAt(cursor),d:Decision=r.decision
    checkDecision(d)
    const base=loadApproval(d.base)
    sameSource(a,base)
    requireValue(r.schemaVersion===1&&r.event==='approved-rehearsal'&&new Date(r.at).toISOString()===r.at&&
      d.previous===a.previous&&d.defaultKey===a.defaultKey&&a.dataRef==='H10-'+digest(d)&&
      r.range===a.rangeHash&&r.matrix===a.matrixHash&&
      r.receipts.length===a.members.length&&a.members.length===d.members.length,'binding')
    const root=approvalRoot(cursor)
    const docs=a.members.map((m,i)=>{
      const s=d.members[i],e=r.receipts[i]
      requireValue(m.key===s.key&&e.key===s.key&&s.proof===e.proof&&e.contentHash===m.delivery&&
        same(s.negative,m.negative)&&s.random===m.random&&validHash(e.taskHash)&&validHash(e.kitHash)&&
        validHash(e.proposalHash)&&Date.parse(e.receivedAt)<=Date.parse(r.at),'member/'+m.key)
      const doc=verifyDelivery(resolve(root,'production/levels',m.id,String(m.revision)),{
        catalog:resolve(root,'art-review/catalog'),installationBytes:e.installation,budget:s.limits})
      requireValue(doc.info.hash===m.delivery,'delivery/'+m.key)
      return doc
    })
    requireValue(same(deliveryUsage(docs,undefined,{collection:d.collection}),r.usage),'budget')
    if(a.previous){
      const old=loadApproval(a.previous),prior=reviewAt(a.previous)
      requireValue(prior.decision.base===d.base,'base')
      for(const [i,p] of old.members.entries()){
        const j=a.members.findIndex(m=>m.id===p.id),next=a.members[j]
        requireValue(next&&(next.key===p.key?same(next,p)&&same(prior.receipts[i],r.receipts[j]):next.parent===p.key),'chain/'+p.key)
      }
    }
    cursor=a.previous
  }
  requireValue(visited.size,'id')
  return {id,chain:[...visited],review:reviewAt(id)}
}

function checkSelection(d:Decision,receipts:Receipt[]){
  const previous=d.previous?verifyReview(d.previous).review:undefined
  if(previous){
    requireValue(previous.decision.base===d.base,'previous/base')
    for(const p of previous.receipts)
      requireValue(d.members.some(s=>s.key.split('@')[0]===p.key.split('@')[0]),'removed/'+p.key)
  }
  const evidence=receipts.map(({task,doc,...e},i)=>{
    const m=d.members[i],key=m.key
    requireValue(task.key===key&&task.base.approval===d.base,'task/'+key)
    const order=json(doc.data.get('acceptance.json')!).cases.map((c:any)=>c.id)
    requireValue(same(order,m.negative)&&same([...order].sort(),[...task.plan.negative].sort()),'plan/'+key)
    const old=previous?.receipts.find(q=>q.key.split('@')[0]===key.split('@')[0])
    const record={...e,key,proof:m.proof,taskHash:taskHash(task)}
    if(old?.key===key)requireValue(same(record,old),'retained/'+key)
    else if(old)requireValue(task.parent?.key===old.key&&task.parent.hash===old.contentHash&&
      task.parent.approval===d.previous,'parent/'+key)
    else requireValue(!task.parent,'orphan/'+key)
    const limits={...m.limits,collection:d.collection}
    for(const k of ['collection','installation','level'] as const)
      requireValue(task.budget[k]===undefined||task.budget[k]===limits[k],'limit-conflict/'+key+'/'+k)
    deliveryUsage([doc],e.installation,m.limits)
    return record
  })
  const usage=deliveryUsage(receipts.map(x=>x.doc),undefined,{collection:d.collection})
  return {evidence,usage}
}

function write(path:string,b:Buffer){
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,b,{flag:'wx'})
}
function indexPath(registry:string,label:string){
  return resolve(registry,'h10-approved','batch-'+label)
}
function outsideArchive(target:string){
  guardOutput(target,resolve('evidence/approved'))
  for(let p=resolve(target);;p=dirname(p)){
    requireValue(!['h10-inbox','h10-approved','decisions','evidence','selfcheck'].includes(basename(p).toLowerCase())&&
      !(existsSync(resolve(p,'index.html'))&&existsSync(resolve(p,'navigation.json')))&&
      !(existsSync(resolve(p,'approval.json'))&&existsSync(resolve(p,'site')))&&
      !existsSync(resolve(p,'public.tsv')),'protected-output')
    if(p===dirname(p))break
  }
}
export function approveIntake(registry:string,d:Decision,kits:string[]){
  checkDecision(d)
  requireValue(kits.length===d.members.length&&kits.every(text),'kits')
  outsideArchive(registry)
  requireValue(realpathSync(registry)===resolve(registry),'registry')
  const target=indexPath(registry,d.label)
  guardOutput(target)
  const base=loadApproval(d.base)
  checkLive(base)
  const receipts=d.members.map((m,i)=>readIntake(registry,m.proof,kits[i],d.base))
  const {evidence,usage}=checkSelection(d,receipts)
  const readIndex=()=>{
    const index=json(file(resolve(target,'record.json')))
    const {review}=verifyReview(index.id)
    requireValue(same(review.decision,d)&&same(review.receipts,evidence)&&same(review.usage,usage)&&
      same(index,{id:index.id,...review}),'name-conflict/'+d.label)
    return index.id as string
  }
  if(existsSync(target))return readIndex()
  const temp=mkdtempSync(resolve(registry,'.approval-'))
  try{
    const policy=Object.create(null)
    const entries=receipts.map(({task,doc},i)=>{
      const {key,negative,random}=d.members[i]
      policy[key]={negative,random}
      for(const [n,b] of doc.data)write(resolve(temp,'levels',doc.info.id,String(doc.info.revision),n),b)
      for(const [n,b] of doc.models){
        const p=resolve(temp,'models',n)
        if(existsSync(p))requireValue(file(p).equals(b),'model/'+n)
        else write(p,b)
      }
      return {key,parent:task.parent?.key??null}
    })
    const {id}=approve({schemaVersion:1,defaultKey:d.defaultKey,previous:d.previous??undefined,
      dataRef:'H10-'+digest(d),entries},policy,resolve(temp,'levels'),a=>{
      sameSource(a,base)
      const prior=d.previous?loadApproval(d.previous):undefined
      for(const [i,m] of a.members.entries()){
        const prev=prior?.members.find(p=>p.key===m.key)
        requireValue((!prev||same(prev,m))&&m.delivery===evidence[i].contentHash,'immutable/'+m.key)
      }
      const at=new Date().toISOString()
      requireValue(evidence.every(e=>Date.parse(e.receivedAt)<=Date.parse(at)),'clock')
      const review:Review={schemaVersion:1,event:'approved-rehearsal',at,decision:d,
        receipts:evidence,usage,range:a.rangeHash,matrix:a.matrixHash}
      return Buffer.from(JSON.stringify(review))
    })
    // Only a complete, revalidated decision becomes visible to the caller.
    const {review}=verifyReview(id)
    const pending=resolve(temp,'index')
    write(resolve(pending,'record.json'),Buffer.from(JSON.stringify({id,...review},null,2)+'\n'))
    mkdirSync(dirname(target),{recursive:true})
    renameSync(pending,target)
    return id
  }finally{
    if(dirname(realpathSync(temp))===resolve(registry)&&basename(temp).startsWith('.approval-'))
      rmSync(temp,{recursive:true})
  }
}

export function recoverReview(id:string,out:string,siteOnly=false){
  const {chain,review}=verifyReview(id)
  requireValue(!existsSync(out),'output-exists')
  outsideArchive(out)
  if(siteOnly)return restore(id,out,true)
  mkdirSync(dirname(resolve(out)),{recursive:true})
  const dir=mkdtempSync(resolve(dirname(resolve(out)),'.rebuild-')),pending=resolve(dir,'root')
  const result=restore(id,pending)
  for(const hash of [...chain.slice(1),review.decision.base]){
    const archive=tree(approvalRoot(hash))
    const dest=resolve(pending,'workshop/evidence/approved',hash)
    for(const [p,b] of archive)write(resolve(dest,p),b)
    requireValue(manifest(tree(dest)).hash===hash,'recovered/'+hash)
    // Rebuild reservations for every archived member, including revisions
    // which have since been superseded and the original base.
    const archived:Approval=json(archive.get('approval.json')!)
    for(const m of archived.members){
      requireValue(validKey(m.key)&&validHash(m.delivery),'identity')
      const reserved=resolve(dirname(dest),'identities',m.key+'.sha256')
      if(existsSync(reserved))requireValue(file(reserved).toString()===m.delivery,'identity/'+m.key)
      else write(reserved,Buffer.from(m.delivery))
    }
  }
  renameSync(pending,out)
  rmdirSync(dir)
  return {...result,out,chain}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [op,key,path,...kits]=process.argv.slice(2)
  if(op==='approve'&&key&&path)console.log(approveIntake(key,json(file(path)),kits))
  else if(op==='verify'&&key&&!path)console.log(JSON.stringify(verifyReview(key),null,2))
  else if((op==='publish'||op==='restore')&&key&&path&&!kits.length)
    console.log(JSON.stringify(recoverReview(key,path,op==='publish')))
  else throw Error('approve <registry> <decision.json> <kit>... | verify <id> | publish|restore <id> <new-dir>')
}
