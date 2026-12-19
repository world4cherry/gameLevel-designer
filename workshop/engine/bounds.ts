import type {XYZ} from './types'
import schema from '../contracts/Level.schema.json'

// Lifting toward an oblique camera must not turn an in-bounds press into an escape.
export function liftWithinBounds(position:XYZ,direction:XYZ,height:number) {
  for(const i of [0,2]){
    const {minimum,maximum}=schema.definitions.playArea.items[i]
    const d=direction[i]
    if(d) height=Math.min(height,((d>0?maximum:minimum)-position[i])/d)
  }
  return Math.max(0,height)
}

/** Gameplay bounds apply to targets, not to decorative scenery outside the play area. */
export function outside(position:XYZ) {
  return schema.definitions.playArea.items.some(({minimum, maximum},i) =>
    !(minimum<=position[i] && position[i]<=maximum))
}

// For vertical carries only. A small overshoot should slide along an edge
// at the current height. A deliberate escape still goes through resetOutside.
export function carryWithinBounds(target:XYZ):XYZ {
  const result:XYZ=[...target]
  for(const i of [0,2]){
    const {minimum,maximum}=schema.definitions.playArea.items[i]
    if(target[i]<minimum-.1 || target[i]>maximum+.1)return target
    result[i]=Math.max(minimum,Math.min(maximum,target[i]))
  }
  return result
}

// A loose object can roll into the original spawn while its owner is away.
// Keep the authored height first, visiting nearby alternatives in radial order.
export function recoveryPoint(home:XYZ,free:(p:XYZ)=>boolean):XYZ {
  if(free(home))return home
  const [x,y,z]=home
  const area=schema.definitions.playArea.items
  const span=(i:number)=>area[i].maximum-area[i].minimum
  const diagonal=Math.hypot(span(0),span(2))
  for(let r=.25;r<=diagonal;r+=.25){
    const n=4*Math.ceil(2*Math.PI*r)
    for(let i=0;i<n;i++){
      const angle=i*2*Math.PI/n
      const candidate:XYZ=[x+r*Math.cos(angle),y,z+r*Math.sin(angle)]
      if(!outside(candidate)&&free(candidate))return candidate
    }
  }
  // A fully covered surface can only accept a new body from above.
  for(let h=y+.25;h<=area[1].maximum;h+=.25)if(free([x,h,z]))return [x,h,z]
  throw Error('复位区没有可用空间')
}
