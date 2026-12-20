import R from '@dimforge/rapier3d-compat'
import {afterEach,beforeAll,expect,it,vi} from 'vitest'
import {BoxGeometry,Mesh,MeshStandardMaterial,OrthographicCamera,Scene} from 'three'
import {simulate,dt,type Level} from '../engine/world'
import {freeTower} from '../capabilities/stack.fixture'
import {controls} from '../player/input'
import {bindView,disposeTrees} from '../player/stage'
import {drawSample} from '../player/diagnostics'
import lab from '../../production/levels/lab/2/level.json'
import moving from '../../production/levels/L03/2/level.json'
import {verifyObservation} from './observe-r10'
import {recorder} from './replay-browser'

beforeAll(async()=>{await R.init()})
const releases:(()=>void)[]=[]
afterEach(()=>{
  for(const dispose of releases.splice(0))dispose()
  vi.unstubAllGlobals()
})

// Exercise real scene transforms, ray picking, materials, event wiring and Rapier.
// No WebGL renderer or browser input here. Integration tests cover that layer.
function fixture(level:Level){
  const sim=simulate(level)
  const scene=new Scene()
  const camera=new OrthographicCamera(-4,4,4,-4,.1,30)
  camera.position.set(0,0,10)
  if(sim.items.some(o=>o.wander)){
    camera.position.set(0,10,0)
    camera.up.set(0,0,-1)
    camera.lookAt(0,0,0)
  }
  camera.updateMatrixWorld()
  const gl={render:()=>scene.updateMatrixWorld(true),info:{memory:{}}}
  const bodies=sim.items.map(o=>new Mesh(new BoxGeometry(...o.size),new MeshStandardMaterial()))
  scene.add(...bodies)
  vi.stubGlobal('window',Object.assign(new EventTarget(),{performance}))
  vi.stubGlobal('innerWidth',800)
  vi.stubGlobal('innerHeight',800)
  const canvas=Object.assign(new EventTarget(),{
    hasPointerCapture:()=>true,setPointerCapture:vi.fn(),releasePointerCapture:vi.fn()
  }) as unknown as HTMLCanvasElement
  const abort=new AbortController()
  const ui=bindView({scene,camera,gl,scale:()=>100} as unknown as Parameters<typeof bindView>[0],sim,bodies,bodies)
  const input=controls(canvas,abort.signal,sim,ui,{play:vi.fn(),burst:vi.fn()} as unknown as Parameters<typeof controls>[4],()=>false)
  releases.push(()=>{abort.abort();sim.dispose();disposeTrees([scene])})
  const draws:ReturnType<typeof drawSample>[]=[]
  const switches=sim.items.filter(o=>o.click?.action==='toggle')
  function draw(){
    ui.render(undefined,0,input.pressed)
    draws.push(drawSample(ui,switches,input.pressed,draws.length+1,sim.tick,input.received))
  }
  function event(type:string,[clientX,clientY]:number[]){
    canvas.dispatchEvent(Object.assign(new Event(type),{clientX,clientY,pointerType:'touch',isPrimary:true,button:0,pointerId:1}))
  }
  function trace(){
    return {dt,seed:level.seed,tick:sim.tick,frames:sim.frames,draws,rendered:draws.length,input:input.samples,
      raw:{schemaVersion:1,id:level.id,revision:level.revision,received:input.received,
        subjects:sim.items.map(({s})=>({id:s.id,prefab:s.prefab,tags:s.tags??[]}))}}
  }
  function reject(...paths:string[]){
    verifyObservation(trace(),level)
    for(const path of paths){
      const data=structuredClone(trace()) as any
      const keys=path.split('/')
      const key=keys.pop()!
      const parent=keys.reduce((o,k)=>o[k],data)
      expect(Object.hasOwn(parent,key),path).toBe(true)
      delete parent[key]
      expect(()=>verifyObservation(data,level),path).toThrow('E_TRACE')
    }
  }
  draw()
  return {sim,event,draw,trace,reject}
}

const observe=it.runIf(import.meta.env.MODE==='observe')

observe('E08 records all sensor × object × collider intersections without the HUD count',()=>{
  const level=structuredClone(lab) as Level
  level.zones.push({...level.zones[0],id:'other',center:[-2,1,0]})
  const {sim,draw,reject}=fixture(level)
  for(let i=0;i<120;i++)sim.step()
  draw()
  const [,a,b]=sim.frames.at(-1)!.objects
  expect(a.zoneParts).toEqual([[true],[false]])
  expect(b.zoneParts).toEqual([[true],[true]])
  reject('raw/subjects/1/tags','frames/10/objects/1/zoneParts','frames/6/objects/2/zones',
    'frames/31/sensors/1/size','frames/50/objects/1/colliders/0/localOrientation')
})

observe('E08 preserves per-step solver contact witnesses and interruption before a new hold',()=>{
  const {sim,draw,reject}=fixture(freeTower())
  while(sim.hold.elapsed<59&&sim.tick<240)sim.step()
  expect(sim.hold.elapsed).toBe(59)
  const tick=sim.tick
  draw()
  expect(sim.grab(sim.items[3])).toBe(true)
  sim.step()
  draw()
  expect(sim.frames.at(-1)!.elapsed).toBe(0)
  expect(sim.frames.at(-1)!.inputs[0].type).toBe('grab')
  const p='frames/'+tick
  reject(p+'/objects/2/worldCom',p+'/objects/1/mass',p+'/contacts/0/point',p+'/contacts/0/normal',
    p+'/contacts/0/gap',p+'/contacts','frames/'+(tick+1)+'/inputs')
})

observe('E08 traces each independent switch and stable material around actual ray hits',async()=>{
  const level=structuredClone(lab) as Level
  for(const o of level.objects.slice(1)){
    o.physics={type:'kinematic'}
    o.behaviors=[{type:'click',action:'toggle',initial:o.id==='orb'}]
  }
  const {sim,trace,draw,event,reject}=fixture(level)
  for(const id of ['orb','orb2','orb']){
    const point=trace().draws.at(-1)!.screen[id]
    event('pointerdown',point)
    draw()
    event('pointerup',point)
    sim.step()
    draw()
  }
  expect(trace().draws.map(d=>d.lamps.orb.highlighted)).toEqual([false,true,false,false,false,true,false])
  expect(trace().draws.at(-1)!.lamps.orb2.emissive).toEqual([0xffbc43])
  reject('frames/1/inputs/0/before/orb2','frames/1/inputs/0/after/orb','frames/2/objects/1/on',
    'draws/2/lamps/orb/emissive','draws/4/lamps/orb2/intensity','draws/2/lamps/orb2/highlighted',
    'input/1/receivedAt','input/2/pointerId')
  const data=structuredClone(trace())
  data.draws[2].lamps.orb.emissive=[0xffbc43]
  const log=recorder({evaluate:async()=>JSON.stringify(data)} as unknown as Parameters<typeof recorder>[0],level)
  for(const e of data.input)log.input.push({step:0,type:e.type.slice(7),x:e.x,y:e.y,ms:e.time})
  await expect(log.capture()).rejects.toThrow('E_TRACE /draws/2/lamps/orb/emissive')
  expect(log.state.draws.length).toBe(data.draws.length)
})

observe('E08 preserves the moving target center and occlusion on a missed release',()=>{
  const level=structuredClone(moving) as unknown as Level
  const {sim,trace,draw,event,reject}=fixture(level)
  const id=level.objects[0].id,point=trace().draws[0].screen[id]
  event('pointerdown',point)
  for(let i=0;i<150;i++)sim.step()
  draw()
  event('pointerup',point)
  sim.step()
  draw()
  expect(trace().input[1]).toMatchObject({capturedId:id,hitId:'$base',captured:{visible:true}})
  reject('input/0/x','input/1/y','input/0/center','input/1/captured/visible',
    'draws/1/visible/'+id,'draws/1/screen/'+id,'draws/1/received','draws/1/projection/matrix','draws/1/scales/'+id)
})

observe('E08 joins checkpoints by independent physics, draw and receipt cursors',async()=>{
  const level=structuredClone(lab) as Level
  const {sim,trace,draw,event}=fixture(level)
  const cursors:number[][]=[]
  const page={evaluate:async(_:unknown,cursor:number[])=>{
    cursors.push(cursor)
    const [f,d,e]=cursor,t=trace()
    return JSON.stringify({...t,frames:t.frames.slice(f),draws:t.draws.slice(d),input:t.input.slice(e)})
  }}
  const log=recorder(page as unknown as Parameters<typeof recorder>[0],level)
  await log.capture(true)
  const point=trace().draws[0].screen.orb
  event('pointerdown',point)
  log.input.push({step:0,type:'down',x:point[0],y:point[1],ms:0})
  draw()
  sim.step()
  draw()
  await log.capture(true)
  sim.step()
  draw()
  const data=await log.capture()
  expect(cursors).toEqual([[0,0,0],[1,1,0],[2,3,1]])
  expect(data).toEqual(JSON.parse(JSON.stringify(trace())))
})
