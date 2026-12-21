import {isDeepStrictEqual as same} from 'node:util'
import type {HandoffProposal,HandoffTask} from './handoff.ts'

// A response is a companion to the issued instruction. Its task digest
// identifies the exact parent, event, public observations and scope.
export const routes={
  config:'作者核对配置、资源和引用，缺授权交集成者',
  physics:'作者对照碰撞、实收和物理步，公共缺口交基座组',
  gameplay:'作者复现操作与反馈，请负责人无提示试玩',
  difficulty:'作者核对重复操作、选择与捷径，请负责人无提示复评',
  solution:'作者核对解法步骤、投影、动作和等待条件',
  replay:'停止并移交回放组',environment:'停止并移交环境负责人',
  engine:'停止并移交基座组',qa:'停止并移交独立 QA',budget:'停止并移交审批负责人'
} as const
export type RepairItem={
  id:string,kind:keyof typeof routes,symptom:string,expected:string,actual:string,evidence:string,
  seed:number,cases:string[],files:string[],paths:string[]
}
export type RepairOrder={schemaVersion:1,items:RepairItem[]}
export type Difficulty={
  repeat:string,choices:string,shortcut:string,parameter:string,impact:string,
  before:string,after:string,observation:string,blindReview:true
}
type ResponseItem={
  id:string,status:'addressed'|'deferred',reproduction:string,cause:string,confidence:string,
  change:string,files:string[],verification:string,handoff:string|null,difficulty:Difficulty|null
}
export type RepairResponse={schemaVersion:1,taskHash:string,items:ResponseItem[]}
export type RepairProof=RepairResponse&{local:HandoffProposal['selfcheck']&{attempt:string}}

function check(ok:unknown,path:string):asserts ok{
  if(!ok)throw Error('E_REPAIR /'+path)
}
function exact(value:unknown,keys:string,path:string){
  check(value&&typeof value==='object'&&same(Object.keys(value).sort(),keys.split(' ').sort()),path)
}
const text=(value:unknown)=>typeof value==='string'&&value.trim()&&!value.includes('\0')
const list=(v:string[])=>Array.isArray(v)&&v.every(text)&&v.length===new Set(v).size
const open=(item:RepairItem)=>['config','physics','gameplay','difficulty','solution'].includes(item.kind)
function writable(file:string,path:string){
  if(file==='level.json')return /^\/(scene\/(title|task)|objects\/(0|[1-9]\d*)\/position\/[012])$/.test(path)
  return file==='solution.json'&&/^\/steps\/(0|[1-9]\d*)\/(x|y|target|world\/[012])$/.test(path)
}
export function readRepairOrder(value:unknown,task:Pick<HandoffTask,'seed'|'plan'>):RepairOrder{
  exact(value,'schemaVersion items','order')
  const order=value as RepairOrder
  check(order.schemaVersion===1&&Array.isArray(order.items)&&order.items.length,'order/version')
  const ids=new Set<string>()
  const cases=['mouse','touch'].flatMap(mode=>[mode+'/solution/solve',...task.plan.negative.map(n=>mode+'/author/'+n)])
  for(const item of order.items){
    exact(item,'id kind symptom expected actual evidence seed cases files paths','order/item')
    const {id,kind,seed,files,paths}=item
    check(typeof id==='string'&&/^[a-zA-Z0-9][\w.-]{0,95}$/.test(id)&&!ids.has(id),'order/id')
    ids.add(id)
    check(typeof kind==='string'&&Object.hasOwn(routes,kind)&&
      [item.symptom,item.expected,item.actual,item.evidence].every(text),'order/'+id+'/evidence')
    check(seed===task.seed&&list(item.cases)&&item.cases.length&&item.cases.every(c=>cases.includes(c)),'order/'+id+'/plan')
    check(Array.isArray(files)&&list(paths)&&files.length===paths.length&&
      (open(item)?files.length>0:!files.length)&&files.every((f,i)=>writable(f,paths[i])),'order/'+id+'/scope')
  }
  return order
}
export function repairOrder(task:HandoffTask):RepairOrder|null{
  const note=task.parent?.instruction.trim()
  // Legacy free text has no structured instruction. Never downgrade a
  // malformed or unknown version of a structured instruction to that form.
  if(!note||!(/^[{["]/.test(note)||/"(?:schemaVersion|items)"\s*:/.test(note)))return null
  let value:unknown
  try{value=JSON.parse(note)}catch{throw Error('E_REPAIR /order/json')}
  return readRepairOrder(value,task)
}

export function responseTemplate(order:RepairOrder,taskHash:string):RepairResponse{
  return {schemaVersion:1,taskHash,items:order.items.map(item=>({
    id:item.id,status:open(item)?'addressed':'deferred',reproduction:'',cause:'',confidence:'',change:'',
    files:[...new Set(item.files)],verification:'',handoff:open(item)?null:routes[item.kind],
    difficulty:item.kind==='difficulty'?{repeat:'',choices:'',shortcut:'',parameter:'',impact:'',
      before:'',after:'',observation:'',blindReview:true}:null
  }))}
}
export function readResponse(value:unknown,order:RepairOrder,taskHash:string,content:HandoffProposal['content']){
  exact(value,'schemaVersion taskHash items','response')
  const response=value as RepairResponse
  check(response.schemaVersion===1&&response.taskHash===taskHash&&Array.isArray(response.items)&&
    response.items.length===order.items.length,'response/identity')
  // Ignore only regenerated outputs and the revision written by init.
  const edits=new Set<string>()
  for(const entry of content.diff){
    if(['preview.webp','resources.json'].includes(entry.name)||entry.status==='unchanged')continue
    check(entry.status==='modified'&&entry.fields.length,'response/unauthorized-file/'+entry.name)
    for(const path of entry.fields){
      if(path==='/revision'&&['level.json','solution.json','acceptance.json'].includes(entry.name))continue
      edits.add(entry.name+path)
    }
  }
  const covered=new Set<string>()
  for(const [i,item] of order.items.entries()){
    const r=response.items[i]
    exact(r,'id status reproduction cause confidence change files verification handoff difficulty','response/item')
    const label='response/'+item.id
    check(r.id===item.id&&[r.reproduction,r.cause,r.confidence,r.change,r.verification].every(text)&&list(r.files),label)
    if(r.status==='addressed'){
      check(open(item)&&r.handoff===null&&r.files.length,label+'/authority')
      const changed=new Set<string>()
      for(const [j,file] of item.files.entries()){
        const edit=file+item.paths[j]
        if(edits.has(edit)){
          changed.add(file)
          covered.add(edit)
        }
      }
      check(same(changed,new Set(r.files)),label+'/diff')
    }else check(r.status==='deferred'&&text(r.handoff)&&!r.files.length,label+'/handoff')
    const d=r.difficulty
    if(item.kind==='difficulty'){
      exact(d,'repeat choices shortcut parameter impact before after observation blindReview',label+'/difficulty')
      check(d&&d.blindReview===true&&[d.repeat,d.choices,d.shortcut,d.parameter,d.impact,d.before,d.after,
        d.observation].every(text),label+'/blindReview')
    }else check(d===null,label+'/difficulty')
  }
  check(order.items.every(open),'stop '+order.items.filter(x=>!open(x)).map(x=>routes[x.kind]).join('、'))
  check(edits.size&&same(edits,covered),'response/unauthorized-or-empty')
  return response
}

// The existing replay command selects a device and a family of cases.
// Use the smallest supported superset of all reported failures.
export function localPlan(order:RepairOrder){
  const selected=order.items.flatMap(item=>item.cases.map(key=>key.split('/')))
  const select=(i:number,fallback:string)=>selected.every(c=>c[i]===selected[0][i])?selected[0][i]:fallback
  const mode=select(0,'both'),kind=select(1,'all')
  const cases=(all:string[])=>all.filter(key=>{
    const [m,k]=key.split('/')
    return (mode==='both'||m===mode)&&(kind==='all'||k===kind)
  })
  return {mode,kind,cases}
}
export function checkRepair(p:HandoffProposal,order:RepairOrder){
  exact(p.repair,'schemaVersion taskHash items local','proof')
  const {local,...response}=p.repair!
  readResponse(response,order,p.taskHash,p.content)
  exact(local,'attempt path sha256 cases','local')
  check(typeof local.attempt==='string'&&/^\d{13}-[\w-]{6}$/.test(local.attempt)&&
    ![p.attempt,p.capture.attempt].includes(local.attempt)&&typeof local.path==='string'&&
    /^evidence\/replay-[\w-]+\/summary\.json$/.test(local.path)&&local.path!==p.selfcheck.path&&
    typeof local.sha256==='string'&&/^[a-f0-9]{64}$/.test(local.sha256)&&
    same(local.cases,localPlan(order).cases(p.selfcheck.cases)),'local')
}
