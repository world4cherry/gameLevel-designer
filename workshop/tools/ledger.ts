import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'

type Event={
  type:'draft'|'full'|'partial'|'submit'|'intervention'|'return'|'accept',
  at:string,attempt:string,exit?:number,reason?:string,rescue?:boolean
}
export type Task={
  id:string,task:string,author:string,received:string,category?:'A'|'B'|'C',
  reused:string[],added:string[],events:Event[],
  costs?:{model?:number,assets?:number,currency?:string,tokens?:number}
}
function time(value:string){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i.test(value))
    throw Error('E_TIME /at 含时区的 ISO 时间必填')
  const t=Date.parse(value)
  // Date.parse silently rolls 30 February into March. Check the local date
  // independently of the offset, which may shift the UTC calendar day.
  const date=value.slice(0,10)
  if(!Number.isFinite(t)||new Date(date).toISOString().slice(0,10)!==date)
    throw Error('E_TIME /at 无效日期或时间')
  return t
}
const nonempty=(v:unknown)=>typeof v==='string'&&v.trim().length>0
function taskRow(t:Task){
  if(![t.id,t.task,t.author].every(nonempty)||!Array.isArray(t.events)||
    ![t.added,t.reused].every(v=>Array.isArray(v)&&v.every(nonempty))||
    (t.category!==undefined&&!['A','B','C'].includes(t.category)))throw Error('E_TASK /'+t.id)
  const start=time(t.received)
  let last=start,full=false,waiting=false,rescued=false,rounds=0
  let firstCheck:boolean|undefined,firstReview:boolean|undefined,submitted:number|undefined
  const seen=new Set<string>(),interventions:string[]=[]
  for(const e of t.events){
    const at=time(e.at)
    if(at<last||!nonempty(e.attempt)||seen.has(e.attempt))throw Error('E_ORDER /events/'+e.attempt)
    last=at
    seen.add(e.attempt)
    if(['full','partial','draft'].includes(e.type)&&!Number.isInteger(e.exit))throw Error('E_EXIT /events/'+e.attempt)
    switch(e.type){
      case 'full':
        if(waiting)throw Error('E_PENDING /full')
        full=e.exit===0
        firstCheck??=full
        break
      case 'submit':
        if(waiting||!full)throw Error('E_FULL /submit 需要完整复测通过')
        waiting=true
        full=false
        submitted??=at
        break
      case 'draft': case 'partial':
        if(e.type==='draft'||e.exit!==0)full=false
        break
      case 'intervention':
        if(!nonempty(e.reason)||typeof e.rescue!=='boolean')throw Error('E_REASON /intervention')
        interventions.push(e.reason!)
        rescued||=e.rescue
        if(e.rescue)full=false
        break
      case 'return': case 'accept':
        if(!waiting||e.type==='return'&&!nonempty(e.reason))throw Error('E_REVIEW /events/'+e.attempt)
        waiting=false
        firstReview??=e.type==='accept'
        if(e.type==='return')rounds++
        break
      default:throw Error('E_EVENT /events')
    }
  }
  const {model,assets,currency,tokens}=t.costs??{}
  for(const v of [model,assets])if(v!==undefined&&(!Number.isFinite(v)||v<0))throw Error('E_COST /costs')
  if(tokens!==undefined&&(!Number.isSafeInteger(tokens)||tokens<0))throw Error('E_COST /costs/tokens')
  if((model!==undefined||assets!==undefined)&&!nonempty(currency))throw Error('E_COST /costs/currency')
  return {id:t.id,task:t.task,author:t.author,category:t.category??'未分类',reused:t.reused,added:t.added,
    firstCheck,firstReview,rounds,interventions,rescued,wallMs:submitted===undefined?null:submitted-start,
    model:model??'未知',assets:assets??'未知',currency:currency??'未知',tokens:tokens??'未知'}
}
export function summarize(tasks:Task[]){
  if(!Array.isArray(tasks)||!tasks.length)throw Error('E_EMPTY /tasks')
  if(new Set(tasks.map(t=>t.id)).size!==tasks.length)throw Error('E_DUPLICATE 同批次同关的修订请合并时间线')
  const rows=tasks.map(taskRow)
  function metric(flags:(boolean|undefined)[]){
    const evaluated=flags.filter(f=>f!==undefined).length,passed=flags.filter(Boolean).length
    return {assigned:rows.length,evaluated,passed,pending:rows.length-evaluated,rate:evaluated?passed/evaluated:null}
  }
  const times=rows.flatMap(row=>row.wallMs===null?[]:[row.wallMs]).sort((a,b)=>a-b)
  const n=times.length
  return {rows,firstCheck:metric(rows.map(t=>t.firstCheck)),firstReview:metric(rows.map(t=>t.firstReview)),
    pureData:metric(rows.map(t=>t.category==='未分类'?undefined:t.category==='A')),
    interventions:rows.reduce((n,t)=>n+t.interventions.length,0),rescues:rows.filter(t=>t.rescued).map(t=>t.id),
    elapsed:{submitted:n,pending:rows.length-n,medianMs:n?(times[Math.floor((n-1)/2)]+times[Math.floor(n/2)])/2:null}}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(summarize(JSON.parse(readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''))),null,2))
