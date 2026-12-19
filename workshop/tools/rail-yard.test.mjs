import {beforeAll,expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {candidate} from './m1-review.mjs'
import {simulate} from '../engine/world.ts'
import {validate} from '../contracts/validate.ts'

beforeAll(async()=>{await R.init()})
const {level}=candidate('L02',true)
const cars=level.objects.filter(o=>o.behaviors?.[0].rail)
const axes=cars.map(o=>o.physics.translations[0]?0:2)
const lanes=cars.map(o=>o.behaviors[0].rail)
const start=cars.map((o,i)=>Math.round((o.position[axes[i]]-lanes[i][0])/lanes[i][2]))
const last=lanes.map(([lo,hi,step])=>Math.round((hi-lo)/step))
const pose=(i,n)=>{
  const p=[...cars[i].position]
  p[axes[i]]=lanes[i][0]+n*lanes[i][2]
  return p
}
// Independent enumeration using only authored rectangles. Long slides count
// once. A car may not jump over even a single occupied intermediate cell.
function solve(initial){
  const queue=[[initial,[]]]
  const seen=new Set([initial.join(',')])
  for(let head=0;head<queue.length;head++){
    const [positions,path]=queue[head]
    const p=positions.map((n,i)=>pose(i,n))
    if(cars.every((o,i)=>!o.tags.includes('obstacle')||
      Math.abs(p[i][2])>(o.size[2]+level.zones[0].size[2])/2))return path
    for(let i=0;i<cars.length;i++)for(const dir of [-1,1]){
      for(let n=positions[i]+dir;n>=0&&n<=last[i];n+=dir){
        const dest=pose(i,n)
        if(cars.some((o,j)=>i!==j&&[0,2].every(a=>Math.abs(dest[a]-p[j][a])<(o.size[a]+cars[i].size[a])/2)))break
        const copy=[...positions]
        copy[i]=n
        const key=copy.join(',')
        if(!seen.has(key)){
          seen.add(key)
          queue.push([copy,[...path,[i,n]]])
        }
      }
    }
  }
  throw Error('no solution')
}
const shortest=solve(start)
it('requires ten slides, including a change of direction and a temporary move',()=>{
  expect(shortest).toHaveLength(10)
  expect(shortest.some(([i,n],j)=>n===start[i]&&shortest.slice(0,j).some(([k])=>k===i))).toBe(true)
  const misleading=[...start]
  misleading[0]=0
  expect(solve(misleading).length+1).toBeGreaterThan(10)
})
const run=fn=>{
  const sim=simulate(level)
  function slide(i,n,cancel=false){
    const o=sim.items.find(o=>o.s.id===cars[i].id)
    expect(sim.grab(o)).toBe(true)
    sim.move(o,pose(i,n))
    sim.step()
    sim.release(o,cancel)
    sim.step()
    return sim.snapshot().objects.find(s=>s.id===o.s.id).position
  }
  try{fn(sim,slide)}finally{sim.dispose()}
}
it('solves the actual collider layout and waits for half a second before settlement',()=>run((sim,slide)=>{
  for(const [i,n] of shortest){
    const p=slide(i,n)
    expect(p[axes[i]]).toBeCloseTo(pose(i,n)[axes[i]],4)
    expect(sim.hold.events).toBe(0)
  }
  expect(sim.moves).toBe(10)
  expect(sim.count).toBe(0)
  for(let i=0;i<28;i++)sim.step()
  expect(sim.hold.events).toBe(0)
  sim.step()
  expect(sim.hold.events).toBe(1)
  expect(sim.undoRail()).toBe(false)
}))
it('stops a long drag at a blocker and handles cancellation and undo',()=>run((sim,slide)=>{
  expect(sim.undoRail()).toBe(false)
  expect(slide(1,-100)[2]).toBeCloseTo(cars[1].position[2],4)
  expect(slide(0,0,true)[2]).toBeCloseTo(cars[0].position[2],4)
  expect(sim.moves).toBe(0)
  slide(0,0)
  expect(sim.count).toBe(2)
  expect(sim.undoRail()).toBe(true)
  sim.step()
  expect(sim.count).toBe(3)
  expect(sim.moves).toBe(0)
  expect(sim.snapshot().objects.find(o=>o.id===cars[0].id).position[2]).toBeCloseTo(cars[0].position[2],4)
}))
it('rejects off-grid starts and unconstrained axes',()=>{
  const bad=structuredClone(level)
  bad.objects[0].position[2]+=.1
  expect(()=>validate('Level',bad)).toThrow(/E_RANGE/)
  bad.objects[0].physics.translations=[true,false,true]
  expect(()=>validate('Level',bad)).toThrow(/E_CONFLICT/)
})
it('undoing the last slide before settlement cancels the timer; replay starts again from zero',()=>run((sim,slide)=>{
  for(const [i,n] of shortest)slide(i,n)
  for(let j=0;j<28;j++)sim.step()
  expect(sim.hold.elapsed).toBe(29)
  expect(sim.undoRail()).toBe(true)
  expect(sim.hold.elapsed).toBe(0)
  expect(sim.count).toBe(1)
  expect(sim.snapshot().inZone).toBe(sim.count)
  sim.step()
  slide(...shortest.at(-1))
  expect(sim.hold.elapsed).toBe(1)
  for(let j=0;j<29;j++)sim.step()
  expect(sim.hold.events).toBe(1)
}))
it('does not count moves without travel and can undo a whole route back to spawn',()=>run((sim,slide)=>{
  for(const [i,n] of shortest)slide(i,n)
  for(let j=0;j<shortest.length;j++)expect(sim.undoRail()).toBe(true)
  expect(sim.moves).toBe(0)
  expect(sim.undoRail()).toBe(false)
  sim.step()
  for(const o of cars){
    const p=sim.snapshot().objects.find(s=>s.id===o.id).position
    p.forEach((v,i)=>expect(v).toBeCloseTo(o.position[i],5))
  }
}))
