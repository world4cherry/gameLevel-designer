import {createHash,randomUUID} from 'node:crypto'
import {mkdirSync,existsSync,readFileSync,writeFileSync,renameSync,unlinkSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import type {Decision, Entry, Item, Mode, Review, State} from '../shared/types'

const digest=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const reports=(e:Entry)=>[...e.selfchecks??[],...e.author,...e.independent].map(r=>r.run)
const textFields=['operator','comment','viewport'] as const
const returnFields=['steps','expected','actual','evidence','owner','retest'] as const

export function checkDecision(d:Decision){
  if(!d || !['退回','签收'].includes(d.action)||!Number.isSafeInteger(d.expectedSeq)||d.expectedSeq<0||
     typeof d.requestId!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(d.requestId))throw Error('决定或请求编号无效')
  for(const k of [...textFields,...(d.action==='退回'?returnFields:[])]){
    const s=d[k]
    if(typeof s!=='string'||!s.trim()||s.length>4000)throw Error('请填写完整内容，每项不超过 4000 字 · '+k)
  }
  if(d.action==='签收'&&d.confirmed!==true)throw Error('签收前请明确确认本版试玩与证据')
  if(Object.keys(d).some(k=>!['h01','proof','action','key','batch','requestId','expectedSeq','confirmed',...textFields,...returnFields].includes(k as any)))
    throw Error('存在未定义的记录字段')
  for(const k of returnFields)if(d[k]!=null&&typeof d[k]!=='string')throw Error('记录字段格式不正确')
  if(d.confirmed!==undefined&&typeof d.confirmed!=='boolean')throw Error('确认字段格式不正确')
}

// Reserve a per-file lock before the final check. Only the active selection
// can be replaced. Completed records remain immutable across processes.
function publish(file:string,value:unknown,replace=false){
  const temp=file+'.'+randomUUID()+'.tmp'
  const lock=file+'.lock'
  let owned=false
  try{
    writeFileSync(temp,JSON.stringify({value,checksum:digest(value)},null,2)+'\n',{flag:'wx',flush:true})
    writeFileSync(lock,String(process.pid),{flag:'wx'})
    owned=true
    if(!replace&&existsSync(file))throw Error('该批次已有决定')
    renameSync(temp,file)
  }catch{
    throw Error('记录未保存，请检查磁盘权限或刷新核对并发决定')
  }finally{
    if(owned)unlinkSync(lock)
    try{unlinkSync(temp)}catch{/* Unpublished temporary files are ignored. */}
  }
}
function load<T>(file:string):T{
  const {value,checksum}=JSON.parse(readFileSync(file,'utf8'))
  if(digest(value)!==checksum)throw Error('记录校验失败')
  return value
}
type Register={key:string;contentHash:string;playerHash:string;batch:string;round?:string;submissionHash?:string}
type History={registration:Register;review?:Review}
type Verify=(key:string,checkReports?:boolean)=>Promise<void>
type Options={root:string;mode:Mode;entries:Entry[];siteHash:string;canShare:boolean;verify:Verify
  gates?:(e:Entry)=>string[]; gateHash?:string; revision?:number}

// The production roster is authoritative. A mounted preview or a lone newer
// file in history must never determine the next rehearsal revision.
function rehearsalPair(entries:Entry[]){
  const current=entries.filter(e=>e.group==='current')
  const ids=new Set(current.map(e=>e.id))
  const candidate=current[0]?.revision
  if(!current.length||ids.size!==current.length||current.some(e=>e.revision!==candidate))return
  const previous=entries.filter(e=>e.group==='history'&&ids.has(e.id)&&e.revision<candidate)
  const baseline=Math.max(...previous.map(e=>e.revision))
  const group=previous.filter(e=>e.revision===baseline)
  if(group.length!==current.length||new Set(group.map(e=>e.id)).size!==current.length)return
  const pair=[...current,...group]
  if(pair.some(e=>!e.playable||e.errors.length))return
  const roster=digest(pair.map(e=>e.key).sort())
  return {candidate,baseline,roster,ids}
}

export function createStore(opts:Options){
  const {entries,mode}=opts
  const demo=mode==='演练'
  const home=join(opts.root,demo?'rehearsal':'formal')
  mkdirSync(home,{recursive:true})
  const pair=demo?rehearsalPair(entries):undefined
  const selectable=(rev:number)=>!!pair&&(rev===pair.candidate||rev===pair.baseline)
  if(opts.revision!==undefined&&!selectable(opts.revision))throw Error('指定修订不在本轮演练范围')
  let revision=opts.revision??pair?.candidate
  const registrations=new Map<string,Register>()
  const approved=entries.some(e=>e.submission)
  const index=join(home,approved?'selection-approved.json':'selection.json')
  let round:string|undefined
  type Selection={revision?:number;roster?:string;round?:string;batches:Record<string,string>}
  function selection():Selection{
    return {revision,roster:pair?.roster,round,batches:Object.fromEntries([...registrations].map(([key,r])=>[key,r.batch]))}
  }
  const conflicts=new Map<string,string>()
  const evidence=new Map(entries.map(e=>[e.key,digest([mode,e.key,e.playerHash,e.contentHash,e.observeHash,
    e.coverHash,e.author,e.independent,opts.gateHash,...(e.submission?[e.submission]:[])])]))
  function readAll(){
    const all:History[]=[]
    const files=new Set(readdirSync(home))
    for(const name of files){
      if(!name.endsWith('.registration.json'))continue
      const registration=load<Register>(join(home,name))
      const {batch,key,contentHash,playerHash}=registration
      if(name!==batch+'.registration.json'||!/^[-a-f0-9]{36}$/.test(batch)||typeof key!=='string')
        throw Error('批次索引损坏')
      const record=batch+'.decision.json'
      const receipt=batch+'.receipt.json'
      let review:Review|undefined
      if(files.has(record)){
        review=load<Review>(join(home,record))
        if(load<string>(join(home,receipt))!==digest(review))throw Error('决定回执不一致')
        files.delete(receipt)
        if(review.key!==key||review.mode!==mode||review.playerHash!==playerHash||review.contentHash!==contentHash||
           review.batch!==batch||review.seq!==1||registration.submissionHash!==
             (review.submission?review.proof:undefined))throw Error('决定与批次不一致')
        files.delete(record)
      }
      all.push({registration,review})
    }
    if([...files].some(f=>f.endsWith('.decision.json')||f.endsWith('.receipt.json')))throw Error('批次或决定不完整')
    return all
  }
  let warning:string|undefined
  try{
    const saved=readAll()
    const last=existsSync(index)?load<Selection>(index):undefined
    round=last?.round
    // A legacy cursor has no roster binding. Only reuse its registrations,
    // never promote its selected revision over a new production candidate.
    if(pair&&last?.roster===pair.roster){
      if(last.revision===undefined||!selectable(last.revision))throw Error('演练修订无效')
      revision=opts.revision??last.revision
    }
    if(last&&Object.entries(last.batches).some(([key,batch])=>!saved.some(h=>h.registration.batch===batch&&h.registration.key===key)))
      throw Error('缺少批次记录')
    // Keep the selected registration across temporary missing inputs.
    for(const {registration:r} of saved)if(!approved&&last?.batches[r.key]===r.batch)registrations.set(r.key,r)
    for(const e of entries){
      const prior=saved.filter(h=>h.registration.key===e.key)
      if(!e.playable||e.errors.length)continue
      if(prior.some(h=>h.registration.contentHash!==e.contentHash)){
        conflicts.set(e.key,'同修订内容发生变化，请登记新修订')
        continue
      }
      const submissionHash=e.submission?evidence.get(e.key):undefined
      const existing=prior.find(h=>h.registration.playerHash===e.playerHash&&h.registration.round===round&&
        h.registration.submissionHash===submissionHash)
      if(existing){registrations.set(e.key,existing.registration);continue}
      const registration={key:e.key,contentHash:e.contentHash,playerHash:e.playerHash,batch:randomUUID(),round,submissionHash}
      publish(join(home,registration.batch+'.registration.json'),registration)
      registrations.set(e.key,registration)
    }
    if(!last||digest(last)!==digest(selection()))publish(index,selection(),true)
  }catch{warning='记录库损坏或不可写，已停止写入。请核对备份后重启。'}

  function state():State{
    let saved:History[]=[]
    try{
      saved=readAll()
      if(digest(load(index))!==digest(selection()))warning='送验批次已变，请重启工作台'
    }catch{warning='记录库校验失败，已停止写入。请恢复备份后重启。'}
    const items:Item[]=entries.map(e=>{
      const problems=[...e.errors]
      const conflict=conflicts.get(e.key)
      if(conflict)problems.push(conflict)
      const group=pair?.ids.has(e.id) && ['current','history'].includes(e.group)
        ?(e.revision===revision?'current':'history'):e.group
      const registration=registrations.get(e.key)
      const batch=registration&&registration.contentHash===e.contentHash&&registration.playerHash===e.playerHash?registration.batch:''
      const proof=evidence.get(e.key)!
      const reviews=saved.flatMap(h=>h.registration.batch===batch&&h.review?[h.review]:[])
      const archived=saved.flatMap(h=>h.registration.key===e.key&&h.registration.batch!==batch&&h.review?[h.review]:[])
      const old=e.comparison
      const comparison=old&&{...old,reviews:saved.flatMap(({review:r})=>r&&r.submission?.id===old.id&&
        r.key===old.key&&r.siteHash===old.siteHash&&r.contentHash===old.contentHash&&r.playerHash===old.playerHash?[r]:[])}
      if(batch&&!saved.some(h=>h.registration.batch===batch))problems.push('送验登记已丢失')
      const blockers=[...problems]
      if(!demo||e.submission){
        for(const [label,list] of [['作者自检',e.author],['独立复验',e.independent]] as const){
          const last=list.at(-1)
          if(!last||last.result!=='通过'||last.expected!==last.actual||last.actual<=0)
            blockers.push((e.submission&&list===e.author?'集成复测':label)+'未完整通过')
        }
        if(!demo)blockers.push(...(opts.gates?.(e)??['缺少正式必验清单']))
      }
      if(warning)blockers.push(warning)
      const action=reviews.at(-1)?.action
      if(action==='签收'&&reviews.at(-1)?.proof!==proof)blockers.push('原决定的送验材料与当前不匹配')
      return {...e,group,proof,comparison,errors:problems,playable:e.playable&&!conflict,batch,reviews,archived,blockers,
        status:action==='退回'?'已退回':action==='签收'?(blockers.length?'不可核验':'已签收'):'待验收',
        readonly:!!warning||!!action||group!=='current'||!batch||!!problems.length}
    })
    const rehearsal=pair&&revision!==undefined?{candidate:pair.candidate,baseline:pair.baseline,selected:revision}:undefined
    return {entries:items,mode,siteHash:opts.siteHash,canShare:opts.canShare,warning,rehearsal}
  }
  function item(key:string){
    const row=state().entries.find(e=>e.key===key)
    if(!row)throw Error('未登记的版本')
    return row
  }
  function select(rev:number){
    if(!selectable(rev))throw Error('指定修订不在本轮演练范围')
    const before=state()
    if(before.warning)throw Error(before.warning)
    if(before.entries.some(e=>pair?.ids.has(e.id)&&['current','history'].includes(e.group)&&
      e.revision===rev&&(!e.batch||!e.playable||e.errors.length)))throw Error('演练修订不完整，请核对目录和批次')
    publish(index,{...selection(),revision:rev},true)
    revision=rev
    return state()
  }
  function fresh(){
    if(!demo||approved||state().warning)throw Error('当前模式不允许重开演练')
    const next=new Map(registrations),newRound=randomUUID()
    for(const [key,row] of registrations){
      const nextRow={...row,batch:randomUUID(),round:newRound}
      publish(join(home,nextRow.batch+'.registration.json'),nextRow)
      next.set(key,nextRow)
    }
    publish(index,{...selection(),round:newRound,batches:Object.fromEntries([...next].map(([key,r])=>[key,r.batch]))},true)
    round=newRound
    for(const [key,r] of next)registrations.set(key,r)
    return state()
  }
  function check(d:Decision){
    const row=item(d.key)
    if(row.batch!==d.batch||!row.batch)throw Error('送验批次已变，请刷新后重新核对')
    if(row.proof!==d.proof)throw Error('送验材料已变化，请刷新后重新核对')
    const previous=row.reviews.find(r=>r.requestId===d.requestId)
    if(previous){
      const {mode,seq,time,reports,contentHash,playerHash,siteHash,previous:prev,submission,...stored}=previous
      if(isDeepStrictEqual(stored,d))return
      throw Error('重复请求与原决定不一致')
    }
    if(row.readonly||d.expectedSeq!==row.reviews.length)throw Error('只读或已有决定，请刷新后核对')
    if(d.action==='签收'&&row.blockers.length)throw Error(row.blockers.join('、'))
    if(d.action==='签收'&&!demo){
      if(!d.h01||!isDeepStrictEqual(d.h01.checks,['目标理解','单指操作','反馈','视觉','难度'])||
         ![d.h01.style,d.h01.production].every(v=>typeof v==='string'&&v.trim()&&v.length<=4000))
        throw Error('请逐项核实 H01 并填写样板偏离及生产证据意见')
    }else if(d.h01!==undefined)throw Error('仅正式签收可写入 H01 意见')
    return row
  }
  async function decide(d:Decision){
    checkDecision(d)
    const first=check(d)
    if(!first)return state()
    await opts.verify(d.key,d.action==='签收')
    const row=check(d)
    if(!row)return state()
    const prior=state().entries.filter(e=>e.id===row.id&&e.revision<row.revision&&e.status==='已退回')
      .sort((a,b)=>b.revision-a.revision)[0]
    const review:Review={...d,time:new Date().toISOString(),seq:1,mode,reports:reports(row),submission:row.submission,
      previous:prior?.batch,contentHash:row.contentHash,playerHash:row.playerHash,siteHash:opts.siteHash}
    const receipt=join(home,row.batch+'.receipt.json')
    publish(receipt,digest(review))
    try{publish(join(home,row.batch+'.decision.json'),review)}
    catch(error){unlinkSync(receipt);throw error}
    return state()
  }
  // A recorded decision is immutable. Its evidence can disappear while the
  // server remains open, so audit the evidence again on read and on export.
  async function checkedState(current=state()){
    for(const row of current.entries){
      if(row.status!=='已签收')continue
      try{await opts.verify(row.key,true)}
      catch{
        row.blockers.push('原报告、运行包或相关证据已变化，请核对归档')
        row.status='不可核验'
      }
    }
    return current
  }
  function exportRecords(key:string,batch?:string){
    const rows=state().entries,row=rows.find(e=>e.key===key)
    if(warning)throw Error(warning)
    const old=rows.find(e=>e.comparison?.key===key)?.comparison
    const review=(row?[...row.reviews,...row.archived??[]]:old?.reviews??[]).find(r=>r.batch===(batch||row?.batch))
    if(!review)throw Error('该批次尚无决定可导出')
    return {schemaVersion:1,mode,exportedAt:new Date().toISOString(),...{record:review}}
  }
  async function checkedExport(key:string,batch?:string){
    const data=exportRecords(key,batch)
    const current=(await checkedState()).entries.find(e=>e.key===key&&e.batch===data.record.batch)
    return {...data,verification:current?.status??'历史决定，当前未复核',blockers:current?.blockers??[]}
  }
  return {state,checkedState,select,fresh,item,decide,exportRecords,checkedExport}
}
