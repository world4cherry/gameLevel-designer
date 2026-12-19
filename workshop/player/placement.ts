import type {Detail} from '../capabilities/rules'
import type {Level} from '../engine/types'

// Count the same positional objectives that the rule engine evaluated after
// the physics step. Release, stability and hold time are gates for settlement.
export function placementGoals(level:Level){
  const root=level.winCondition
  const group=root.type==='hold'?root.child:root
  const rules=group.type==='all'?group.children:[]
  const anchors=new Set(rules.flatMap(c=>c.type==='at'?[c.target]:[]))
  const rows=rules.flatMap(c=>c.type==='row'?[c.tag]:[])
  const members=level.objects.filter(o=>o.tags?.some(t=>rows.includes(t))).map(o=>o.id)
  const ids=new Set([...anchors,...members])
  return {
    total:ids.size,
    count(detail:Detail|null){
      if(detail?.type==='release')detail=detail.children?.[0]??null
      const checks=(root.type==='hold'?detail?.children?.[0]:detail)?.children
      if(!checks)return 0
      const placed=new Set<string>()
      for(const c of checks){
        if(c.type==='at'&&c.ok)placed.add(c.target!)
        if(c.type==='row')for(const id of c.aligned??[])placed.add(id)
      }
      for(const c of checks)if(c.target&&!c.ok)placed.delete(c.target)
      return placed.size
    }
  }
}
