// An approval ID is supplied by the integrator. A proposal or a run cannot
// select its own denominator. All archived inputs are relocatable.
import {resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {file,json,manifest,sha,tree} from '../workbench/catalog/manifest'

export const digest=(v:unknown)=>sha(JSON.stringify(v))
export const validKey=(key:string)=>typeof key==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}@[1-9]\d{0,9}$/.test(key)
export const validHash=(id:string)=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)
export type Member={key:string,revision:number,id:string,label:string,parent:string|null,seed:number,
  random:boolean,negative:string[],extra:string[],delivery:string,content:string,cover:string}
export type Planned={key:string,group:string,caseId:string,kind:'author'|'solution',mode:string,viewport:string,
  seed:number,repeat:number,offset:number}
export type Approval={
  schemaVersion:1,source:{commit:string,dirty:boolean,tools:string,lock:string,capabilities:string},
  dataRef:string,previous:string|null,defaultKey:string,members:Member[],
  playerHash:string,observeHash:string,navigationHash:string,rangeHash:string,
  matrix:Planned[],matrixHash:string
}
export function makeMatrix(members:Member[]){
  const matrix:Planned[]=[]
  for(const m of members){
    const add=(group:string,mode:string,caseId:string,kind:Planned['kind'],repeat=1,seed=m.seed,offset=0)=>
      matrix.push({key:m.key,group,caseId,kind,mode,viewport:mode==='touch'?'390x844':'1280x720',seed,repeat,offset})
    for(const mode of ['mouse','touch'])for(const id of [...m.negative,...m.extra])add('negative',mode,id,'author')
    for(let i=1;i<=3;i++)for(const mode of ['mouse','touch'])
      add('normal-'+i,mode,'solve','solution',i,m.random?41+i:m.seed)
    add('offset','touch','solve','solution',1,m.seed,4)
  }
  return matrix
}
export function checkSets(expected:string[],actual:string[]){
  if(!expected.length||new Set(expected).size!==expected.length||new Set(actual).size!==actual.length||
    !isDeepStrictEqual([...expected].sort(),[...actual].sort()))throw Error('E_COVERAGE 重复、缺失或错配用例')
}
export function approvalRoot(id:string){
  if(!validHash(id))throw Error('E_APPROVAL /id')
  return resolve('evidence/approved',id)
}
export function loadApproval(id:string){
  const root=approvalRoot(id), bytes=tree(root)
  if(manifest(bytes).hash!==id)throw Error('E_HASH /approved')
  const a:Approval=json(bytes.get('approval.json')!)
  const matrix=makeMatrix(a.members)
  if(a.schemaVersion!==1||!matrix.length||!isDeepStrictEqual(a.matrix,matrix)||a.matrixHash!==digest(matrix)||
    a.navigationHash!==sha(bytes.get('site/navigation.json')!))throw Error('E_MATRIX /approved')
  return a
}
export function jobStamp(run:string,index:number,job:{id:string,rev:string,group:string,args:string[]}){
  return digest([run,index,job.id,job.rev,job.group,job.args])
}
export function matchRun(id:string,a:Approval,plan:any,run:string){
  if(!isDeepStrictEqual(plan.approval,runBinding(id,a,run)))
    throw Error('E_BINDING 核验失败，范围、运行号、双包或计划来源不符')
}
export function runBinding(id:string,a:Approval,run:string){
  return {id,run,range:a.rangeHash,matrix:a.matrixHash,player:a.playerHash,
    observe:a.observeHash,source:a.source,content:a.members.map(m=>m.delivery)}
}

// QA publishes opaque references only. Commit the QA plan BEFORE reading results.
export type Seal={approval:string,planHash:string,privateKeys:string[],created:string}
export type Receipt={qaRun:string,approval:string,planHash:string,run:string,indexHash:string,
  checks:{token:string,result:string}[],extra:{token:string,result:string}[]}
export function requiredMatrix(a:Approval){
  return a.matrix.filter(item=>item.kind==='solution'||a.members.find(m=>m.key===item.key)!.negative.includes(item.caseId))
}
export function receiptKeys(a:Approval){
  return requiredMatrix(a).map(item=>digest([a.rangeHash,a.matrixHash,item]))
}
export function checkReceipt(id:string,a:Approval,seal:Seal,receipt:Receipt,run:string,indexHash:string,allowFailure=false){
  const stamp=/^suite-(\d{13})-/.exec(run)
  if(stamp&&Date.parse(seal.created)>Number(stamp[1]))throw Error('E_RECEIPT 封存时间晚于开跑')
  if(!/^[a-zA-Z0-9_.-]{1,128}$/.test(receipt.qaRun)||typeof receipt.qaRun!=='string'||receipt.qaRun===run)
    throw Error('E_RECEIPT 独立运行标识无效')
  if(!validHash(seal.planHash)||!validHash(indexHash)||!Number.isFinite(Date.parse(seal.created))||
    seal.approval!==id||receipt.approval!==id||receipt.planHash!==seal.planHash||
    receipt.run!==run||receipt.indexHash!==indexHash)throw Error('E_RECEIPT 独立回执与本次运行不符')
  const keys=receiptKeys(a)
  checkSets(keys,receipt.checks.map(c=>c.token))
  if(!Array.isArray(seal.privateKeys)||!Array.isArray(receipt.extra))throw Error('E_RECEIPT /extra')
  if(seal.privateKeys.length||receipt.extra.length){
    if(seal.privateKeys.some(k=>!validHash(k)||keys.includes(k)))throw Error('E_RECEIPT /privateKeys')
    checkSets(seal.privateKeys,receipt.extra.map(c=>c.token))
  }
  if([...receipt.checks,...receipt.extra].some(c=>c.result!=='通过'&&(!allowFailure||c.result!=='失败')))throw Error('E_RECEIPT 独立复验未通过')
}
export function toolFiles(){
  const files=new Map<string,Buffer>()
  for(const part of ['contracts','capabilities','engine','player','tools','workbench']){
    for(const [n,data] of tree(part))if(!n.includes('node_modules/')&&!/\.(md|test\.[cm]?[jt]sx?)$/i.test(n))
      files.set(part+'/'+n,data)
  }
  for(const name of ['index.html','package.json','tsconfig.json'])files.set(name,file(name))
  return files
}
export function checkLive(a:Approval){
  if(manifest(toolFiles()).hash!==a.source.tools)throw Error('E_HASH 已审工具版本已变化')
  if(manifest(tree('dist')).hash!==a.playerHash||manifest(tree('dist-test')).hash!==a.observeHash||
    sha(file('package-lock.json'))!==a.source.lock||sha(file('contracts/registry.json'))!==a.source.capabilities)
    throw Error('E_HASH 批准的播放器、目录或依赖已变化')
}
