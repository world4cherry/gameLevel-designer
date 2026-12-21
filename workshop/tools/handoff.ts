import {createHash} from 'node:crypto'
import {isDeepStrictEqual as same} from 'node:util'
import {lstatSync,realpathSync} from 'node:fs'
import {resolve} from 'node:path'
import {capabilityReferences} from '../contracts/validate'
import {deliveryUsage,verifyDelivery,type DeliveryBudget} from './production'
import {checkRepair,repairOrder,type RepairProof} from './kit-repair'

// A task names an already approved base. The public kit includes the task,
// so its own digest is bound later in the integrator's private register.
export type ParentProof={
  key:string,hash:string,approval:string,batch:string,event:string,instruction:string
}
export type HandoffTask={
  schemaVersion:2,scope:'H10',purpose:'rehearsal',
  task:string,version:number,key:string,seed:number,session:string,
  issuedAt:string,expiresAt:string,brief:string,
  base:{approval:string,origin:{commit:string,dirty:boolean},players:{release:string,observe:string}},
  parent:ParentProof|null,budget:DeliveryBudget,
  plan:{negative:string[],mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932']},
  retry:null|{key:string,taskHash:string,refusal:string}
}
export type HandoffProposal={
  schemaVersion:2,role:'author',scope:'H10',task:string,version:number,
  taskHash:string,kitHash:string,attempt:string,key:string,parent:ParentProof|null,
  seed:number,base:HandoffTask['base'],budget:DeliveryBudget,changes:string,cost:string,
  content:ReturnType<typeof handoffContent>,capture:{attempt:string,hash:string,kitHash:string},
  selfcheck:{path:string,sha256:string,cases:string[]}
  repair?:RepairProof
}

function assert(ok:unknown,path:string):asserts ok{
  if(!ok)throw Error('E_HANDOFF /'+path)
}
const label=(s:unknown)=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(s)
const hash=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const text=(s:unknown)=>typeof s==='string'&&s.trim().length>0&&!s.includes('\0')
function shape(value:unknown,keys:string,path:string){
  assert(value&&typeof value==='object'&&!Array.isArray(value)&&same(Object.keys(value).sort(),keys.split(' ').sort()),path)
}
export function keyParts(key:string){
  assert(typeof key==='string','key')
  const [id,v,...rest]=key.split('@')
  assert(!rest.length&&label(id)&&!id.endsWith('.')&&!/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(id)&&
    /^[1-9]\d{0,9}$/.test(v)&&Number(v)<=2147483647,'key')
  return {id,revision:Number(v)}
}
function time(s:string){
  assert(typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(s),'time')
  const local=s.replace(/(Z|[+-]\d\d:\d\d)$/,'Z')
  assert(Number.isFinite(Date.parse(s))&&Number.isFinite(Date.parse(local))&&
    new Date(local).toISOString().slice(0,19)===local.slice(0,19),'time')
  return Date.parse(s)
}
export function readTask(value:unknown):HandoffTask{
  shape(value,'schemaVersion scope purpose task version key seed session issuedAt expiresAt brief base parent budget plan retry','task')
  const t=value as HandoffTask
  assert(t.schemaVersion===2&&t.scope==='H10'&&t.purpose==='rehearsal','task/version')
  assert(label(t.task)&&label(t.session)&&text(t.brief)&&Number.isSafeInteger(t.version)&&t.version>0,'task/identity')
  assert(Number.isInteger(t.seed)&&t.seed>=0&&t.seed<=4294967295,'task/seed')
  assert(time(t.issuedAt)<time(t.expiresAt),'task/expiresAt')
  const {id,revision}=keyParts(t.key)
  shape(t.base,'approval origin players','base')
  shape(t.base.origin,'commit dirty','base/origin')
  shape(t.base.players,'release observe','base/players')
  const {approval,origin,players}=t.base
  assert(hash(approval)&&typeof origin.commit==='string'&&/^[0-9a-f]{40}$/.test(origin.commit)&&
    typeof origin.dirty==='boolean'&&hash(players.release)&&hash(players.observe)&&players.observe!==players.release,'base')
  if(t.parent!==null){
    shape(t.parent,'key hash approval batch event instruction','parent')
    const p=t.parent,k=keyParts(p.key)
    assert(k.id===id&&k.revision<revision&&hash(p.hash)&&hash(p.approval)&&label(p.batch)&&label(p.event)&&text(p.instruction),'parent')
  }
  if(t.retry!==null){
    shape(t.retry,'key taskHash refusal','retry')
    const k=keyParts(t.retry.key)
    assert(k.id===id&&k.revision<revision&&hash(t.retry.taskHash)&&hash(t.retry.refusal)&&t.version>1,'retry')
  }
  assert(t.budget!==undefined,'budget')
  deliveryUsage([],0,t.budget)
  shape(t.plan,'negative mouse touch layouts','plan')
  const p=t.plan
  assert(Array.isArray(p.negative)&&p.negative.length>0&&p.negative.length<=4096&&p.negative.every(label)&&
    new Set(p.negative).size===p.negative.length,'plan/negative')
  assert(p.mouse==='1280x720'&&p.touch==='390x844'&&same(p.layouts,['360x800','430x932']),'plan/viewports')
  repairOrder(t)
  return t
}
export function taskHash(task:HandoffTask){
  const canonical=JSON.stringify(readTask(task),(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
  return createHash('sha256').update(canonical).digest('hex')
}
export function readActiveTask(value:unknown):HandoffTask{
  const task=readTask(value),now=Date.now()
  assert(Date.parse(task.issuedAt)<=now&&now<Date.parse(task.expiresAt),'task/inactive')
  return task
}
export function plannedCases(task:HandoffTask){
  const {negative}=readTask(task).plan
  return ['mouse','touch'].flatMap(m=>[...negative.map(id=>m+'/author/'+id),m+'/solution/solve']).sort()
}

type Doc=ReturnType<typeof verifyDelivery>
function readDelivery(dir:string,catalog?:string){
  const path=resolve(dir)
  assert(realpathSync(path)===path,'delivery/path')
  const doc=verifyDelivery(path,{catalog})
  for(const {name} of doc.info.files)assert(lstatSync(resolve(path,name)).nlink===1,'delivery/'+name)
  for(const name of doc.models.keys())assert(lstatSync(resolve(path,'../../../models',name)).nlink===1,'models/'+name)
  return doc
}
export function verifyParent(task:HandoffTask,parentDir?:string,catalog?:string){
  const {parent}=readTask(task)
  if(!parent){
    assert(parentDir===undefined,'parent/unexpected')
    return null
  }
  assert(parentDir,'parent/missing')
  const doc=readDelivery(parentDir,catalog)
  assert(doc.info.id+'@'+doc.info.revision===parent.key&&doc.info.hash===parent.hash,'parent/hash')
  if(repairOrder(task))assert(doc.info.seed===task.seed,'parent/seed')
  return doc
}

// File digests remain authoritative even for whitespace-only JSON edits.
// JSON pointers are a review aid. Do not include private field values.
function fields(before:unknown,after:unknown,pointer=''):string[]{
  if(same(before,after))return []
  if(before===null||after===null||typeof before!=='object'||typeof after!=='object'||
    Array.isArray(before)!==Array.isArray(after))return [pointer]
  const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].sort()
  const get=(o:object,k:string)=>Object.hasOwn(o,k)?(o as Record<string,unknown>)[k]:undefined
  return keys.flatMap(k=>fields(get(before,k),get(after,k),pointer+'/'+k.replaceAll('~','~0').replaceAll('/','~1')))
}
function json(doc:Doc,name:string){
  return JSON.parse(doc.data.get(name)!.toString().replace(/^\uFEFF/,''))
}
function difference(previous:Doc|null,next:Doc){
  const index=(doc:Doc|null)=>new Map(doc?.info.files.map(f=>[f.name,f.sha256]))
  const left=index(previous),right=index(next)
  return [...new Set([...left.keys(),...right.keys()])].sort().map(name=>{
    const before=left.get(name)??null,after=right.get(name)??null
    const status=!before?'added':!after?'deleted':before===after?'unchanged':'modified'
    return {name,status,before,after,fields:previous&&status==='modified'&&name.endsWith('.json')?
      fields(json(previous,name),json(next,name)):[]}
  })
}
export function handoffContent(task:HandoffTask,dir:string,parentDir?:string,catalog?:string){
  const parent=verifyParent(task,parentDir,catalog)
  const next=readDelivery(dir,catalog)
  const {info,level,resources}=next
  assert(info.id+'@'+info.revision===task.key&&info.seed===task.seed,'delivery/identity')
  const cases=json(next,'acceptance.json').cases as {id:string,source:string,expected:{settlements:number}}[]
  assert(cases.every(c=>c.source==='author'&&c.expected.settlements===0)&&
    same(cases.map(c=>c.id).sort(),[...task.plan.negative].sort()),'delivery/negative')
  // The actual kit and the approved collection have separate measurements.
  deliveryUsage([next],undefined,{level:task.budget.level,collection:task.budget.collection})
  return {hash:info.hash,files:info.files,models:[...info.models].sort(),assets:resources.externalAssets,
    capabilities:capabilityReferences(level),diff:difference(parent,next)}
}
export function readProposal(value:unknown,task:HandoffTask,kitHash:string,
  content:ReturnType<typeof handoffContent>):HandoffProposal{
  const order=repairOrder(task)
  shape(value,'schemaVersion role scope task version taskHash kitHash attempt key parent seed base budget changes cost content capture selfcheck'+
    (order?' repair':''),'proposal')
  const p=value as HandoffProposal
  assert(p.schemaVersion===2&&p.role==='author'&&p.scope==='H10'&&p.task===task.task&&p.version===task.version,'proposal/version')
  assert(p.taskHash===taskHash(task)&&hash(kitHash)&&p.kitHash===kitHash,'proposal/authority')
  assert(p.key===task.key&&same(p.parent,task.parent)&&p.seed===task.seed&&same(p.base,task.base)&&same(p.budget,task.budget),'proposal/identity')
  assert(text(p.changes)&&text(p.cost)&&label(p.attempt),'proposal/attempt')
  assert(same(p.content,content),'proposal/content')
  shape(p.capture,'attempt hash kitHash','proposal/capture')
  assert(label(p.capture.attempt)&&p.attempt!==p.capture.attempt&&p.capture.hash===content.hash&&p.capture.kitHash===kitHash,'proposal/capture')
  shape(p.selfcheck,'path sha256 cases','proposal/selfcheck')
  assert(typeof p.selfcheck.path==='string'&&/^evidence\/replay-[\w-]+\/summary\.json$/.test(p.selfcheck.path)&&
    hash(p.selfcheck.sha256)&&same(p.selfcheck.cases,plannedCases(task)),'proposal/selfcheck')
  if(order)checkRepair(p,order)
  return p
}

