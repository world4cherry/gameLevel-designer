// Simulation-only boundary tests on independent copies of the authored documents.
// These deliberately constructed states never count towards browser completions.
import R from '@dimforge/rapier3d-compat'
import {beforeAll,afterEach,it,expect} from 'vitest'
import {mkdirSync,writeFileSync} from 'node:fs'
import {simulate,type Sim,type Level} from '../engine/world'
import {validate} from '../contracts/validate'
import desk from '../../production/levels/L01/1/level.json'
import rail from '../../production/levels/L02/1/level.json'
import kitchen from '../../production/levels/L03/1/level.json'
import desk4 from '../../production/levels/L01/4/level.json'
import rail4 from '../../production/levels/L02/4/level.json'
import kitchen4 from '../../production/levels/L03/4/level.json'

let sim:Sim
beforeAll(async()=>{await R.init()})
afterEach(()=>sim?.dispose())
function run(level:Level){
  validate('Level',level)
  sim=simulate(level)
}
function steps(n:number){for(let i=0;i<n;i++)sim.step()}
function record(name:string){
  if(import.meta.env.MODE!=='observe'||process.env.M1_BOUNDARY!=='1')return
  mkdirSync('evidence/boundaries',{recursive:true})
  const raw=sim.frames.map(({tick,time,events,sensors,objects,contacts})=>({
    tick,time,events,sensors,contacts,objects:objects.map(({zones:_,...o})=>o)
  }))
  writeFileSync('evidence/boundaries/'+name+'.json',JSON.stringify(raw),{flag:'wx'})
}
function cleared(source:unknown){
  const level=structuredClone(source) as Level
  const [rock,crate,log]=level.objects
  rock.position[2]=2.23
  crate.position[2]=-2.2
  log.position[2]=2.25
  return level
}
for(const [version,books,track,flies] of [[1,desk,rail,kitchen],[4,desk4,rail4,kitchen4]] as const){
  const prefix=version===1?'':'v4-'
  it('G02 v'+version+' a free rolling ball crosses back after exactly 18 clear steps',()=>{
    const level=cleared(track)
    // Preserve the authored sizes, sensor and rules. V4 must remain free to rotate.
    if(version===1)level.objects[0].physics={type:'dynamic',translations:[false,false,true],rotations:[true,false,false],damping:0}
    else Object.assign(level.objects[0].physics,{damping:0,angularDamping:0})
    run(level)
    const rock=sim.items[0].body
    rock.setLinvel({x:0,y:0,z:-1.8},true)
    rock.setAngvel({x:-1.8/.575,y:0,z:0},true)
    for(let i=1;i<=18;i++){
      sim.step()
      expect(sim.count).toBe(0)
      expect(sim.hold.elapsed).toBe(i)
    }
    // The track edge is 1.1 m and the radius is .575 m. Free rotation
    // introduces contact drift, so assert the actual clearance at both ticks.
    expect(rock.translation().z-.575).toBeGreaterThan(1.1)
    if(version===1)expect(rock.translation().z).toBeCloseTo(1.69,4)
    sim.step()
    expect(rock.translation().z-.575).toBeLessThan(1.1)
    if(version===1)expect(rock.translation().z).toBeCloseTo(1.66,4)
    expect(sim.count).toBe(1)
    expect(sim.hold.elapsed).toBe(0)
    steps(50)
    expect(sim.hold.events).toBe(0)
    record(prefix+'return-18')
  })
  it.each(['disabled','removed','escaped'])('G02 v'+version+' cancels the clear timer on a body that is %s',fault=>{
    run(cleared(track))
    steps(29)
    expect(sim.hold.elapsed).toBe(29)
    const {body}=sim.items[1]
    if(fault==='disabled')body.setEnabled(false)
    if(fault==='removed')sim.world.removeRigidBody(body)
    if(fault==='escaped')body.setTranslation({x:5,y:1,z:1},true)
    sim.step()
    expect(sim.hold.elapsed).toBe(0)
    expect(sim.hold.events).toBe(0)
    steps(29)
    expect(sim.hold.events).toBe(0)
    record(prefix+fault)
  })
  it.each([[10,1],[10.1,0]])('G01 v'+version+' the last book must face its anchor within 10 degrees, tested at %s', (angle,won)=>{
    const level=structuredClone(books) as unknown as Level
    for(const o of level.objects){
      const snap=o.behaviors!.find(b=>b.type==='snap')!
      o.position=snap.position
      o.rotation=[0,0,0]
    }
    level.objects[0].rotation=[0,angle,0]
    run(level)
    // Isolate the exact angle threshold from gravity and pen balancing.
    if(version===4)for(const item of sim.items)item.body.setBodyType(R.RigidBodyType.KinematicPositionBased,true)
    steps(29)
    expect(sim.hold.events).toBe(0)
    sim.step()
    expect(sim.hold.events).toBe(won)
    record(prefix+'angle-'+angle)
  })
  it('G03 v'+version+' disabled and escaped flies cannot be credited as hits',()=>{
    run(structuredClone(flies) as unknown as Level)
    expect(sim.click(sim.items[0])).toBe(true)
    const other=sim.items[1]
    other.body.setTranslation({x:6,y:1,z:0},true)
    sim.step()
    expect(other.resetting).toBe(true)
    other.body.setEnabled(false)
    expect(sim.click(other)).toBe(false)
    steps(60)
    expect(sim.hold.events).toBe(0)
    record(prefix+'escape-disabled')
  })
}
