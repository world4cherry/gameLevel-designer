import {basename,resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {requiredMatrix,receiptKeys,approvalRoot,loadApproval,checkReceipt,digest,validKey,type Receipt,type Seal} from '../../tools/approval'
import {file,json,sha} from './manifest'
import type {Entry,Report} from '../shared/types'

export interface ApprovedOptions {
  approved?:string
  registry?:string
  author?:string
  compare?:string
  seal?:string
  reissue?:string
  reason?:string
}
export function approvedScope({approved:id,seal,reissue,reason,author,compare,registry}:ApprovedOptions,runs:string[],qa:string[],drafts:string[]){
  if(id===undefined){
    if([seal,reissue,reason,author,compare,registry].some(v=>v!==undefined))throw Error('E_ARGS 需要 --approved')
    return
  }
  if(author!==undefined&&!author.trim()||compare===id)throw Error('E_ARGS 请指定有效作者目录及不同的对照快照')
  if(drafts.length||qa.length>1||new Set(runs.map(p=>p.replaceAll('\\','/'))).size!==runs.length)
    throw Error('E_ARGS 已审范围禁止草稿、重复运行或多份独立回执')
  if((reissue!==undefined||reason!==undefined)&&(!reissue||!/^audit-[\w-]+$/.test(reissue)||
    !reason?.trim()||reason.length>1000||!runs.length))throw Error('E_ARGS 报告重出需 --run、--reissue audit-… 和 --reason')
  const a=loadApproval(id),root=approvalRoot(id)
  if(a.dataRef.startsWith('H10-')?author!==undefined||registry!==undefined&&!registry.trim():registry!==undefined)
    throw Error('E_ARGS H10 仅接受 --registry，旧版作者自检使用 --author')
  const keys=a.members.map(m=>m.key)
  if(!keys.includes(a.defaultKey)||new Set(a.members.map(m=>m.id)).size!==keys.length||
    a.members.some(m=>!validKey(m.key)||m.key!==m.id+'@'+m.revision))throw Error('E_SCOPE 已审成员或默认关异常')
  const nav=json(file(resolve(root,'site/navigation.json')))
  if(!isDeepStrictEqual(nav,{schemaVersion:1,defaultKey:a.defaultKey,
    entries:a.members.map(({id,revision,label})=>({id,revision,label}))}))throw Error('E_SCOPE 导航与批准范围不符')
  return {id,a,root,keys,reissue:reissue&&reason?{folder:reissue,reason}:undefined}
}
export type Approved=NonNullable<ReturnType<typeof approvedScope>>

export function chronologicalRuns(runs:string[]){
  if(runs.length<2)return runs
  const stamps=runs.map(path=>/^evidence[\\/]suite-(\d{13})-[\w-]+$/.exec(path)?.[1])
  if(stamps.includes(undefined)||new Set(stamps).size!==stamps.length)
    throw Error('E_RUN 无法确定运行先后，请核对套件运行时间')
  return runs.map((path,i)=>({path,time:Number(stamps[i])})).sort((a,b)=>a.time-b.time).map(r=>r.path)
}

// The public seal deliberately contains no association between private tokens
// and levels. Report these counts once per batch, never as per-level credit.
export function attachReceipt({id,a,reissue}:Approved,entries:Entry[],path?:string,sealPath?:string,receiptPath?:string){
  const checks:(()=>void)[]=[]
  const read=(name:string)=>{
    const bytes=file(name),hash=sha(bytes)
    checks.push(()=>{if(sha(file(name))!==hash)throw Error('核验失败，独立回执、封存或运行索引变动')})
    return {bytes,hash}
  }
  let sealHash:string|undefined,receiptHash:string|undefined,proof:string|undefined,qaRun:string|undefined
  let summary='缺少匹配的完整运行、公开封存或独立回执'
  let extra=0,extraFailed=0
  const failed=new Set<string>()
  const run=path?basename(path):'独立复验'
  if(path&&sealPath&&receiptPath){
    try{
      const s=read(sealPath),r=read(receiptPath),index=read(resolve(path,'index.json'))
      sealHash=s.hash
      receiptHash=r.hash
      const seal:Seal=json(s.bytes),receipt:Receipt&{reportHash?:string}=json(r.bytes)
      checkReceipt(id,a,seal,receipt,run,index.hash,true)
      if(entries.some(e=>{
        const report=e.author.at(-1)
        return report?.run!==run||report.proof!==index.hash||
          ((reissue||receipt.reportHash!==undefined)&&receipt.reportHash!==report.reportHash)
      }))throw Error('E_BINDING')
      extra=receipt.extra.length
      extraFailed=receipt.extra.filter(c=>c.result==='失败').length
      for(const c of receipt.checks)if(c.result==='失败')failed.add(c.token)
      proof=digest([sealHash,receiptHash])
      qaRun=receipt.qaRun
      summary='逐局脱敏键与封存计划一致 · '+seal.planHash
    }catch{summary='独立回执未通过核验，请核对封存、运行、报告及完整用例集合'}
  }
  const matrix=requiredMatrix(a),keys=receiptKeys(a)
  for(const e of entries){
    const selected=keys.filter((_,i)=>matrix[i].key===e.key)
    const expected=selected.length,count=selected.filter(k=>failed.has(k)).length
    const result=!proof?'阻塞':count||extraFailed?'失败':failed.size?'阻塞':'通过'
    const failure=proof&&(failed.size||extraFailed)?' · 本关失败 '+count+' 局，全批必测失败 '+failed.size+' 局，加测失败 '+extraFailed+' 局':''
    const report:Report={run,expected,actual:proof?expected:0,result,summary:summary+failure,proof}
    if(proof)report.extras=[{label:'QA 加测（全批）',expected:extra,actual:extra}]
    e.independent.push(report)
    e.qaRun=qaRun
    e.submission={id,source:a.source.commit,dataRef:a.dataRef,range:a.rangeHash,matrix:a.matrixHash,
      observe:a.observeHash,defaultKey:a.defaultKey,seal:sealHash,receipt:receiptHash,
      runs:e.author.map(({run,proof,reportHash,reissue,result})=>({run,proof,reportHash,reissue,result}))}
  }
  return ()=>checks.forEach(check=>check())
}
