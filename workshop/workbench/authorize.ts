// Integration side only. A public order is written independently of the
// original text. Neither the record nor a spread of it enters the author kit.
import {pathToFileURL} from 'node:url'
import {file,json} from './catalog/manifest'
import {readRecorded} from './records/store'
import {loadApproval} from '../tools/approval'
import {verifyReview} from '../tools/handoff-approval'
import type {ParentProof} from '../tools/handoff'
import {readRepairOrder} from '../tools/kit-repair'

export function authorizeReturn(home:string,approval:string,key:string,batch:string,event:string,
                                publicOrder:unknown,task?:Pick<import('../tools/handoff').HandoffTask,'base'|'plan'>):ParentProof{
  const original=readRecorded(home,'演练',batch)
  const a=loadApproval(approval)
  const m=a.members.find(row=>row.key===key)
  const {review}=verifyReview(approval)
  if(task&&(review.decision.base!==task.base.approval||
     JSON.stringify(m?.negative)!==JSON.stringify(task.plan.negative)))
    throw Error('E_RETURN /base 请沿用授权基座与原反例计划')
  const source=review.receipts.find(row=>row.key===key)
  if(!m||!source||source.contentHash!==m.delivery||original.action!=='退回'||
     original.submission?.id!==approval||original.submission.delivery!==m.delivery||
     original.submission.handoff?.proof!==source.proof||original.contentHash!==m.content||original.playerHash!==a.playerHash||
     original.key!==key||original.batch!==batch||original.requestId!==event)
    throw Error('E_RETURN /parent 请核对原退回事件与批准版本')
  const order=readRepairOrder(publicOrder,{seed:m.seed,plan:{
    mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932'],negative:m.negative}})
  const instruction=JSON.stringify(order)
  if(/(?:https?:|file:|[a-z]:[\\/]|[\\/](?:private|users|home|decisions)[\\/]|[\w.+-]+@[\w.-]+\.\w+)/i.test(instruction))
    throw Error('E_RETURN /public 请移除链接、私有路径和联系信息')
  return {key,hash:m.delivery,approval,batch,event,instruction}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [home,approval,key,batch,event,order,confirmation,...extra]=process.argv.slice(2)
  if(extra.length||confirmation!=='--confirm-redacted'||!order)
    throw Error('需要演练库、批准号、关卡键、批次、退回事件、公开意见 JSON 及 --confirm-redacted')
  console.log(JSON.stringify(authorizeReturn(home,approval,key,batch,event,json(file(order))),null,2))
}
