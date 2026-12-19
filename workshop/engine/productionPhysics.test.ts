import {beforeAll,expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three'
import {validate} from '../contracts/validate'
import {dt,simulate,type Level} from './world'
import {PlayClock} from '../player/clock'
import lab from '../../production/levels/interaction/2/level.json'
import desk from '../../production/levels/L01/3/level.json'
import rail from '../../production/levels/L02/3/level.json'
import flies from '../../production/levels/L03/3/level.json'
import vertical from '../../production/levels/interaction/3/level.json'
import desk4 from '../../production/levels/L01/4/level.json'
import rail4 from '../../production/levels/L02/4/level.json'
import flies4 from '../../production/levels/L03/4/level.json'

beforeAll(async()=>{await R.init()})
it.each([lab,vertical])('I16 I18 I51 stack settlement at 30/60/120 Hz, revision $revision',scene=>{
  const results=[30,60,120].map(hz=>{
    const sim=simulate(scene as unknown as Level)
    try{
      const clock=new PlayClock(0,dt,1)
      const axis=scene===vertical?new Vector3(hz/60-1,1,60/hz):new Vector3(0,1,10/12)
      const sides=['cube-0','cube-2'].map(id=>sim.items.find(o=>o.s.id===id)!)
      for(let i=1;i<=hz*6;i++)clock.advance(i*1000/hz,()=>{
        const layer=sim.tick<130?0:1
        const step=sim.tick-130*layer
        const o=sides[layer]
        if(step===30)expect(sim.grab(o)).toBe(true)
        if(step>=30&&step<=80){
          const t=Math.max(0,(step-40)/40)
          const rise=2.235-o.start[1]
          const z=scene===vertical?.08:.08-axis.z*rise*t
          sim.move(o,[o.start[0]*(1-t),0,z],axis,o.start[1]+rise*Math.min(1,(step-30)/10))
        }
        if(step===90)sim.release(o)
        sim.step()
        return !!sim.hold.events
      })
      expect(sim.hold.events).toBe(1)
      expect(sim.hold.elapsed).toBe(60)
      return sim.tick
    }finally{sim.dispose()}
  })
  expect(new Set(results).size).toBe(1)
})
it.each([lab,desk,rail,flies,vertical,desk4,rail4,flies4])('I25 I35 validates shipped $id@$revision and uses authored inertia',data=>{
  validate('Level',data)
  const sim=simulate(data as unknown as Level)
  try{
    for(let i=0;i<210;i++)sim.step()
    const sample=sim.snapshot()
    expect(sample.events).toBe(0)
    for(const o of sim.items){
      if(!o.body.isDynamic()||!o.drag)continue
      expect(o.drag.gesture).toBe('pushLift')
      expect(o.body.mass()).toBeCloseTo(o.s.physics.mass!,5)
      const inertia=o.body.effectiveWorldInvInertia()
      expect(Math.min(inertia.m11,inertia.m22,inertia.m33)).toBeGreaterThan(0)
      const actual=sample.objects.find(a=>a.id===o.s.id)!
      expect(new Vector3(...actual.position).distanceTo(new Vector3(...o.s.position))).toBeLessThan(.015)
      if(o.s.id==='mug'){
        expect(actual.colliders.map(a=>a.shape)).toEqual(['cylinder','box','box','box'])
        const dx=actual.worldCom![0]-actual.position[0]
        expect(dx).toBeGreaterThan(.005)
        expect(dx).toBeLessThan(.06)
      }
      if(o.s.id==='log'||o.s.tags?.includes('pen')){
        expect(actual.collider.shape).toBe('cylinder')
        actual.collider.size.forEach((v,i)=>expect(v).toBeCloseTo(o.size[i],5))
        const axis=new Vector3(0,1,0).applyQuaternion(o.body.rotation())
        expect(Math.abs(axis.y)).toBeLessThan(.005)
      }
    }
  }finally{sim.dispose()}
})
it.each(['cube-0','cube-2'])('I32 clear pickup path at 30 degrees for %s',id=>{
  const sim=simulate(lab as unknown as Level)
  try{
    for(let i=0;i<80;i++)sim.step()
    const o=sim.items.find(o=>o.s.id===id)!
    expect(sim.grab(o)).toBe(true)
    for(let i=1;i<=10;i++){
      const t=i/10
      sim.move(o,o.start,new Vector3(0,1,Math.sqrt(3)),.43+1.805*t*t*(3-2*t))
      sim.step()
    }
    expect(o.body.translation().y).toBeCloseTo(2.235,4)
    expect(o.resetting).toBe(false)
  }finally{sim.dispose()}
})
it.each([true,false])('I10 avoids an occupied spawn after escape, same-step release=%s',immediate=>{
  const sim=simulate(lab as unknown as Level)
  try{
    const blue=sim.items.find(o=>o.s.id==='cube-1')!
    const red=sim.items.find(o=>o.s.id==='cube-0')!
    blue.body.setTranslation({x:-1.53,y:.43,z:.08},true)
    red.body.setTranslation({x:0,y:.43,z:.08},true)
    for(let i=0;i<45;i++)sim.step()
    expect(sim.grab(blue)).toBe(true)
    sim.move(blue,[-6,.43,.08])
    if(immediate)sim.release(blue)
    sim.step()
    expect(blue.resetting).toBe(true)
    expect(blue.dragging).toBe(false)
    expect(blue.body.translation().y).toBeCloseTo(.43,4)
    for(let i=0;i<60;i++){
      expect(blue.collider.contactCollider(red.collider,0)?.distance??0).toBeGreaterThan(-.002)
      expect(Math.abs(red.body.translation().x)).toBeLessThan(.01)
      sim.step()
    }
    expect(sim.hold.events).toBe(0)
  }finally{sim.dispose()}
})
