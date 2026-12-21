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
type EvidenceEvent = Omit<Event,'type'> & {
  type:Event['type']|'playable'|'independent'|'manual'|'reject',proof:string,inputProof?:string,
  repairOf?:string,independenceProof?:string,
  draftHash?:string,visibleAt?:string,readyAt?:string,inputAt?:string,
  actor?:string,action?:'clarify'|'feedback'|'edit',detail?:string
}
type Revision = Omit<Task,'events'|'costs'> & {
  revision:number,events:EvidenceEvent[],retryOf?:string,
  costs?:Task['costs'] & {proof?:string}
}
export type BatchLedger = {
  schemaVersion:2,batch:string,scope:'P03'|'P05'|'rehearsal',
  tasks:Revision[],fullAttempts:string[],isolationProof?:string
}

// One independently sourced inventory per batch. Never infer the first full
// run from the last signed report. A submission is a cross-root intake receipt.
export function summarizeBatch(batch:BatchLedger){
  if(batch?.schemaVersion!==2||!nonempty(batch.batch)||!['P03','P05','rehearsal'].includes(batch.scope)||
    !Array.isArray(batch.tasks)||!batch.tasks.length||!Array.isArray(batch.fullAttempts)||
    !batch.fullAttempts.every(nonempty))throw Error('E_BATCH /tasks')
  const groups=new Map<string,Revision[]>()
  for(const task of batch.tasks){
    if(!task||![task.id,task.author,task.task].every(nonempty)||!Array.isArray(task.events)||
      !Number.isSafeInteger(task.revision)||task.revision<1)throw Error('E_TASK /revision')
    const list=groups.get(task.id)??[]
    list.push(task)
    groups.set(task.id,list)
  }
  const attempts=new Set<string>(),fullAttempts=new Set<string>()
  const totals=new Map<string,{model?:number,assets?:number}>()
  const unknown={model:0,assets:0,tokens:0}
  let tokens:number|undefined
  const merged:Task[]=[],records=[]
  for(const [id,versions] of groups){
    const initial=versions[0],start=time(initial.received)
    let latest=start,revision=0,waiting=false,accepted=false,submitted=false
    let category:Task['category'],playableMs:number|undefined,returnAt:number|undefined
    const repairs:number[]=[],events:Event[]=[],charges=[]
    const milestones=[]
    // A technical refusal closes an attempt before the first accepted
    // delivery. Its successor continues the same task, never a human round.
    const refusals:{revision:number,task:string,attempt:string,proof:string,at:string,reason:string}[]=[]
    let retry:typeof refusals[number]|undefined
    const corrections=[]
    let trigger:string|undefined,assisted=false
    for(const v of versions){
      if(v.revision<=revision||time(v.received)<latest||waiting||accepted)throw Error('E_REVISION /'+id)
      if(v.retryOf!==retry?.attempt||retry&&v.task!==retry.task)throw Error('E_RETRY /'+id)
      retry=undefined
      latest=time(v.received)
      revision=v.revision
      submitted=false
      if(v.category&&(!category||v.category>category))category=v.category
      const local:Event[]=[]
      const timeline=[]
      let closed=false,independent=false,manual=false,activeDraft:string|undefined
      for(const e of v.events){
        if(closed)throw Error('E_REVISION /closed 请另开修订')
        if(!e||!nonempty(e.attempt)||attempts.has(e.attempt)||time(e.at)<latest)throw Error('E_ORDER /attempt')
        if(!nonempty(e.proof))throw Error('E_PROOF /'+e.attempt)
        latest=time(e.at)
        attempts.add(e.attempt)
        if(e.type==='intervention'&&e.rescue)assisted=true
        if(e.type!=='full'&&(e.repairOf!==undefined||e.independenceProof!==undefined))
          throw Error('E_REPAIR /full')
        timeline.push({...e,elapsedMs:latest-start})
        if(e.type==='reject'){
          if(waiting||submitted||!nonempty(e.reason))throw Error('E_REFUSAL /'+e.attempt)
          retry={revision,task:v.task,attempt:e.attempt,proof:e.proof,at:e.at,reason:e.reason!}
          refusals.push(retry)
          trigger=e.attempt
          closed=true
          continue
        }
        if(e.type==='return')trigger=e.attempt
        if(e.type==='full'){
          if(e.repairOf!==undefined&&(!nonempty(e.repairOf)||trigger!==e.repairOf))
            throw Error('E_REPAIR /repairOf')
          if(e.independenceProof!==undefined&&(!nonempty(e.independenceProof)||!e.repairOf||
              !nonempty(batch.isolationProof)||assisted||batch.scope==='rehearsal'))
            throw Error('E_REPAIR /independenceProof')
          if(trigger)corrections.push({revision,attempt:e.attempt,after:trigger,
            status:assisted?'人工介入':e.independenceProof?'有独立核验凭据':'未知',
            passed:e.exit===0,independenceProof:e.independenceProof})
          trigger=e.exit===0?undefined:e.attempt
        }
        if(e.type==='draft')activeDraft=e.exit===0?e.draftHash:undefined
        if(e.type==='independent'||e.type==='manual'){
          if(!submitted||!waiting||manual)throw Error('E_MILESTONE /'+e.attempt)
          if(e.type==='independent'){
            if(independent)throw Error('E_MILESTONE /duplicate')
            independent=true
          }else manual=true
          continue
        }
        if(e.type==='playable'){
          if(!nonempty(e.inputProof))throw Error('E_PROOF /input')
          // Retain older references for inspection. Only timed observations
          // tied to a successfully loaded draft enter the measured median.
          if([e.draftHash,e.visibleAt,e.readyAt,e.inputAt].some(x=>x!==undefined)){
            if(!activeDraft||!/^[a-f0-9]{64}$/.test(activeDraft)||e.draftHash!==activeDraft||
              !e.visibleAt||!e.readyAt||!e.inputAt)throw Error('E_PROOF /draft')
            const visible=time(e.visibleAt),ready=time(e.readyAt),input=time(e.inputAt)
            const draft=[...local].reverse().find(x=>x.type==='draft')!
            if(Math.min(visible,ready)<time(draft.at)||input<Math.max(visible,ready)||input>latest)
              throw Error('E_ORDER /playable')
            playableMs=Math.min(playableMs??Infinity,input-start)
          }
          continue
        }
        if(e.type==='intervention'){
          if(!nonempty(e.actor)||!nonempty(e.detail)||!['clarify','feedback','edit'].includes(e.action!)||
            (e.action==='edit'&&!e.rescue))throw Error('E_RESCUE /'+e.attempt)
        }
        if(e.type==='full')fullAttempts.add(e.attempt)
        if(e.type==='intervention'&&e.rescue)activeDraft=undefined
        if(waiting&&(e.type==='draft'||e.type==='partial'||e.rescue))
          throw Error('E_PENDING /'+e.attempt)
        if(e.type==='submit'){
          if(submitted)throw Error('E_REVISION /resubmit')
          if(returnAt!==undefined)repairs.push(latest-returnAt)
          returnAt=undefined
          submitted=waiting=true
        }
        if(e.type==='accept'||e.type==='return'){
          waiting=false
          closed=true
          if(e.type==='return')returnAt=latest
          else accepted=true
        }
        local.push(e as Event)
      }
      // Validate each revision on its own first. A successful check in an
      // older revision can never satisfy a newer revision's submit event.
      taskRow({...v,events:local})
      events.push(...local)
      milestones.push({revision,task:v.task,retryOf:v.retryOf,received:v.received,timeline})
      const costs=v.costs
      if(costs!==undefined&&(!costs||typeof costs!=='object'||Array.isArray(costs)))throw Error('E_COST /costs')
      const withProof=nonempty(costs?.proof)?costs:undefined
      const currency=withProof?.currency
      for(const field of ['model','assets','tokens'] as const){
        const value=withProof?.[field]
        if(value===undefined){unknown[field]++;continue}
        if(field==='tokens'){
          tokens=(tokens??0)+value
          if(!Number.isSafeInteger(tokens))throw Error('E_COST /tokens')
        }else{
          const group=totals.get(currency!)??{}
          group[field]=(group[field]??0)+value
          if(!Number.isFinite(group[field]))throw Error('E_COST /total')
          totals.set(currency!,group)
        }
      }
      charges.push({revision,proof:withProof?.proof,model:withProof?.model??'未知',assets:withProof?.assets??'未知',
        tokens:withProof?.tokens??'未知',currency:currency??'未知'})
    }
    const checks=events.filter(e=>e.type==='full')
    const autonomous=corrections.filter(c=>c.status==='有独立核验凭据')
    const repairChecks={autonomous:autonomous.length,passed:autonomous.filter(c=>c.passed).length,
      assisted:corrections.filter(c=>c.status==='人工介入').length,
      unknown:corrections.filter(c=>c.status==='未知').length,attempts:corrections}
    records.push({id,repairChecks,refusals,pendingRetry:retry?.attempt??null,revisions:versions.map(v=>v.revision),playableMs:playableMs??null,repairs,milestones,
      full:checks.length,passed:checks.filter(e=>!e.exit).length,charges})
    merged.push({id,task:initial.task,received:initial.received,author:initial.author,category,events,
      reused:[...new Set(versions.flatMap(v=>v.reused))],added:[...new Set(versions.flatMap(v=>v.added))]})
  }
  if(fullAttempts.size!==batch.fullAttempts.length||new Set(batch.fullAttempts).size!==batch.fullAttempts.length||
    batch.fullAttempts.some(a=>!fullAttempts.has(a)))throw Error('E_INVENTORY /fullAttempts')
  const summary=summarize(merged)
  // Monetary values belong to revisions. Mixing currencies or replacing the
  // merged row with the last revision's charge would misstate the total.
  const rows=summary.rows.map(({model,assets,tokens,currency,...row})=>row)
  const reviewed=summary.firstReview.evaluated
  const times=records.flatMap(r=>r.playableMs===null?[]:[r.playableMs]).sort((a,b)=>a-b)
  const n=times.length
  return {batch:batch.batch,scope:batch.scope,...summary,rows,records,
    playable:{measured:n,pending:records.length-n,medianMs:n?(times[Math.floor((n-1)/2)]+times[Math.floor(n/2)])/2:null},
    averageReturns:reviewed?summary.rows.reduce((n,r)=>n+r.rounds,0)/reviewed:null,
    independence:summary.rescues.length?'失败':!nonempty(batch.isolationProof)?'阻塞':'待独立核查',
    knownCosts:Object.fromEntries(totals),knownTokens:tokens??'未知',unknown}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const value=JSON.parse(readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''))
  console.log(JSON.stringify(Array.isArray(value)?summarize(value):summarizeBatch(value),null,2))
}
