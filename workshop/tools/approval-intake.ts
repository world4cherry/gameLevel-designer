// Approval consumes the sealed inbox snapshot, never the author's current
// working directory. Historical authorizations are evaluated at receipt time.
import {existsSync,lstatSync,readdirSync,realpathSync} from 'node:fs'
import {isAbsolute,relative,resolve,sep} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {auditSubmission,checkAttempt} from '../workbench/catalog/handoff'
import {file,json,manifest,sha,tree} from '../workbench/catalog/manifest'
import {approvalRoot,loadApproval,validHash,type Approval} from './approval'
import {measureInstallation} from './batch-budget'
import {registeredReceipts} from './handoff-register'
import {keyParts,taskHash,verifyParent,type HandoffTask} from './handoff.ts'
import {verifyDelivery} from './production'

function check(ok:unknown,field:string):asserts ok{
  if(!ok)throw Error('E_INTAKE /'+field)
}
function separate(a:string,b:string){
  const part=relative(a,b)
  return isAbsolute(part)||part==='..'||part.startsWith('..'+sep)
}

// tree() rejects redirected names. Also reject hard links, which could
// otherwise leave a live alias to an ostensibly immutable snapshot.
function checkFiles(dir:string){
  check(realpathSync(dir)===dir&&lstatSync(dir).isDirectory(),'directory')
  for(const item of readdirSync(dir,{withFileTypes:true})){
    const path=resolve(dir,item.name)
    if(item.isDirectory())checkFiles(path)
    else check(item.isFile()&&lstatSync(path).nlink===1,'file/'+item.name)
  }
}

function checkKit(kit:string,task:HandoffTask,baseId:string,base:Approval){
  const {commit,dirty}=base.source
  check(task.base.approval===baseId&&same(task.base.origin,{commit,dirty})&&
    same(task.base.players,{release:base.playerHash,observe:base.observeHash}),'base')
  check(same(json(file(resolve(kit,'public/origin.json'))),task.base.origin)&&
    sha(file(resolve(kit,'contracts/registry.json')))===base.source.capabilities,'kit/origin')
  for(const [dir,expected] of [['dist',base.playerHash],['dist-test',base.observeHash]] as const){
    const actual=manifest(tree(resolve(kit,dir)))
    check(actual.hash===expected&&actual.tsv===file(resolve(kit,dir+'.tsv')).toString(),'kit/'+dir)
  }
}

function approvedParent(kit:string,task:HandoffTask,catalog:string){
  const p=task.parent
  if(!p){
    check(!existsSync(resolve(kit,'parent')),'parent/unexpected')
    return undefined
  }
  const {id,revision}=keyParts(p.key)
  const prior=loadApproval(p.approval)
  const members=prior.members.filter(m=>m.id.toLowerCase()===id.toLowerCase())
  const m=members[0]
  check(members.length===1&&m.id===id&&m.key===p.key&&m.revision===revision&&m.delivery===p.hash,'parent/approval')
  const root=approvalRoot(p.approval)
  const dir=resolve(root,'production/levels',id,String(revision))
  const original=verifyParent(task,dir,resolve(root,'art-review/catalog'))
  const copy=verifyParent(task,resolve(kit,'parent/levels',id,String(revision)),catalog)
  check(original&&copy&&original.info.seed===m.seed&&same(original.data,copy.data)&&
    same(original.models,copy.models),'parent/copy')
  return dir
}

export function readIntake(registry:string,proof:string,kit:string,baseId:string){
  check(validHash(proof)&&validHash(baseId),'identity')
  check(separate(registry,kit)&&separate(kit,registry),'overlap')
  const matches=registeredReceipts(registry).filter(r=>r.proof===proof)
  check(matches.length===1,'receipt')
  const {key,kitHash,proposalHash,receivedAt,taskHash:issued}=matches[0]
  kit=resolve(kit)
  checkFiles(kit)
  const installation=measureInstallation(kit,kitHash)
  const task=installation.task
  check(task&&taskHash(task)===issued&&task.key===key,'task')
  const received=Date.parse(receivedAt)
  check(Number.isFinite(received)&&new Date(received).toISOString()===receivedAt&&
    received>=Date.parse(task.issuedAt)&&received<Date.parse(task.expiresAt),'receipt/time')
  checkKit(kit,task,baseId,loadApproval(baseId))
  const catalog=resolve(kit,'catalog')
  const parent=approvedParent(kit,task,catalog)
  const archive=resolve(registry,'h10-inbox',proof),author=resolve(archive,'author')
  checkFiles(archive)
  check(same(readdirSync(archive).sort(),['author','intake.json']),'archive')
  const stored=json(file(resolve(archive,'intake.json')))
  checkAttempt(stored.attempt)
  const audit=auditSubmission(author,task,kitHash,stored.attempt,parent,catalog)
  check(same(stored,audit)&&audit.proof===proof&&audit.proposalHash===proposalHash,'snapshot')
  const {attempt,contentHash}=audit
  const result=json(file(resolve(author,'selfcheck',attempt,'result.json')))
  check(Date.parse(result.finished)<=received,'receipt/order')
  const {id,revision}=keyParts(key)
  const doc=verifyDelivery(resolve(author,'data/levels',id,String(revision)),{
    catalog,budget:task.budget,installationBytes:installation.bytes
  })
  check(doc.info.hash===contentHash&&doc.info.seed===task.seed,'delivery')
  return {task,kitHash,proposalHash,contentHash,attempt,receivedAt,doc,installation:installation.bytes}
}
