import {matches,type Detail} from '../capabilities/rules'
import type {Condition,Level,RuleObject} from '../engine/types'

// Only conjunctions can be split into unconditional obligations. Preserve the
// exact same leaf order when reading the rule engine's parallel detail tree.
function leaves(node:Condition):Condition[]{
  return node.type==='all'?node.children.flatMap(leaves):[node]
}
function checks(node:Detail):Detail[]{
  return node.type==='all'?node.children!.flatMap(checks):[node]
}

type Contribution='place'|'state'|'enter'|'clear'|'eliminate'|'stage'|'gate'
function contribution(node:Condition,n:number):Contribution{
  switch(node.type){
    case 'at': case 'angle': case 'row': return 'place'
    case 'compare': case 'predicate': return 'state'
    case 'countInZone': case 'eliminated': {
      // A quota such as 2 of 3 does not identify which two objects are owed.
      const allowed=Array.from({length:n+1},(_,i)=>i).filter(i=>matches(i,node))
      if(allowed.length===1){
        if(allowed[0]===n)return node.type==='eliminated'?'eliminate':'enter'
        if(allowed[0]===0&&node.type==='countInZone')return 'clear'
      }
      return 'stage'
    }
    case 'still': case 'targetsValid': case 'allReleased': return 'gate'
    default: return 'stage'
  }
}

function todo(node:Detail):string{
  switch(node.type){
    case 'all': return todo(node.children!.find(c=>!c.ok)!)
    case 'any': return node.children!.some(c=>c.type==='hold'&&c.children![0].ok)
      ?'保持当前状态…':'任选一个目标完成'
    case 'not': return '请避开禁止状态'
    case 'hold': return node.children![0].ok?'保持当前状态…':todo(node.children![0])
    case 'still': return '等待物体停稳'
    case 'allReleased': return '请松手'
    case 'countInZone': return '调整区内数量　当前 '+node.actual
    case 'eliminated': return '调整点中数量　当前 '+node.actual
    case 'stack': return '请叠稳物体'
    case 'row': return '请排成一行'
    case 'at': case 'angle': return '请调整摆放'
    default: return '请调整目标状态'
  }
}

export function placementGoals(level:Level){
  const root=level.winCondition
  const rules=leaves(root.type==='hold'?root.child:root).map(node=>{
    const ids='tag' in node ? level.objects.filter(o=>o.tags?.includes(node.tag)).map(o=>o.id)
      : 'target' in node ? [node.target] : []
    return {node,ids,kind:contribution(node,ids.length)}
  })
  const primary=rules.filter(r=>r.kind!=='gate')
  const kinds=new Set(rules.map(r=>r.kind).filter(k=>k!=='gate'))
  const ids=new Set(primary.flatMap(r=>r.ids))
  const total=kinds.has('stage')?0:ids.size
  const kind:Exclude<Contribution,'gate'>|'mixed'=!total?'stage':kinds.size===1?[...kinds][0]:'mixed'
  const clearance=kind==='clear'&&primary.length===1&&!level.scene.task&&!level.scene.title

  function read(detail:Detail|null,objects:readonly RuleObject[]=[]){
    const held=detail?.type==='release'
    const tree=held?detail.children![0]:detail
    if(!tree||tree.type==='invalid')return {count:0,held,pending:'目标无效或复位中',invalid:true}
    const group=tree.type==='hold'?tree.children![0]:tree
    const results=checks(group)
    const byId=new Map(objects.map(o=>[o.id,o]))
    const done=new Set(ids)
    let task='',gate='',wrong=false
    for(const [i,{node,ids,kind}] of rules.entries()){
      const result=results[i]
      if(kind==='gate'){
        if(node.type==='targetsValid'&&!result.ok)return {count:0,held,pending:'目标已失效',invalid:true}
        if(!result.ok)gate ||= todo(result)
        continue
      }
      if(!result.ok)task ||= todo(result)
      if(!total)continue
      for(const id of ids){
        const o=byId.get(id)
        let ok=result.ok
        if(node.type==='row')ok=!!result.aligned?.includes(id)
        if(node.type==='eliminated')ok=!!o&&!o.alive
        if(node.type==='countInZone'){
          ok=!!o&&(o.alive&&o.zones.includes(node.zone))===(kind==='enter')
          if(!ok&&kind==='enter'&&o?.zones.length)wrong=true
        }
        // Every requirement on a shared identity must pass, in any order.
        if(!ok)done.delete(id)
      }
    }
    const count=total?done.size:0
    const holding=!held&&group.ok&&tree.type==='hold'&&!tree.ok
    const pending=held?'请松手':holding?'保持当前状态…':group.ok?'等待确认':
      total&&count<total?(wrong?'请核对区域':''):task||gate
    return {count,held,holding,pending,invalid:false}
  }
  return {total,kind,clearance,read,count:(detail:Detail|null,objects?:RuleObject[])=>read(detail,objects).count}
}
