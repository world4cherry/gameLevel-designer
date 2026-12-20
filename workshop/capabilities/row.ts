import type {Condition,RuleObject} from '../engine/types'
import {atMost} from './geometry'

export type Row = Extract<Condition,{type:'row'}>
export const upright=(rotation:number[],angle:number)=>rotation.every(v=>Math.abs(((v%360+540)%360)-180)<=angle)

// Count the longest valid run, never add up disconnected pairs. A lone book
// cannot define a row. Measure the whole run so drift cannot accumulate.
export function inspectRow(row:Row,objects:RuleObject[],widths:ReadonlyMap<string,number>){
  const valid=objects.filter(o=>o.alive&&o.enabled&&!o.resetting&&
    atMost(Math.abs(o.position[1]-row.centerY),.04)&&upright(o.rotation,row.angle))
    .sort((a,b)=>a.position[0]-b.position[0])
  let best:string[]=[]
  for(let i=0;i<valid.length-1;i++){
    let lo=valid[i].position[2],hi=lo
    for(let j=i+1;j<valid.length;j++){
      const left=valid[j-1],right=valid[j]
      const gap=right.position[0]-left.position[0]-(widths.get(left.id)!+widths.get(right.id)!)/2
      lo=Math.min(lo,right.position[2])
      hi=Math.max(hi,right.position[2])
      if(!(atMost(-gap,.015) && atMost(gap,row.maxGap) && atMost(hi-lo,row.tolerance)))break
      if(j-i+1>best.length)best=valid.slice(i,j+1).map(o=>o.id)
    }
  }
  return best
}
