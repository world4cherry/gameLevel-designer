// Deterministic development checks on the generated experience drafts.
import assert from 'node:assert/strict'
import {beforeAll,it} from 'vitest'
import {candidate} from './m1-review.mjs'
import {readFileSync} from 'node:fs'
import {Vector3} from 'three'
import R from '@dimforge/rapier3d-compat'
import {simulate} from '../engine/world.ts'
import {placementGoals} from '../player/placement.ts'
import {RuleEngine} from '../capabilities/rules.ts'
import {validate} from '../contracts/validate.ts'

beforeAll(async()=>{await R.init()})
const read=path=>JSON.parse(readFileSync(path,'utf8'))
const draft=id=>candidate(id).level
const step=(sim,n)=>{for(let i=0;i<n;i++)sim.step()}
const find=(sim,id)=>sim.items.find(o=>o.s.id===id)
it('keeps each draft navigation self-contained and isolates the yard variant',()=>{
  for(const id of ['L01','L02','L03']){
    const old=candidate(id),current=candidate(id,true)
    assert.equal(old.level.revision,5)
    assert.equal(current.level.revision,6)
    for(const {level,art} of [old,current]){
      assert.deepEqual(art.navigation.map(n=>n.id),['L01','L02','L03'])
      assert(art.navigation.every(n=>n.revision===level.revision))
    }
    if(id!=='L02'){
      assert.deepEqual({...old.level,revision:6},current.level)
      assert.deepEqual({...old.art,navigation:current.art.navigation},current.art)
    }
  }
})
function check(level,fn){
  validate('Level',level)
  const sim=simulate(level)
  try{fn(sim)}finally{sim.dispose()}
}

// Same low horizontal drive from in front of the holder, no lift or snap.
it.each([4,5])('low horizontal pencil vs holder, revision %s',v=>{
  const level=v===4?read('../production/levels/L01/4/level.json'):draft('L01')
  const pen=level.objects.find(o=>o.id==='pen-gold')
  pen.position=[2.75,.11,-.5]
  pen.rotation=[0,0,90]
  check(level,sim=>{
    step(sim,35)
    const item=find(sim,pen.id)
    const point=new Vector3().copy(item.body.translation())
    assert(sim.beginPush(item,point))
    let min=Infinity
    for(let i=1;i<=115;i++){
      sim.push(item,point.clone().add(new Vector3(0,0,-Math.min(1.66,i*.022))))
      sim.step()
      min=Math.min(min,item.body.translation().z)
    }
    sim.release(item)
    assert(!item.locked)
    console.log('low horizontal pencil, min Z',v,min)
    assert(v===4?min < -1.8:min > -1.51)
  })
})

// A real point drive of an upright cup onto its mat must advance progress
// without locking. Moving it away must also revoke that credit.
const level=draft('L01')
it('will not insert from the side when a pen has been lowered to anchor height',()=>check(level,sim=>{
  const pen=find(sim,'pen-gold')
  step(sim,30)
  assert(sim.grab(pen))
  sim.move(pen,pen.start)
  step(sim,3)
  sim.move(pen,[2.5,1.06,-1],undefined,1.06)
  step(sim,4)
  assert(!sim.canPlace(pen))
  sim.release(pen)
  assert(!pen.locked)
}))
const goals=placementGoals(level)
it.each([
  [[45,90,-45],1], // Same upright pose as [0,90,0] in XYZ Euler coordinates.
  [[9,90,9],0],    // Component angles pass separately but combine to 18 degrees.
  [[0,179,0],1],[[180,0,0],0],[[10,0,0],1],[[10.00001,0,0],0]
])('measures actual cup tilt for rotation %j', (rotation,count)=>check(level,sim=>{
  const objects=sim.snapshot().objects
  const mug=objects.find(o=>o.id==='mug')
  mug.position=find(sim,'mug').snap.position
  mug.rotation=rotation
  const engine=new RuleEngine(level)
  engine.step(objects)
  assert.equal(goals.count(engine.detail),count)
}))

it('rejects conflicting row assists and non-vertical movers',()=>{
  const data=draft('L01')
  const all=data.winCondition.child.children
  all.push(structuredClone(all.find(c=>c.type==='row')))
  assert.throws(()=>validate('Level',data),/E_CONFLICT/)
  all.pop()
  data.objects.find(o=>o.id==='book-red').behaviors=[{type:'drag',plane:'XZ'}]
  assert.throws(()=>validate('Level',data),/E_DEPENDENCY/)
})
it.each(['pen-gold','pen-plum'])('inserts both pens from above, starting with %s',first=>check(level,sim=>{
  step(sim,30)
  for(const id of [first,first==='pen-gold'?'pen-plum':'pen-gold']){
    const pen=find(sim,id)
    const pos=pen.snap.position
    assert(sim.grab(pen))
    sim.move(pen,pen.start)
    step(sim,4)
    sim.move(pen,pos)
    step(sim,4)
    assert(sim.canPlace(pen))
    sim.release(pen)
    step(sim,4)
    assert(pen.locked)
    assert(new Vector3(...pos).distanceTo(pen.body.translation())<.001)
  }
  assert.equal(goals.count(sim.hold.detail),2)
}))

it('reports a row assembled exclusively by pushing, then revokes it on displacement',()=>{
  const setup=draft('L01')
  for(const [i,o] of setup.objects.filter(o=>o.tags?.includes('book')).entries()){
    o.position=[i*1.6-2.4,.11,i===1?-.45:-1.78]
    o.rotation=[0,0,0]
  }
  check(setup,sim=>{
    const item=find(sim,'book-green')
    step(sim,20)
    assert.equal(goals.count(sim.hold.detail),0)
    for(const [z,count] of [[-1.78,3],[-.4,0]]){
      const point=new Vector3().copy(item.body.translation())
      assert(sim.beginPush(item,point))
      for(let i=1;i<=125;i++){
        sim.push(item,point.clone().lerp(new Vector3(point.x,point.y,z),Math.min(i/70,1)))
        sim.step()
      }
      assert.equal(goals.count(sim.hold.detail),count)
      sim.release(item)
      step(sim,35)
      assert(!item.locked)
      assert.equal(goals.count(sim.hold.detail),count)
    }
  })
})

it('credits and revokes a pushed cup without a snap lock',()=>check(level,sim=>{
  assert.equal(goals.total,6)
  const cup=find(sim,'mug')
  cup.body.setTranslation({x:2.7,y:.47,z:1.22},true)
  step(sim,30)
  for(const [dz,want] of [[-.87,1],[.83,0]]){
    const hit=new Vector3().copy(cup.body.translation())
    assert(sim.beginPush(cup,hit))
    for(let i=1;i<=105;i++){
      sim.push(cup,hit.clone().add(new Vector3(0,0,dz*Math.min(1,i/55))))
      sim.step()
    }
    console.log('pushed cup',cup.body.translation(),goals.count(sim.hold.detail))
    assert.equal(goals.count(sim.hold.detail),want)
    sim.release(cup)
    step(sim,45)
    assert(!cup.locked)
    assert.equal(goals.count(sim.hold.detail),want)
  }
}))

// Isolate inclusive decimal endpoints on the registered revision, without
// letting physics move the objects while the rule accumulates its hold.
const desk6=read('../production/levels/L01/6/level.json')
it.each([
  ['minimum gap',{pitch:1.335},true],
  ['below minimum gap',{pitch:1.335-1e-10},false],
  ['maximum gap',{pitch:2.11,shift:-.6},true],
  ['above maximum gap',{pitch:2.11+1e-10},false],
  ['row depth',{end:.92},true],
  ['row drift',{end:.92+1e-10},false],
  ['height',{y:.15},true],
  ['too high',{y:.15+1e-10},false],
  ['book angle',{angle:10},true],
  ['book rotated',{angle:10.1},false],
  ['pen radius',{pen:2.56},true],
  ['pen too far',{pen:2.56+1e-10},false],
  ['cup radius',{cup:2.48},true],
  ['cup too far',{cup:2.48-1e-10},false],
  ['cup tilt',{tilt:10},true],
  ['cup tipped',{tilt:10.1},false]
])('counts progress and settles only within the inclusive %s boundary',(_,config,pass)=>check(desk6,sim=>{
  const {pitch=1.5,shift=0,end=.85,y=.11,angle=0,pen=2.5,cup=2.7,tilt=0}=config
  const objects=sim.snapshot().objects
  for(const o of objects){
    const anchor=find(sim,o.id).snap
    if(anchor)o.position=[...anchor.position]
    o.rotation=[0,0,0]
  }
  const books=objects.filter(o=>o.id.startsWith('book-')).reverse()
  books.forEach((o,i)=>{o.position=[shift+(i-1)*pitch,y,[.7,.8,end][i]];o.rotation[1]=angle})
  objects.find(o=>o.id==='pen-gold').position[0]=pen
  const mug=objects.find(o=>o.id==='mug')
  mug.position[0]=cup
  mug.rotation[0]=tilt
  const rule=new RuleEngine(desk6)
  for(let i=1;i<=31;i++)assert.equal(rule.step(objects),Number(pass&&i===30))
  assert.equal(placementGoals(desk6).count(rule.detail)===6,pass)
  assert.equal(rule.events,Number(pass))
}))

it('accepts every order but rejects drift, tilt, stacks and invalid members',()=>check(level,sim=>{
  const snapshot=sim.snapshot().objects
  for(const obj of snapshot){
    const snap=find(sim,obj.id).snap
    if(snap){obj.position=snap.position;obj.rotation=snap.rotation}
  }
  const books=snapshot.filter(o=>o.id.startsWith('book-'))
  for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
    const rule=new RuleEngine(level)
    books.forEach((o,i)=>{o.position=[order[i]*1.6-2.1,.11,.73];o.rotation=[0,0,0]})
    for(let i=0;i<29;i++)assert.equal(rule.step(snapshot),0)
    assert.equal(goals.count(rule.detail),6)
    assert.equal(rule.step(snapshot),1)
    assert.equal(rule.step(snapshot),0)
  }
  const invalidate=[
    o=>o.position[2]+=.24,o=>o.position[1]+=.22,o=>o.rotation[1]=11,
    o=>o.position[0]+=1,o=>o.dragging=true,o=>o.enabled=false,o=>o.alive=false,
    o=>o.velocity[0]=.06
  ]
  for(const mutate of invalidate){
    const invalid=structuredClone(snapshot)
    mutate(invalid.find(o=>o.id===books[0].id))
    const rule=new RuleEngine(level)
    for(let i=0;i<36;i++)assert.equal(rule.step(invalid),0)
  }
  console.log('row: six permutations, 8 negative cases and single settlement OK')
}))
it('blocks a direct first move into the rail barrier',()=>check(draft('L02'),sim=>{
  step(sim,30)
  const log=find(sim,'log')
  assert(sim.grab(log))
  sim.move(log,log.start,undefined,.76)
  step(sim,3)
  sim.move(log,[2.15,.76,2.5],undefined,.76)
  step(sim,4)
  assert(log.body.translation().z<1)
  assert(sim.carryBlocked(log))
  sim.release(log)
  step(sim,40)
  assert.equal(sim.hold.events,0)
  console.log('rail: direct path blocked OK')
}))
it.each(['fly-left','fly-right'])('speeds up the survivor after removing %s',id=>check(draft('L03'),sim=>{
  const target=find(sim,id)
  const other=sim.items.find(o=>o.click&&o!==target)
  function speed(){
    const p=new Vector3().copy(other.body.translation())
    sim.step()
    return p.distanceTo(other.body.translation())*60
  }
  assert(Math.abs(speed()-other.wander.speed)<.001)
  assert(sim.click(target))
  assert(!sim.click(target))
  assert(Math.abs(speed()-other.wander.lastSpeed)<.001)
  assert.equal(sim.hold.events,0)
  assert(sim.click(other))
  sim.step()
  assert.equal(sim.hold.events,1)
  console.log('last target speed and unique hits OK',other.s.id)
}))
