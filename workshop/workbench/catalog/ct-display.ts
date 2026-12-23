import {lstatSync} from 'node:fs'
import {resolve,sep} from 'node:path'
import {checkSets,makeMatrix,validHash,type Planned} from '../../tools/approval'
import policy from '../../tools/review-policy.json'
import suites from '../../tools/suites.json'
import type {Entry,Item,State,TrackCount,TrackDisplay} from '../shared/types'
import type {ctSummary} from './ct-export'
import {file,json,sha} from './manifest'
import {shortWindow} from './short-window'

function requireValid(ok:unknown):asserts ok{
  if(!ok)throw Error('E_CT_SUMMARY 受控摘要格式、范围或候选身份不符')
}
function fields(data:object,names:string[]){
  requireValid(data&&typeof data==='object'&&!Array.isArray(data))
  checkSets(names,Object.keys(data))
}
function validCode(value:string){
  return typeof value==='string'&&/^E_[A-Z0-9_]{1,48}$/.test(value)
}
function checkCounts(data:TrackCount){
  fields(data,['expected','passed','failed','blocked','proof','code'])
  const {expected,passed,failed,blocked,code,proof}=data
  requireValid([expected,passed,failed,blocked].every(n=>Number.isSafeInteger(n)&&n>=0)&&
    expected>0&&passed+failed+blocked<=expected&&!!proof&&validHash(proof)&&
    (passed===expected?code==='':!!code&&validCode(code)))
}

function plan(entry:Entry){
  const {key,id,title,revision,seed,contentHash,coverHash}=entry
  const p=policy[key as keyof typeof policy]
  requireValid(p&&entry.playable&&!entry.errors.length&&validHash(contentHash))
  return makeMatrix([{key,id,revision,seed,label:title,content:contentHash,cover:coverHash,
    parent:null,delivery:'',extra:[],...p}])
}
type Summary=ReturnType<typeof ctSummary>
type Row=Summary['entries'][number]['rows'][number]
const tuple=({group,caseId,mode,seed}:Row|Planned,pass:number)=>JSON.stringify([group,caseId,mode,seed,pass])
function validate(data:Summary,entries:Entry[]){
  const optional=(['logic','environment'] as const).filter(field=>Object.hasOwn(data,field))
  fields(data,['schemaVersion','mode','planHash','buildHash','playerHash','observeHash','entries',...optional])
  for(const field of optional)checkCounts(data[field]!)
  const {planHash,buildHash,playerHash,observeHash}=data
  const ids=[planHash,buildHash,playerHash,observeHash]
  requireValid(data.schemaVersion===1&&data.mode==='ct-browser'&&Array.isArray(data.entries)&&
    ids.every(validHash)&&new Set(ids).size===ids.length)
  checkSets(suites.current,entries.map(e=>e.key))
  checkSets(suites.current,data.entries.map(e=>e.key))
  const proofs=new Set<string>()
  return new Map(entries.map(entry=>{
    const record=data.entries.find(e=>e.key===entry.key)!
    fields(record,['key','contentHash','rows'])
    requireValid(entry.contentHash===record.contentHash&&entry.playerHash===playerHash&&
      entry.observeHash===observeHash&&Array.isArray(record.rows))
    const jobs=plan(entry)
    const expected=jobs.flatMap(job=>[1,2,3].map(pass=>tuple(job,pass)))
    const browser:TrackCount={expected:expected.length,passed:0,failed:0,blocked:0}
    checkSets(expected,record.rows.map(row=>{
      fields(row,['group','caseId','mode','seed','pass','result','proof','code'])
      requireValid(validHash(row.proof)&&!proofs.has(row.proof)&&
        ['通过','失败','阻塞','未测'].includes(row.result)&&
        (row.result==='通过'?row.code==='':validCode(row.code)))
      proofs.add(row.proof)
      if(row.result==='通过')browser.passed++
      else{
        if(row.result==='失败')browser.failed++
        if(row.result==='阻塞')browser.blocked++
        if(!browser.code){
          browser.code=[row.code,row.group,row.caseId,row.mode,'seed',row.seed,'ABC'[row.pass-1]].join(' ')
          browser.proof=row.proof
        }
      }
      return tuple(row,row.pass)
    }))
    return [entry.key,{browser,jobs}]
  }))
}

// RT comes exclusively from the pre-existing checked catalog. An incomplete
// report stays visible below the panel, but earns no inferred passing cases.
function realtime(item:Item,jobs:Planned[]):Pick<TrackDisplay,'ordinary'|'precise'|'run'|'issue'>{
  const blank=(expected:number)=>({expected,passed:0,failed:0,blocked:0})
  const offsets=jobs.filter(j=>j.offset).length
  const ordinary:TrackCount=blank(jobs.length-offsets),precise:TrackCount=blank(offsets)
  const r=item.author.at(-1)
  if(!r)return {ordinary,precise,issue:'未提供本候选的实时运行'}
  const cases=r.cases??[]
  const rows=jobs.map(job=>cases.find(c=>c.name===job.group+' · '+job.caseId&&c.mode===job.mode&&
    c.viewport===job.viewport&&c.seed===job.seed))
  if(!r.proof||r.expected!==jobs.length||r.actual!==jobs.length||cases.length!==jobs.length||
    rows.some(c=>!c||!['通过','失败'].includes(c.result)))
    return {ordinary,precise,run:r.run,issue:'实时证据或计划不完整，请查看原报告'}
  rows.forEach((c,i)=>{
    const track=jobs[i].offset?precise:ordinary
    track.proof=r.proof
    if(c!.result==='通过')track.passed++
    else{
      const incomplete=jobs[i].kind==='author'&&shortWindow(c!)
      if(incomplete)track.blocked++
      else track.failed++
      if(!track.code){
        track.code=[c!.name,c!.mode,'seed',c!.seed,c!.detail].join(' ')
        if(incomplete)track.code+=' · 观察时间不足，技术受阻'
        track.image=c!.image
      }
    }
  })
  return {ordinary,precise,run:r.run,issue:r.result==='通过'?undefined:r.summary}
}

export function trackDisplay(entries:Entry[],path?:string,digest?:string){
  if(path===undefined&&digest===undefined)return (state:State)=>state
  requireValid(path&&digest&&validHash(digest))
  const location=resolve(path)
  for(const root of ['dist','dist-test','dist-desk'])
    requireValid(!location.toLowerCase().startsWith(resolve(root).toLowerCase()+sep))
  function verify(){
    requireValid(lstatSync(location).size<=1024*1024)
    const bytes=file(location)
    requireValid(sha(bytes)===digest)
    return bytes
  }
  const data:Summary=json(verify())
  const checked=validate(data,entries.filter(e=>e.group==='current'))
  const {buildHash,planHash,logic,environment}=data
  return (state:State):State=>{
    try{verify()}catch{
      return {...state,entries:state.entries.map(item=>checked.has(item.key)?
        {...item,trackWarning:'受控摘要缺失或已变化，请核对原件并重启'}:item)}
    }
    return {...state,entries:state.entries.map(item=>{
      const row=checked.get(item.key)
      if(!row||item.group!=='current'||item.status==='不可核验')return item
      return {...item,tracks:{digest,buildHash,planHash,logic,environment,browser:row.browser,
        ...realtime(item,row.jobs)}}
    })}
  }
}
