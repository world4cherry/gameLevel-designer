import {resolve} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {approvalRoot,loadApproval} from '../../tools/approval'
import {verifyReview} from '../../tools/handoff-approval'
import {registeredReceipts,registeredTask} from '../../tools/handoff-register'
import {keyParts,type HandoffProposal} from '../../tools/handoff.ts'
import {repairOrder} from '../../tools/kit-repair'
import {auditSubmission,checkAttempt} from './handoff'
import {file,json,manifest,sha,tree} from './manifest'
import type {Approved} from './approved'
import type {Entry,Report} from '../shared/types'

function requireMatch(ok:unknown,detail:string):asserts ok{
  if(!ok)throw Error('E_HANDOFF 工作台交件核对失败 · '+detail)
}

// Only the immutable, approved inbox copy can supply author evidence.
// Do not scan unrelated submissions or read paths from a producer's log.
export function attachProduction({id,a,root}:Approved,registry:string|undefined,entries:Entry[],
  images:Map<string,{path:string;hash:string}>){
  const {review,chain}=verifyReview(id)
  const checks=new Map<string,()=>void>()
  for(const [i,entry] of entries.entries()){
    const member=a.members[i],submitted=entry.submission!
    submitted.delivery=member.delivery
    entry.summary='尚未载入批准交件，请指定 --registry'
    if(!registry)continue
    const {proof,taskHash,kitHash,proposalHash,attempt,key,receivedAt}=review.receipts[i]
    checkAttempt(attempt)
    const archive=resolve(registry,'h10-inbox',proof)
    const dir=resolve(archive,'author')
    const intake=resolve(archive,'intake.json')
    const snapshot=file(intake)
    const checkBinding=()=>{
      const receipts=registeredReceipts(registry).filter(r=>r.proof===proof)
      requireMatch(same(receipts,[{proof,taskHash,kitHash,proposalHash,key,receivedAt}]),'登记回执')
      requireMatch(snapshot.equals(file(intake))&&manifest(tree(dir)).hash===proof,'接收副本或清单变化')
    }
    checkBinding()
    const task=registeredTask(registry,taskHash)
    requireMatch(task&&task.key===entry.key&&task.base.approval===review.decision.base&&
      (task.parent?.key??null)===member.parent,'任务与批准成员')
    let parentDir:string|undefined
    if(task.parent){
      const p=task.parent,{id,revision}=keyParts(p.key)
      // A retained member may have been repaired several approvals ago.
      const previous=chain.slice(1).find(approval=>!loadApproval(approval).members.some(m=>m.key===key))
      requireMatch(previous===p.approval&&loadApproval(previous).members.some(m=>m.key===p.key&&m.delivery===p.hash),
        '父批准号、父键或交付摘要')
      parentDir=resolve(approvalRoot(previous),'production/levels',id,String(revision))
    }
    const audit=auditSubmission(dir,task,kitHash,attempt,parentDir,resolve(root,'art-review/catalog'))
    requireMatch(audit.contentHash===member.delivery&&audit.proposalHash===proposalHash&&audit.proof===proof&&
      same(audit,json(snapshot)),'批准交件与自检')
    const proposal=file(resolve(dir,'selfcheck',attempt,'proposal.json'))
    requireMatch(sha(proposal)===proposalHash,'提案')
    const p:HandoffProposal=json(proposal)
    const {changes,parent,repair}=p
    submitted.handoff={proof,taskHash,proposalHash,attempt,changes,parent,order:repairOrder(task)??undefined,repair}
    entry.summary=changes
    const run=audit.run,reportHash=p.selfcheck.sha256
    const bytes=file(resolve(dir,run,'summary.json'))
    requireMatch(sha(bytes)===reportHash,'作者报告')
    const cases=json(bytes).cases.map((row:any,j:number)=>{
      const path=resolve(dir,run,'case-'+(j+1)+'.png'),image=sha(file(path))
      images.set(image,{path,hash:image})
      return {mode:row.mode,seed:row.seed,name:row.kind+' · '+row.caseId,result:row.result,image,
        viewport:row.mode==='mouse'?task.plan.mouse:task.plan.touch,detail:'作者全检 · '+attempt}
    })
    const summary='已核验交件与双输入自检 · '+attempt+
      (audit.failedChecks.length?' · 此前失败 '+audit.failedChecks.join('、'):'')
    const report:Report={run,result:'通过',proof,reportHash,summary,expected:audit.cases,actual:cases.length,cases}
    entry.selfchecks=[report]
    submitted.authors=[{run,result:report.result,proof,reportHash}]
    checks.set(key,checkBinding)
  }
  return checks
}
