import {afterEach,beforeAll,expect,it,vi} from 'vitest'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {simulate,type Level} from '../engine/world'
import {controls} from './input'
import {PlayClock} from './clock'
import {ControlledTime} from './controlled'
import {playerFeedback} from './feedback'
import {placementGoals} from './placement'
import {orbitCamera} from './orbit'
import {viewCamera} from './camera-projection'
import type {LensProfile} from './camera-framing'
import {bindView,disposeTrees} from './stage'

beforeAll(async()=>{await R.init()})
const cleanups:(()=>void)[]=[]
afterEach(()=>{
  cleanups.splice(0).forEach(dispose=>dispose())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// Use actual Three picking/projection and Rapier motion. DOM dispatch here
// verifies the state machine separately from native browser gesture tests.
function sceneInput(perspective=false,extra:Level['objects']=[],zones:Level['zones']=[],yawLimit=110,time?:ControlledTime,
                    profile?:LensProfile,{width=800,height=600,art=false}={}){
  vi.stubGlobal('innerWidth',width)
  vi.stubGlobal('innerHeight',height)
  vi.stubGlobal('window',Object.assign(new EventTarget(),{performance}))
  const ring={setAttribute:vi.fn(),style:{setProperty:vi.fn()},remove:vi.fn()}
  const append=vi.fn()
  vi.stubGlobal('document',{createElement:vi.fn(()=>ring),body:{append}})
  const captured=new Set<number>()
  const canvas=Object.assign(new EventTarget(),{
    setPointerCapture:(id:number)=>captured.add(id),releasePointerCapture:(id:number)=>captured.delete(id),
    hasPointerCapture:(id:number)=>captured.has(id)
  }) as unknown as HTMLCanvasElement
  const controller=new AbortController()
  const camera=perspective?new T.PerspectiveCamera(25,4/3,.1,100):new T.OrthographicCamera(-4,4,3,-3,.1,100)
  const center=new T.Vector3(0,.5,0)
  camera.position.set(0,12,10).add(center)
  const scene=new T.Scene()
  const level:Level={id:'drag',revision:1,schemaVersion:1,seed:1,scene:{gravity:[0,-9.81,0],template:'studio@1'},
    objects:[{id:'book',prefab:'book@1',size:[1,.3,1],position:[0,.15,0],physics:{type:'kinematic'},
      behaviors:[{type:'drag',plane:'XZ',lift:.55}]},...extra],zones,winCondition:{type:'at',target:'book',position:[3,2,3],tolerance:.01},
    onWin:[{type:'showSuccess'}]}
  const sim=simulate(level)
  const rig=profile?viewCamera({...level,scene:{...level.scene,...(art?{art:'art@1'}:{}),orbit:{yawLimit,minPitch:28},
    camera:profile==='parallel@1'?'orthographic':'perspective',
    framing:{profile,min:[-4,-.5,-3.5],max:[4,3.5,3.5]}}}):null
  rig?.fit(width,height,art)
  const orbit=rig?.orbit??orbitCamera(camera,center,{yawLimit})
  const bodies=sim.items.map(o=>new T.Mesh(new T.BoxGeometry(...o.size),new T.MeshStandardMaterial()))
  scene.add(...bodies)
  const shadows=sim.items.map(()=>new T.Mesh(new T.CircleGeometry(.3),new T.MeshBasicMaterial({opacity:.3})))
  scene.add(...shadows)
  const stage={get camera(){return rig?.camera??camera},framing:rig?.framing,
    scene,orbit,gl:{render:()=>scene.updateMatrixWorld(),info:{memory:{}}},scale:rig?.scale??(()=>100)} as unknown as Parameters<typeof bindView>[0]
  const ui=bindView(stage,sim,bodies,bodies,shadows)
  const feedback={play:vi.fn(),burst:vi.fn()} as unknown as Parameters<typeof controls>[4]
  let paused=false
  const input=controls(canvas,controller.signal,sim,ui,feedback,()=>paused,time)
  cleanups.push(()=>{controller.abort();disposeTrees([scene]);sim.dispose()})
  const pointer=(type:string,x:number,y:number,id=1,pointerType='touch',timeStamp=performance.now())=>{
    const e=Object.defineProperty(new Event(type),'timeStamp',{value:timeStamp})
    canvas.dispatchEvent(Object.assign(e,{clientX:x,clientY:y,pointerId:id,
      isPrimary:id===1,button:0,pointerType}))
  }
  const wheel=(deltaY:number)=>canvas.dispatchEvent(Object.assign(new Event('wheel',{cancelable:true}),{deltaY,deltaMode:0}))
  function project(p:T.Vector3){
    const v=p.clone().project(stage.camera)
    return [(v.x+1)*width/2,(1-v.y)*height/2] as const
  }
  ui.render()
  return {ui,sim,input,level,bodies,shadows,orbit,controller,captured,pointer,wheel,project,pause:()=>{paused=true},feedback,append,ring,canvas}
}

const profiles=['parallel@1','mild@1','natural@1'] as const
const focus=new T.Vector3(0,.6,0)
const eyeAt=(radius:number,yaw=0,pitch=Math.atan2(13,10))=>new T.Vector3()
  .setFromSphericalCoords(radius,Math.PI/2-pitch,T.MathUtils.degToRad(yaw)).add(focus)
function wall(position:T.Vector3,size:[number,number,number]=[.03,.05,.06]):Level['objects'][number]{
  return {id:'wall',prefab:'box@1',position:position.toArray(),size,physics:{type:'fixed'}}
}

it('checks thin solid walls over the legal orbit before drawing a new lens',()=>{
  const atEye=wall(eyeAt(11.5))
  expect(()=>sceneInput(false,[atEye],[],110,undefined,'natural@1')).toThrow(/E_FRAMING.*wall/)
  const thin=wall(eyeAt(11.5,33.27,.735))
  expect(()=>sceneInput(false,[thin],[],110,undefined,'natural@1')).toThrow(/E_FRAMING.*wall/)
  // A restricted turn cannot reach it. Switching to a longer lens must not
  // mistake the instant change of radius for a backwards camera animation.
  const {ui}=sceneInput(false,[thin],[],25,undefined,'natural@1')
  ui.framing!.select('mild@1')
  ui.render()
  expect(ui.viewReady()).toBe(true)
})

it('checks a newly selected radius and allows return to the previous clear lens',()=>{
  const {ui}=sceneInput(false,[wall(eyeAt(11.5,83,.95))],[],110,undefined,'mild@1')
  ui.framing!.select('natural@1')
  expect(()=>ui.render()).toThrow(/E_FRAMING.*wall/)
  expect(ui.viewReady()).toBe(false)
  ui.framing!.select('mild@1')
  ui.render()
  expect(ui.viewReady()).toBe(true)
})

it.each(profiles)('CA12 %s tests the whole retreat against a thin wall before motion',profile=>{
  const radius=profile==='parallel@1'?Math.hypot(10,13):profile==='mild@1'?26:11.5
  const {ui,sim,orbit,bodies}=sceneInput(false,[wall(eyeAt(radius+.5),[1,.03,1])],[],110,undefined,profile)
  // A 35 m horizontal presentation deliberately exceeds even the wide
  // 800 × 600 safe area, so this must retreat (or expand in parallel).
  const motion={target:'book',seconds:2,to:[35,.15,0] as [number,number,number]}
  const pose=orbit.read()
  if(profile!=='parallel@1'){
    expect(()=>ui.render(motion,0)).toThrow(/E_FRAMING .*motion.*wall/)
    sim.items[1].collider.setSensor(true)
    // Removing solid contact alone leaves the visible wall in the way.
    expect(()=>ui.render(motion,0)).toThrow(/E_FRAMING .*motion.*网格/)
    bodies[1].material.visible=false
  }
  ui.render(motion,0)
  ui.render(motion,2)
  expect(orbit.read()).toEqual(pose)
  ui.render()
  expect(ui.viewReady()).toBe(true)
})

it.each([...profiles,'legacy-ortho','legacy-perspective'] as const)('CA07 %s honors visible foreground and glass when picking',lens=>{
  const profile=lens==='legacy-ortho'||lens==='legacy-perspective'?undefined:lens
  const {ui,sim,bodies,project}=sceneInput(lens==='legacy-perspective',[wall(eyeAt(4),[2,.2,2])],[],110,undefined,profile)
  const [clientX,clientY]=project(new T.Vector3(0,.3,0))
  const pick=()=>ui.pick({clientX,clientY})?.s.id
  const material=bodies[1].material
  expect(pick()).toBe('wall')
  material.transparent=true
  material.opacity=.08
  expect(pick()).toBe('wall')
  material.opacity=0
  expect(pick()).toBe('book')
  material.opacity=1
  material.visible=false
  expect(pick()).toBe('book')
  material.visible=true
  sim.items[1].alive=false
  ui.render()
  expect(pick()).toBe('book')
})

it.each(profiles)('CA10 %s cancels a held object after an external pose change even after redraw',profile=>{
  const {pointer,orbit,ui,project,captured,input,sim}=sceneInput(false,[],[],180,undefined,profile)
  const at=()=>project(new T.Vector3(0,.3,0))
  pointer('pointerdown',...at())
  expect(input.pressed?.s.id).toBe('book')
  orbit.rotate(40,0)
  ui.render()
  pointer('pointermove',520,300)
  expect(input.pressed).toBeUndefined()
  expect(captured.size).toBe(0)
  expect(sim.moves).toBe(0)
  pointer('pointerdown',...at())
  expect(input.pressed?.s.id).toBe('book')
})

it.each(profiles)('CA10 %s blocks stale starts and keeps a live pinch between draws',profile=>{
  const {pointer,orbit,ui,project,captured,input}=sceneInput(false,[],[],180,undefined,profile)
  const book=()=>project(new T.Vector3(0,.3,0))
  orbit.rotate(50,0)
  expect(ui.viewReady()).toBe(false)
  pointer('pointerdown',...book())
  expect(captured.size).toBe(0)
  ui.render()
  pointer('pointerdown',10,10)
  pointer('pointermove',35,20)
  expect(ui.viewReady()).toBe(false)
  const {zoom}=orbit.read()
  pointer('pointerdown',130,20,2)
  pointer('pointermove',180,20,2)
  expect(captured.size).toBe(2)
  expect(orbit.read().zoom).toBeGreaterThan(zoom)
  pointer('pointerup',180,20,2)
  ui.render()
  pointer('pointerdown',...book())
  expect(input.pressed?.s.id).toBe('book')
  ui.framing!.select(profile==='natural@1'?'parallel@1':'natural@1')
  ui.render()
  pointer('pointermove',520,300)
  expect(captured.size).toBe(0)
  expect(input.pressed).toBeUndefined()
})

it('CA08 a grazing ray freezes a rail, re-entry rebases it and release on the sky cannot charge a move',()=>{
  const {pointer,orbit,ui,sim,project,input}=sceneInput(false,[{
    id:'car',prefab:'box@1',size:[.8,.35,.8],position:[0,.2,2],
    physics:{type:'kinematic',translations:[true,false,false]},
    behaviors:[{type:'drag',plane:'XZ',rail:[-2,2,1]}]
  }],[],180,undefined,'natural@1')
  orbit.rotate(0,-200)
  ui.render()
  const at=(x:number)=>project(new T.Vector3(x,.375,2))
  const car=sim.items[1]
  pointer('pointerdown',...at(0))
  expect(input.pressed).toBe(car)
  pointer('pointermove',...at(.6))
  expect(car.destination[0]).toBeCloseTo(.6)
  const sky={clientX:600,clientY:3}
  expect(ui.aim(sky).direction.y).toBeGreaterThan(-.05)
  pointer('pointermove',sky.clientX,sky.clientY)
  expect(car.destination[0]).toBeCloseTo(.6)
  pointer('pointermove',...at(-1))
  expect(car.destination[0]).toBeCloseTo(.6)
  pointer('pointermove',...at(-.9))
  expect(car.destination[0]).toBeCloseTo(.7)
  pointer('pointerup',sky.clientX,sky.clientY)
  expect(sim.moves).toBe(0)
  expect(car.dragging).toBe(false)
})

it.each(['direct','repeat','release','release-from-sky','wheel','drift','move-again','physical','regrab','sky-cancel','sky-return'])(
  'CA08 keeps a re-entered crayon independent from the raised opening, %s',mode=>{
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance']})
    const {pointer,orbit,ui,sim,project,input,bodies,wheel,level}=sceneInput(true,[{
      id:'crayon',prefab:'box@1',position:[2.74,.11,1.93],size:[.22,1.94,.22],rotation:[90,0,72],
      physics:{type:'dynamic',pushable:true,lockRotation:false,collider:{shape:'cylinder',size:[.22,1.94,.22]}},
      behaviors:[
        {type:'drag',plane:'XZ',gesture:'pushLift',canPush:true,carryHeight:2.3,maxPushForce:1.8,
          releaseSpeed:0,liftMode:'vertical'},
        {type:'snap',position:[2.5,1.15,-2],rotation:[0,0,0],radius:1.32,lock:true,
          heightTolerance:1.55,aimHeight:.979,viaTop:true}
      ]
    }],[],180,undefined,'natural@1')
    orbit.rotate(0,-200)
    expect(orbit.read().pitch).toBe(28)
    ui.render()
    const crayon=sim.items[1]
    const offCenter=()=>bodies[1].localToWorld(new T.Vector3(0,-.5,-.11))
    const grip=offCenter()
    const mouth=project(new T.Vector3(2.5,.979,-2))
    pointer('pointerdown',...project(grip))
    vi.advanceTimersByTime(650)
    input.sync()
    expect(input.gesture).toBe('carry')
    sim.step()
    ui.render()
    if(mode==='sky-cancel'||mode==='sky-return'){
      const show=()=>{
        sim.step()
        ui.render(undefined,0,input.pressed,input.carryPointer)
        return playerFeedback(placementGoals(level),sim,{guide:ui.guide,gesture:input.gesture,
          missed:false,collection:true,rail:false}).hint
      }
      pointer('pointermove',...mouth)
      expect(show()).toContain('松手归位')
      expect(ui.guide?.state).toBe('snap')
      const sky=[600,2] as const
      pointer('pointermove',...sky)
      expect(show()).toContain('移回')
      expect(ui.guide?.state).not.toBe('snap')
      if(mode==='sky-return'){
        pointer('pointermove',...mouth)
        expect(show()).toContain('松手归位')
        expect(ui.guide?.state).toBe('snap')
        pointer('pointerup',...mouth)
        expect(crayon.locked).toBe(true)
        expect(crayon.body.translation()).toMatchObject({x:2.5,z:-2})
      }else{
        pointer('pointerup',...sky)
        expect(crayon.locked).toBe(false)
      }
      expect(input.pressed).toBeUndefined()
      return
    }
    if(mode==='direct'){
      pointer('pointermove',...mouth)
      pointer('pointerup',...mouth)
      expect(crayon.locked).toBe(true)
      expect(crayon.body.translation()).toMatchObject({x:2.5,z:-2})
      return
    }
    pointer('pointermove',...project(grip.clone().add(new T.Vector3(-2.45,0,0))))
    sim.step()
    ui.render()
    const [x,y,z]=crayon.destination
    expect(Math.hypot(x-crayon.start[0],z-crayon.start[2])).toBeGreaterThan(1.32)
    expect(Math.hypot(x-2.5,z+2)).toBeGreaterThan(4)
    expect(ui.aim({clientX:600,clientY:2}).direction.y).toBeGreaterThan(-.05)
    pointer('pointermove',600,2)
    if(mode!=='release-from-sky')pointer('pointermove',...mouth)
    expect(crayon.destination).toEqual([x,y,z])
    if(mode==='repeat')pointer('pointermove',...mouth)
    if(mode==='wheel')wheel(-100)
    if(mode==='drift')pointer('pointermove',mouth[0]+.03,mouth[1])
    if(mode==='move-again'||mode==='physical'){
      // Subsequent valid movement must still be relative to the new grip.
      const plane=new T.Plane(new T.Vector3(0,1,0),-grip.y)
      const point=ui.aim({clientX:mouth[0],clientY:mouth[1]}).intersectPlane(plane,new T.Vector3())!
      if(mode==='physical'){
        // The pointer is away from the mouth but the physical pose is inside it.
        const end=project(point.add(new T.Vector3(2.5-x,0,-2-z)))
        pointer('pointermove',...end)
        pointer('pointerup',...end)
        expect(crayon.locked).toBe(true)
        return
      }
      pointer('pointermove',...project(point.add(new T.Vector3(.4,0,0))))
      expect(crayon.destination[0]).toBeCloseTo(x+.4,4)
      expect(crayon.destination[2]).toBeCloseTo(z,4)
      return
    }
    expect(Math.hypot(crayon.destination[0]-x,crayon.destination[2]-z)).toBeLessThan(.01)
    if(mode==='wheel')expect(crayon.destination[1]).toBeCloseTo(y+.2)
    pointer('pointerup',...mouth)
    const at=crayon.body.translation()
    expect(crayon.locked).toBe(false)
    expect(Math.hypot(at.x-x,at.z-z)).toBeLessThan(.01)
    if(mode==='regrab'){
      for(let n=0;n<120;n++)sim.step()
      ui.render()
      pointer('pointerdown',...project(offCenter()))
      vi.advanceTimersByTime(650)
      input.sync()
      expect(input.gesture).toBe('carry')
      sim.step()
      ui.render()
      pointer('pointermove',...mouth)
      pointer('pointerup',...mouth)
      expect(crayon.locked).toBe(true)
    }
  })

it.each(['wheel','helper'].flatMap(device=>['release','repeat','resume','raising','past-deadline'].map(mode=>({device,mode}))))(
  'CA08 rejects hidden height changes over the sky, $device $mode',({device,mode})=>{
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance']})
    const {pointer,orbit,ui,sim,project,input,wheel}=sceneInput(true,[{
      id:'book-red',prefab:'book@1',position:[-.75,.11,1.55],size:[1.35,.22,1.9],rotation:[0,-18,0],
      physics:{type:'dynamic',mass:.42,pushable:true,lockRotation:false},
      behaviors:[{type:'drag',plane:'XZ',gesture:'pushLift',canPush:true,carryHeight:.65,maxPushForce:10.08,
        releaseSpeed:0,liftMode:'vertical'}]
    }],[],180,undefined,'natural@1',{width:390,height:844,art:true})
    orbit.rotate(0,-200)
    expect(orbit.read().pitch).toBe(28)
    ui.render()
    const book=sim.items[1]
    const [x,y]=project(new T.Vector3(-.75,.22,1.55))
    const rising=mode==='raising'||mode==='past-deadline'
    pointer('pointerdown',x,y)
    vi.advanceTimersByTime(rising?550:650)
    input.sync()
    sim.step()
    ui.render()
    expect(input.gesture).toBe('carry')
    const h=book.body.translation().y
    expect(h).toBeCloseTo(rising?.25:.65,4)
    expect(ui.aim({clientX:x,clientY:1}).direction.y).toBeGreaterThan(-.05)
    pointer('pointermove',x,1)
    if(device==='wheel')wheel(-500)
    else{
      pointer('pointerdown',315,550,2)
      pointer('pointermove',315,450,2)
    }
    vi.advanceTimersByTime(mode==='past-deadline'?150:50)
    input.sync()
    expect(book.destination[1]).toBeCloseTo(h,4)
    pointer('pointermove',x,y)
    if(mode==='past-deadline'){
      // No second move, wheel or up should be needed to complete a timed lift.
      input.sync()
      sim.step()
      expect(book.body.translation().y).toBeCloseTo(.65,4)
      expect(input.carryHeight).toBeCloseTo(.65,4)
      expect(Math.hypot(book.body.translation().x+.75,book.body.translation().z-1.55)).toBeLessThan(.01)
      pointer('pointerup',x,y)
      expect(book.body.translation().y).toBeCloseTo(.65,4)
      return
    }
    if(mode==='release'){
      pointer('pointerup',x,y)
      expect(book.body.translation().y).toBeCloseTo(.65,4)
      return
    }
    if(mode==='repeat')pointer('pointermove',x,y)
    if(rising){
      // The pending lift still uses the original 500 + 150 ms deadline.
      input.sync()
      expect(book.destination[1]).toBeCloseTo(.51,4)
      vi.advanceTimersByTime(50)
      input.sync()
    }
    if(mode==='resume'){
      if(device==='wheel')wheel(-50)
      else pointer('pointermove',315,440,2)
    }
    expect(book.destination[1]).toBeCloseTo(mode==='resume'?.75:.65,4)
    expect(input.carryHeight).toBeCloseTo(mode==='resume'?.75:.65,4)
    expect(Math.hypot(book.destination[0]+.75,book.destination[2]-1.55)).toBeLessThan(.01)
    pointer('pointerup',x,y)
  })

it('CA10 a painted DPR change cannot reactivate an old pending lift',()=>{
  const {pointer,ui,input,captured,x,y}=pushLift(true,[0,0],0,true,undefined,'mild@1')
  pointer('pointerdown',x,y)
  expect(input.gesture).toBe('pending')
  vi.stubGlobal('devicePixelRatio',2)
  ui.render()
  vi.advanceTimersByTime(510)
  expect(input.pressed).toBeUndefined()
  expect(captured.size).toBe(0)
})

it('CA08 leaving the interactive plane drops the point driver before the next force budget',()=>{
  const {x,y,pointer,sim,input,captured}=pushLift(true,[0,-200],0,true,undefined,'natural@1')
  pointer('pointerdown',x,y)
  pointer('pointermove',x+20,y)
  expect(input.gesture).toBe('push')
  pointer('pointermove',x,2)
  expect(input.pressed).toBeUndefined()
  expect(captured.size).toBe(0)
  sim.step()
  expect(sim.pushes).toHaveLength(0)
})

it.each([true,false])('CA08 recovers only timed height on a new ray after the deadline, vertical=%s',vertical=>{
  const time=new ControlledTime(),clock=new PlayClock(0,1/60,.35)
  const {x,y,pointer,input,sim,ui,o,wheel}=pushLift(true,[0,-200],0,vertical,time,'natural@1')
  const advance=(ms:number)=>time.advance(ms*3,clock,()=>{
    input.cancelStale()
    sim.step()
    input.sync()
    return false
  },()=>ui.render())
  pointer('pointerdown',x,y)
  advance(550)
  pointer('pointermove',x,2)
  wheel(-450)
  advance(700)
  const [px,py,pz]=o.destination
  expect(py).toBeLessThan(1)
  pointer('pointermove',x-50,y+10)
  advance(735)
  const p=o.body.translation()
  expect(p.y).toBeCloseTo(1.2,4)
  expect(Math.hypot(p.x-px,p.z-pz)).toBeLessThan(.001)
  pointer('pointerup',x-50,y+10)
  expect(Math.hypot(o.body.translation().x-px,o.body.translation().z-pz)).toBeLessThan(.001)
})

it.each(['sky','stale-up','stale-paint','early-return'])(
  'CA08 CA10 %s cannot spend pending inputs on an invalid release',mode=>{
    const {x,y,pointer,sim,ui,input,o,captured,canvas,wheel}=pushLift(true,[0,-200],0,true,undefined,'natural@1')
    let left=0
    Object.assign(canvas,{getBoundingClientRect:()=>({left,top:0,width:800,height:600})})
    pointer('pointerdown',x,y)
    vi.advanceTimersByTime(550)
    input.sync()
    sim.step()
    ui.render()
    const at=o.body.translation()
    pointer('pointermove',x,2)
    wheel(-300)
    vi.advanceTimersByTime(mode==='early-return'?50:150)
    input.sync()
    expect(o.destination[1]).toBeCloseTo(at.y,4)
    if(mode==='early-return'){
      pointer('pointermove',x-50,y+10)
      expect(o.destination[1]).toBeCloseTo(.3+.9*20/27,4)
      expect(Math.hypot(o.destination[0]-at.x,o.destination[2]-at.z)).toBeLessThan(.001)
      vi.advanceTimersByTime(50)
      input.sync()
      sim.step()
      expect(o.body.translation().y).toBeCloseTo(1.2,4)
      pointer('pointerup',x-50,y+10)
    }else{
      if(mode!=='sky')left=40
      if(mode==='stale-paint'){
        input.cancelStale()
        ui.render()
        expect(captured.size).toBe(0)
      }
      pointer('pointerup',x,mode==='sky'?2:y)
      expect(o.body.translation()).toEqual(at)
    }
    expect(input.pressed).toBeUndefined()
    expect(captured.size).toBe(0)
    expect(o.body.linvel()).toMatchObject({x:0,z:0})
  })

it.each(profiles)('CA10 %s cancels a translated canvas before its next impulse or paint',profile=>{
  const {x,y,pointer,sim,input,captured,canvas,ui,orbit}=pushLift(true,[0,0],0,true,undefined,profile)
  let left=0
  Object.assign(canvas,{getBoundingClientRect:()=>({left,top:0,width:800,height:600})})
  pointer('pointerdown',x,y)
  pointer('pointermove',x+26,y)
  expect(input.gesture).toBe('push')
  left=40
  input.cancelStale()
  sim.step()
  input.sync()
  expect(sim.pushes).toHaveLength(0)
  expect(captured.size).toBe(0)
  left=0
  ui.render()
  pointer('pointerdown',10,10)
  pointer('pointermove',30,10)
  input.cancelStale()
  pointer('pointermove',52,10)
  expect(captured.size).toBe(1)
  expect(orbit.read().yaw).toBeCloseTo(-42*.32)
  left=40
  input.cancelStale()
  expect(captured.size).toBe(0)
})

// Measure the normal in CSS pixels at the actual off-centre grip. In a
// perspective view it need not project back to the locked world axis.
function framedRail(profile:LensProfile,axis:'x'|'z',yaw:number,device:string,atEnd=false){
  const x=axis==='x'
  const at=(n:number):[number,number,number]=>x?[2+n,.285,1.5]:[2.5,.285,n]
  const {input,project,pointer,sim,orbit,ui,captured}=sceneInput(false,[{
    id:'car',prefab:'box@1',size:[.95,.37,.95],position:at(0),
    physics:{type:'kinematic',translations:[x,false,!x]},
    behaviors:[{type:'drag',plane:'XZ',rail:x?[0,atEnd?2:3,1]:[-2,atEnd?0:1,1]}]
  },wall(new T.Vector3(...at(-1)),[.95,.37,.95])],[],180,undefined,profile,{width:360,height:800,art:true})
  orbit.pose({yaw,pitch:68,zoom:1})
  ui.render()
  const car=sim.items[1]
  const grip=(n:number)=>new T.Vector2(...project(new T.Vector3(...at(n)).add(new T.Vector3(.27,.185,-.19))))
  const along=grip(1).sub(grip(0)).normalize()
  const normal=new T.Vector2(-along.y,along.x)
  const send=(type:string,n=0,drift=0)=>{
    const p=grip(n).addScaledVector(normal,drift)
    pointer(type,p.x,p.y,1,device)
    if(type==='pointerdown')expect(input.pressed).toBe(car)
  }
  return {send,input,sim,car,captured,ui,orbit,start:at(0)[x?0:2]}
}

it.each(profiles.flatMap(profile=>[
  {profile,axis:'x',yaw:0,device:'touch',drift:-24,steps:1,atEnd:true},
  {profile,axis:'x',yaw:0,device:'mouse',drift:60,steps:1,atEnd:true},
  {profile,axis:'x',yaw:0,device:'touch',drift:-180,steps:12,atEnd:false},
  {profile,axis:'z',yaw:0,device:'mouse',drift:60,steps:1,atEnd:false},
  {profile,axis:'z',yaw:-45,device:'touch',drift:120,steps:8,atEnd:false},
  {profile,axis:'x',yaw:-45,device:'mouse',drift:-24,steps:8,atEnd:true}
] as const))('CA11 $profile $device $axis yaw=$yaw ignores $drift px normal to the rail',({
  profile,axis,yaw,device,drift,steps,atEnd
})=>{
  const {send,input,sim,car,captured,start}=framedRail(profile,axis,yaw,device,atEnd)
  send('pointerdown')
  let travel=0
  for(let i=1;i<=steps;i++){
    send('pointermove',0,drift*i/steps)
    sim.step()
    expect(input.railNotice).toBeUndefined()
    travel=Math.max(travel,Math.abs(car.body.translation()[axis]-start))
  }
  send('pointerup',0,drift)
  expect(input.railNotice).toBeUndefined()
  expect(sim.moves).toBe(0)
  expect(travel).toBeLessThan(1e-5)
  expect(sim.undoRail()).toBe(false)
  expect(car.dragging).toBe(false)
  expect(captured.size).toBe(0)
})

it.each(profiles.flatMap(profile=>[
  {profile,axis:'x',yaw:0,device:'mouse'},
  {profile,axis:'z',yaw:-45,device:'touch'}
] as const))('CA11 $profile $axis distinguishes blocked, end and free travel with undo',({profile,axis,yaw,device})=>{
  const {send,input,sim,car,start}=framedRail(profile,axis,yaw,device)
  for(const [n,notice,moves] of [[-1,'blocked',0],[1.4,'end',1],[.7,undefined,1]] as const){
    send('pointerdown')
    send('pointermove',n)
    sim.step()
    expect(input.railNotice).toBe(notice)
    const reached=car.body.translation()[axis]
    if(!notice)expect(reached-start).toBeCloseTo(n,5)
    send('pointermove',n,-55)
    sim.step()
    expect(car.body.translation()[axis]).toBeCloseTo(reached,5)
    send('pointerup',n,38)
    expect(input.railNotice).toBe(notice)
    expect(sim.moves).toBe(moves)
    expect(car.body.translation()[axis]).toBeCloseTo(start+moves,5)
    expect(sim.undoRail()).toBe(!!moves)
    expect(sim.moves).toBe(0)
    expect(car.body.translation()[axis]).toBeCloseTo(start,5)
  }
})

it.each(profiles)('CA11 %s never spends blocked travel on a perpendicular swipe after reversing',profile=>{
  const {send,input,sim,car}=framedRail(profile,'z',-45,'mouse')
  send('pointerdown')
  send('pointermove',-1)
  expect(input.railNotice).toBe('blocked')
  send('pointermove',-.6)
  sim.step()
  const resumed=car.body.translation().z
  expect(resumed).toBeGreaterThan(0)
  expect(resumed).toBeLessThan(.5)
  for(const drift of [60,-60,0]){
    send('pointermove',-.6,drift)
    sim.step()
    expect(car.body.translation().z).toBeCloseTo(resumed,5)
    expect(input.railNotice).toBeUndefined()
  }
  send('pointerup',-.6)
  expect(sim.moves).toBe(0)
})

it('CA10/CA11 cancels a rail move on a stale view and accepts the next fresh press',()=>{
  const {send,sim,ui,orbit,captured,car,start}=framedRail('natural@1','x',-45,'touch')
  send('pointerdown')
  send('pointermove',.8)
  sim.step()
  expect(car.body.translation().x).toBeCloseTo(start+.8,5)
  orbit.rotate(50,0)
  ui.render()
  send('pointerup',.8)
  expect(captured.size).toBe(0)
  expect(sim.moves).toBe(0)
  expect(car.body.translation().x).toBeCloseTo(start,5)
  ui.render()
  send('pointerdown')
  send('pointerup',.8)
  expect(sim.moves).toBe(1)
})

it.each([true,false])('rail cue distinguishes a stop from a blocker, x-axis=%s',alongX=>{
  const at=(n:number):[number,number,number]=>alongX?[n,.2,2]:[2,.2,n]
  const {input,project,pointer,sim}=sceneInput(false,[{
    id:'car',prefab:'box@1',size:[.8,.35,.8],position:at(0),
    physics:{type:'kinematic',translations:[alongX,false,!alongX]},
    behaviors:[{type:'drag',plane:'XZ',rail:[-1,2,1]}]
  },{
    id:'barrier',prefab:'box@1',size:[.8,.35,.8],position:at(1),physics:{type:'fixed'}
  }])
  const [x,y]=project(new T.Vector3(...at(0)))
  const go=(type:string,n:number)=>pointer(type,x+(alongX?n:0),y+(alongX?0:n))
  go('pointerdown',0)
  pointer('pointermove',x+(alongX?0:40),y+(alongX?40:0))
  expect(input.railNotice).toBeUndefined()
  go('pointermove',130)
  expect(input.railNotice).toBe('blocked')
  go('pointerup',130)
  sim.step()
  expect(sim.moves).toBe(0)
  expect(input.railNotice).toBe('blocked')
  const clock=vi.spyOn(performance,'now').mockReturnValue(performance.now()+900)
  try{expect(input.railNotice).toBeUndefined()}finally{clock.mockRestore()}
  go('pointerdown',0)
  expect(input.railNotice).toBeUndefined()
  go('pointermove',-150)
  expect(input.railNotice).toBe('end')
  go('pointercancel',-150)
  expect(input.railNotice).toBeUndefined()
  expect(sim.moves).toBe(0)
})

it('a second finger cancels a rail drag and restores the initial stop without charging a move',()=>{
  const {sim,input,project,pointer,captured}=sceneInput(false,[{
    id:'car',prefab:'box@1',size:[.8,.35,1],position:[2,.2,0],
    physics:{type:'kinematic',translations:[false,false,true]},
    behaviors:[{type:'drag',plane:'XZ',rail:[-2,2,1]}]
  }])
  const [x,y]=project(new T.Vector3(2,.2,0))
  pointer('pointerdown',x,y)
  pointer('pointermove',x,y+85)
  sim.step()
  expect(sim.items[1].body.translation().z).toBeGreaterThan(.6)
  pointer('pointerdown',x+50,y,2)
  pointer('pointerup',x,y+85)
  sim.step()
  expect(sim.moves).toBe(0)
  expect(sim.items[1].body.translation().z).toBeCloseTo(0)
  expect(input.pressed).toBeUndefined()
  expect(captured.size).toBe(0)
})

it('fixed-camera kinematic lift preserves original XZ waypoints through release',()=>{
  const {ui,sim,project,pointer}=sceneInput(false)
  Object.assign(ui,{orbit:undefined})
  const o=sim.items[0]
  pointer('pointerdown',...project(new T.Vector3(0,.15,0)))
  sim.step()
  expect(o.body.translation().z).toBeCloseTo(0,4)
  const goal=project(new T.Vector3(1,.15,-1))
  pointer('pointermove',...goal)
  sim.step()
  expect(o.body.translation().y).toBeCloseTo(.7,4)
  expect(o.body.translation().z).toBeCloseTo(-1,4)
  pointer('pointerup',...goal)
  sim.step()
  expect(o.body.translation().x).toBeCloseTo(1,4)
  expect(o.body.translation().z).toBeCloseTo(-1,4)
})

function pushLift(perspective=false,rotate:[number,number]=[0,0],z=0,vertical=false,time?:ControlledTime,profile?:LensProfile){
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance']})
  const view=sceneInput(perspective,[
    {id:'piece',prefab:'box@1',position:[2,.3,z],size:[.6,.6,.6],
      physics:{type:'dynamic',pushable:true,lockRotation:false},
      behaviors:[{type:'drag',plane:'XZ',gesture:'pushLift',canPush:true,maxPushForce:20,carryHeight:1.2,
        ...(vertical?{liftMode:'vertical',releaseSpeed:.35}:{})}]},
    {id:'floor',prefab:'box@1',position:[0,-.25,0],size:[8,.5,7],physics:{type:'fixed'}}
  ],[],vertical?180:110,time,profile)
  view.orbit.rotate(...rotate)
  view.ui.render()
  const local=new T.Vector3(.08,.3,.03)
  const anchor=()=>view.project(view.bodies[1].localToWorld(local.clone()))
  const [x,y]=anchor()
  return {...view,x,y,anchor,o:view.sim.items[1]}
}

it.each(profiles.flatMap(profile=>['mouse','touch'].flatMap(kind=>[false,true].map(push=>({profile,kind,push})))))(
  'CA09/10 $profile $kind boundary at 499/500 ms and lift, push=$push',({profile,kind,push})=>{
    const {x,y,pointer,input,sim,ui,o,orbit,project}=pushLift(false,[135,0],0,true,undefined,profile)
    const dx=kind==='touch'?8:4
    const pose=orbit.read()
    pointer('pointerdown',x,y,1,kind)
    pointer('pointermove',x+dx,y,1,kind)
    vi.advanceTimersByTime(499)
    expect(input.gesture).toBe('pending')
    if(push)pointer('pointermove',x+dx+1,y,1,kind)
    vi.advanceTimersByTime(1)
    expect(input.gesture).toBe(push?'push':'carry')
    vi.advanceTimersByTime(1)
    input.sync()
    expect(input.gesture).toBe(push?'push':'carry')
    vi.advanceTimersByTime(149)
    input.sync()
    sim.step()
    ui.render()
    if(!push){
      const point=()=>new T.Vector3().copy(o.body.translation())
      expect(point().distanceTo(new T.Vector3(2,1.2,0))).toBeLessThan(.01)
      if(kind==='touch'){
        pointer('pointerdown',100,120,2)
        pointer('pointermove',100,100,2)
        pointer('pointerup',100,100,2)
        sim.step()
        ui.render()
        expect(point().distanceTo(new T.Vector3(2,1.4,0))).toBeLessThan(.01)
      }
      const goal=project(new T.Vector3(1.13,.6,.4))
      pointer('pointermove',...goal,1,kind)
      sim.step()
      ui.render()
      expect(point().distanceTo(new T.Vector3(1.05,kind==='touch'?1.4:1.2,.37))).toBeLessThan(.01)
      pointer('pointerup',...goal,1,kind)
    }else{
      pointer('pointerup',x+dx+1,y,1,kind)
    }
    expect(orbit.read()).toEqual(pose)
    expect(input.pressed).toBeUndefined()
  })

const carryLenses=[{perspective:false,profile:undefined},{perspective:true,profile:undefined},
  ...profiles.map(profile=>({perspective:profile!=='parallel@1',profile}))]
it.each(carryLenses.flatMap(lens=>Array.from({length:8},(_,i)=>({
  ...lens,yaw:i*45,dy:[-150,0,170][i%3],zoom:[.75,1,1.8][i%3]
}))))('I36–40 I47 I52 vertical carry, yaw=$yaw, perspective=$perspective, profile=$profile',({perspective,profile,yaw,dy,zoom})=>{
  const {anchor,orbit,pointer,input,sim,ui,o,wheel,project}=pushLift(perspective,[-yaw/.32,dy],0,true,undefined,profile)
  orbit.scale(zoom)
  ui.render()
  const [x,y]=anchor(),view=orbit.read()
  const check=(x:number,y:number,z:number)=>{
    sim.step()
    ui.render()
    expect(new T.Vector3().copy(o.body.translation()).distanceTo(new T.Vector3(x,y,z))).toBeLessThan(.001)
  }
  pointer('pointerdown',x,y)
  pointer('pointermove',x+3,y+4)
  vi.advanceTimersByTime(700)
  input.sync()
  check(2,1.2,0)
  expect(input.carryPointer).toEqual({clientX:x+3,clientY:y+4})
  wheel(-125)
  check(2,1.45,0)
  pointer('pointerdown',100,120,2)
  pointer('pointermove',100,145,2)
  check(2,1.2,0)
  pointer('pointerup',100,145,2)
  // Project the original off-centre surface point at the intended XZ
  // displacement. The carry height must never enter the pointer target.
  const to=project(new T.Vector3(1.68,.6,.33))
  pointer('pointermove',...to)
  if(profile){
    // At low pitch and small scales the same half-metre gesture may fall
    // inside the 8 CSS px touch dead zone. Check that position first, then
    // deliberately cross the threshold and return to the original target.
    if(Math.hypot(to[0]-x,to[1]-y)<=8)check(2,1.2,0)
    else check(1.6,1.2,.3)
    const far=project(new T.Vector3(.88,.6,.93))
    expect(Math.hypot(far[0]-x,far[1]-y)).toBeGreaterThan(8)
    pointer('pointermove',...far)
    check(.8,1.2,.9)
    pointer('pointermove',...to)
  }
  check(1.6,1.2,.3)
  wheel(150)
  check(1.6,.9,.3)
  expect(orbit.read()).toEqual(view)
  pointer('pointerup',...to)
  expect(input.carryPointer).toBeUndefined()
})

it.each([['mouse',3],['touch',7]] as const)('I37 I38 unintentional %s movement cannot change the landing point',(kind,dx)=>{
  const {x,y,pointer,input,sim,o}=pushLift(false,[0,-160],0,true)
  pointer('pointerdown',x,y,1,kind)
  pointer('pointermove',x,y+dx,1,kind)
  vi.advanceTimersByTime(700)
  input.sync()
  sim.step()
  expect(o.body.translation().y).toBeCloseTo(1.2)
  pointer('pointerup',x,y-dx,1,kind)
  expect(o.body.linvel()).toMatchObject({x:0,z:0})
  for(let i=0;i<120;i++)sim.step()
  const p=o.body.translation()
  expect(Math.hypot(p.x-2,p.z)).toBeLessThan(.02)
  expect(p.y).toBeCloseTo(.3,2)
})

it('I39 I52 rejects a near-horizontal ray without consuming prior travel on release',()=>{
  const {x,y,pointer,input,sim,o,ui,wheel}=pushLift(true,[130,-100],0,true)
  pointer('pointerdown',x,y)
  vi.advanceTimersByTime(700)
  input.sync()
  sim.step()
  vi.spyOn(ui,'aim').mockReturnValue(new T.Ray(new T.Vector3(0,1,0),new T.Vector3(1,-.0001,0).normalize()))
  pointer('pointermove',x,y-160)
  wheel(-100)
  pointer('pointerup',x,y-160)
  expect(o.body.translation().x).toBeCloseTo(2)
  expect(o.body.translation().z).toBeCloseTo(0)
  expect(o.body.translation().y).toBeCloseTo(1.4)
  expect(o.body.linvel()).toMatchObject({x:0,z:0})
  sim.step()
  expect(o.resetting).toBe(false)
})

it.each(['resize','orientationchange','before-resize','canvas-offset'].flatMap(event=>['pending','push','carry','pinch'].map(mode=>({event,mode}))))(
  'I48 I49 $event clears $mode before a stale pointerup',({event,mode})=>{
    const {x,y,pointer,input,sim,orbit,captured,o,ring,canvas}=pushLift(false,[160,10],0,true)
    let left=0
    if(event==='canvas-offset')Object.assign(canvas,{getBoundingClientRect:()=>({left,top:0,width:800,height:600})})
    if(mode==='pinch'){
      pointer('pointerdown',10,10)
      pointer('pointerdown',100,10,2)
    }else{
      pointer('pointerdown',x,y)
      if(mode==='push')pointer('pointermove',x+40,y)
      if(mode==='carry'){
        vi.advanceTimersByTime(700)
        input.sync()
        sim.step()
        pointer('pointermove',x+40,y)
        sim.step()
        pointer('pointerdown',100,10,2)
        expect(captured.size).toBe(2)
      }
      expect(input.gesture).toBe(mode)
    }
    const pose=orbit.read(),pos=o.body.translation()
    if(event==='canvas-offset')left=140
    else vi.stubGlobal('innerWidth',560)
    if(event==='orientationchange'||event==='resize'){
      window.dispatchEvent(new Event(event))
      expect(captured.size).toBe(0)
      pointer('pointermove',x+150,y)
    }
    pointer('pointerup',x+150,y)
    vi.advanceTimersByTime(800)
    expect(input.gesture).toBe('idle')
    expect(input.carryPointer).toBeUndefined()
    expect(o.dragging).toBe(false)
    expect(captured.size).toBe(0)
    if(mode!=='pinch')expect(ring.remove).toHaveBeenCalledOnce()
    expect(orbit.read()).toEqual(pose)
    expect(o.body.translation()).toEqual(pos)
  })

it.each([['mouse',4],['touch',8]] as const)('I21/I23 pushes only beyond %s tolerance, then never lifts', (kind,limit)=>{
  const {x,y,input,pointer,sim,o,ring,feedback,orbit,wheel}=pushLift()
  const pose=orbit.read()
  pointer('pointerdown',x,y,1,kind)
  pointer('pointermove',x+limit,y,1,kind)
  expect(input.gesture).toBe('pending')
  expect(o.dragging).toBe(false)
  vi.advanceTimersByTime(499)
  pointer('pointermove',x+limit+1,y,1,kind)
  expect(input.gesture).toBe('push')
  expect(o.body.isDynamic()).toBe(true)
  expect(o.dragging).toBe(true)
  expect(ring.remove).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  pointer('pointermove',x+80,y,1,kind)
  wheel(100)
  for(let i=0;i<6;i++){sim.step();input.sync()}
  vi.advanceTimersByTime(600)
  expect(o.body.translation().x).toBeGreaterThan(2)
  expect(input.gesture).toBe('push')
  expect(orbit.read()).toEqual(pose)
  pointer('pointerup',x+80,y,1,kind)
  expect(input.gesture).toBe('idle')
  expect(o.dragging).toBe(false)
  expect(feedback.play).not.toHaveBeenCalled()
})

function controlledLift(){
  const time=new ControlledTime(),clock=new PlayClock(0,1/60,.35)
  const view=pushLift(false,[0,0],0,true,time)
  const advance=(units:number)=>time.advance(units,clock,()=>{
    view.sim.step()
    view.input.sync()
    return false
  },()=>view.ui.render())
  return {...view,time,advance}
}

it.each([499,500,501])('AT05 ignores real hold time and honors logical %d ms from a fractional start',ms=>{
  const {advance,x,y,input,pointer,o,captured}=controlledLift()
  advance(2)
  pointer('pointerdown',x,y)
  vi.advanceTimersByTime(2000)
  expect(input.gesture).toBe('pending')
  expect(input.liftProgress).toBe(0)
  advance(2+ms*3)
  expect(input.gesture).toBe(ms===499?'pending':'carry')
  if(ms>=500){
    advance(2+650*3)
    // The final interpolated command lands between physics ticks.
    expect(o.destination[1]).toBeCloseTo(1.2,6)
    advance(2000)
    expect(o.body.translation().y).toBeCloseTo(1.2)
  }
  pointer('pointerup',x,y)
  expect(input.gesture).toBe('idle')
  expect(captured.size).toBe(0)
})

it.each([['mouse',4],['touch',8]] as const)('AT05 %s beyond jitter threshold pushes even after a wall-clock stall',(kind,limit)=>{
  const {x,y,pointer,advance,input}=controlledLift()
  pointer('pointerdown',x,y,1,kind)
  vi.advanceTimersByTime(700)
  advance(1497)
  pointer('pointermove',x+limit,y,1,kind)
  expect(input.gesture).toBe('pending')
  pointer('pointermove',x+limit+1,y,1,kind)
  advance(3000)
  expect(input.gesture).toBe('push')
  pointer('pointercancel',x,y,1,kind)
  expect(input.gesture).toBe('idle')
})

it.each(['blur','resize','abort'])('AT05 %s cancels logical alarms on a held pointer',kind=>{
  const {x,y,pointer,advance,input,controller,feedback,captured}=controlledLift()
  pointer('pointerdown',x,y)
  advance(1497)
  if(kind==='abort')controller.abort()
  else window.dispatchEvent(new Event(kind))
  advance(2500)
  expect(captured.size).toBe(0)
  expect(input.gesture).toBe('idle')
  expect(feedback.play).not.toHaveBeenCalled()
})

it.each([499,500,501])('I22/I23 short tap versus carry at %d ms',ms=>{
  const {x,y,input,pointer,o,ring,append,captured,feedback}=pushLift()
  const start=o.body.translation()
  pointer('pointerdown',x,y)
  expect(append).toHaveBeenCalledWith(ring)
  vi.advanceTimersByTime(250)
  input.sync()
  expect(input.liftProgress).toBe(.5)
  expect(ring.style.setProperty).toHaveBeenCalledWith('--angle','180deg')
  vi.advanceTimersByTime(ms-250)
  expect(input.gesture).toBe(ms<500?'pending':'carry')
  expect(o.dragging).toBe(ms>=500)
  expect(ring.remove).toHaveBeenCalledTimes(ms<500?0:1)
  expect(feedback.play).toHaveBeenCalledTimes(ms<500?0:1)
  pointer('pointerup',x,y)
  vi.advanceTimersByTime(1000)
  expect(o.dragging).toBe(false)
  if(ms<500)expect(o.body.translation()).toEqual(start)
  expect(input.gesture).toBe('idle')
  expect(input.liftProgress).toBe(0)
  expect(captured.size).toBe(0)
  expect(ring.remove).toHaveBeenCalledOnce()
})

it.each(['pointermove','pointerup'])('I22 a queued %s before 500 ms cannot become a lift on a slow frame',event=>{
  const {x,y,pointer,input,feedback}=pushLift()
  pointer('pointerdown',x,y)
  const slow=vi.spyOn(performance,'now').mockReturnValue(540)
  try{
    pointer(event,x+(event==='pointermove'?12:0),y,1,'touch',490)
    expect(input.gesture).toBe(event==='pointermove'?'push':'idle')
    expect(feedback.play).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  }finally{slow.mockRestore()}
})

it('I24 suppresses a touch callout only while holding the object',()=>{
  const {x,y,pointer,canvas,input}=pushLift()
  const menu=()=>canvas.dispatchEvent(new Event('contextmenu',{cancelable:true}))
  expect(menu()).toBe(true)
  pointer('pointerdown',x,y)
  expect(menu()).toBe(false)
  vi.advanceTimersByTime(500)
  expect(menu()).toBe(false)
  pointer('pointerdown',10,10,2)
  pointer('lostpointercapture',10,10,2)
  pointer('pointermove',10,90,2)
  expect(input.carryHeight).toBe(1.2)
  pointer('pointerup',x,y)
  expect(menu()).toBe(true)
})

it('I34 cannot lift an object that moved away during the wait',()=>{
  const {x,y,pointer,input,captured,o,ui,ring}=pushLift()
  pointer('pointerdown',x,y)
  o.body.setTranslation({x:3,y:.3,z:0},true)
  ui.render()
  vi.advanceTimersByTime(500)
  expect(input.gesture).toBe('idle')
  expect(o.dragging).toBe(false)
  expect(captured.size).toBe(0)
  expect(ring.remove).toHaveBeenCalledOnce()
})

it('I32 a lift at the near edge reaches full height after moving inwards',()=>{
  const {x,y,pointer,input,sim,ui,o,anchor}=pushLift(false,[0,0],3.2)
  pointer('pointerdown',x,y)
  vi.advanceTimersByTime(700)
  input.sync()
  sim.step()
  ui.render()
  expect(input.gesture).toBe('carry')
  expect(o.body.translation().z).toBeCloseTo(3.5)
  expect(o.body.translation().y).toBeLessThan(1.2)
  pointer('pointermove',x,y-80)
  sim.step()
  ui.render()
  expect(o.body.translation().y).toBeCloseTo(1.2)
  expect(anchor()[1]).toBeCloseTo(y-80)
  expect(o.resetting).toBe(false)
})

it.each([{perspective:false,dy:0},{perspective:true,dy:30},{perspective:true,dy:-150}])(
  'I24/I32 smooth pickup holds the same anchor through height changes, perspective=$perspective, dy=$dy',({perspective,dy})=>{
    const {x,y,input,pointer,sim,ui,wheel,o,anchor,orbit,captured}=pushLift(perspective,[dy?75:0,dy])
    const pose=orbit.read()
    pointer('pointerdown',x,y)
    wheel(-300)
    vi.advanceTimersByTime(500)
    expect(input.gesture).toBe('carry')
    let last=o.body.translation().y
    for(let i=1;i<=6;i++){
      vi.advanceTimersByTime(25)
      input.sync()
      sim.step()
      ui.render()
      const height=o.body.translation().y
      expect(height).toBeGreaterThan(last)
      expect(height-last).toBeLessThan(.25)
      last=height
      const [sx,sy]=anchor()
      expect(Math.hypot(sx-x,sy-y)).toBeLessThan(.01)
    }
    expect(last).toBeCloseTo(1.2)
    wheel(-100)
    expect(input.carryHeight).toBeCloseTo(1.4)
    wheel(-2400)
    expect(input.carryHeight).toBe(6)
    wheel(2300)
    expect(input.carryHeight).toBeCloseTo(1.4)
    pointer('pointerdown',80,100,2)
    pointer('pointermove',80,120,2)
    expect(input.carryHeight).toBeCloseTo(1.2)
    pointer('pointerup',80,120,2)
    expect(captured.size).toBe(1)
    pointer('pointermove',x-20,y-40)
    sim.step()
    ui.render()
    const [sx,sy]=anchor()
    expect(Math.hypot(sx-x+20,sy-y+40)).toBeLessThan(.01)
    expect(orbit.read()).toEqual(pose)
    pointer('pointerup',x-20,y-40)
    wheel(-100)
    expect(orbit.read().zoom).toBeGreaterThan(pose.zoom)
  })

it.each(['pending','push','carry'].flatMap(mode=>
  ['blur','pointercancel','lostpointercapture','pause','abort'].map(event=>({mode,event}))))(
  'I34 $event clears $mode timers, capture, UI and control',({mode,event})=>{
    const {x,y,input,pointer,o,controller,ring,captured,pause}=pushLift()
    pointer('pointerdown',x,y)
    if(mode==='push')pointer('pointermove',x+20,y)
    if(mode==='carry'){
      vi.advanceTimersByTime(550)
      pointer('pointerdown',10,50,2)
    }
    expect(input.gesture).toBe(mode)
    if(event==='blur')window.dispatchEvent(new Event('blur'))
    else if(event==='pause'){pause();input.sync()}
    else if(event==='abort')controller.abort()
    else pointer(event,x,y)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(input.gesture).toBe('idle')
    expect(o.dragging).toBe(false)
    expect(captured.size).toBe(0)
    expect(ring.remove).toHaveBeenCalledOnce()
  })

it.each([false,true])('preserves the surface anchor through pickup and translation, perspective=%s',perspective=>{
  const {ui,sim,input,bodies,shadows,orbit,pointer,wheel,project}=sceneInput(perspective)
  orbit.rotate(150,40)
  wheel(-180)
  ui.render()
  const pose=orbit.read()
  const local=new T.Vector3(.34,.15,.32)
  const [x,y]=project(bodies[0].localToWorld(local.clone()))
  pointer('pointerdown',x,y)
  expect(input.pressed).toBe(sim.items[0])
  pointer('pointerdown',20,20,2)
  pointer('pointermove',100,20,2)
  wheel(500)
  pointer('pointerup',100,20,2)
  for(let i=0;i<=12;i++){
    const px=x+i*8,py=y+i*4
    if(i) pointer('pointermove',px,py)
    sim.step()
    ui.render()
    const [sx,sy]=project(bodies[0].localToWorld(local.clone()))
    expect(Math.hypot(sx-px,sy-py)).toBeLessThan(.01)
    if(import.meta.env.MODE==='observe'){
      expect(ui.observe!().grab?.screen[0]).toBeCloseTo(px,2)
      expect(ui.observe!().supports.book.id).toBe('$base')
    }
  }
  expect(shadows[0].position.y).toBeCloseTo(.009,3)
  expect(shadows[0].material.opacity).toBeLessThan(.3)
  expect(orbit.read()).toEqual(pose)
  pointer('pointerup',x+96,y+48)
  expect(sim.items[0].dragging).toBe(false)
  const placed=sim.items[0].body.translation()
  expect(placed.y).toBeCloseTo(.15)
  expect(Math.hypot(placed.x,placed.z)).toBeGreaterThan(.25)
})

it('locks a camera gesture over foreground, bounds tilt, pinch and wheel without a separate reset button',()=>{
  const {sim,orbit,input,pointer,wheel,captured,controller,pause}=sceneInput()
  const initial=orbit.read(),position=sim.items[0].body.translation()
  pointer('pointerdown',10,10)
  pointer('pointermove',12,13)
  expect(orbit.read()).toEqual(initial)
  pointer('pointermove',400,300)
  expect(input.pressed).toBeUndefined()
  expect(orbit.read()).toEqual({yaw:-110,pitch:85,zoom:1})
  pointer('pointerdown',460,300,2)
  pointer('pointermove',560,300,2)
  expect(orbit.read().zoom).toBe(1.8)
  pointer('pointerup',560,300,2)
  expect(captured.size).toBe(0)
  pointer('pointermove',0,0)
  wheel(5000)
  expect(orbit.read()).toEqual({yaw:-110,pitch:85,zoom:.75})
  expect(document.createElement).not.toHaveBeenCalledWith('button')
  expect(sim.items[0].body.translation()).toEqual(position)
  pointer('pointerdown',700,100)
  pointer('pointermove',10,-300)
  expect(orbit.read()).toEqual({yaw:110,pitch:25,zoom:.75})
  pointer('lostpointercapture',10,-300)
  expect(captured.size).toBe(0)
  pause()
  wheel(-100)
  expect(orbit.read()).toEqual({yaw:110,pitch:25,zoom:.75})
  controller.abort()
  expect(captured.size).toBe(0)
})

for(const perspective of [false,true]){
  const mode=perspective?'perspective':'orthographic'
  it(mode+' keeps the player view for a visible victory path',()=>{
    const {ui,orbit}=sceneInput(perspective)
    orbit.rotate(75,20)
    orbit.scale(1.3)
    const before=orbit.read()
    for(const t of [0,.5,1])ui.render({target:'book',to:[1,.15,0],seconds:1},t)
    expect(orbit.read()).toEqual(before)
  })

  it(mode+' frames a moving offset mesh without turning or zooming back in',()=>{
    const {ui,orbit,bodies,project}=sceneInput(perspective)
    orbit.rotate(75,20)
    orbit.scale(1.5)
    const before=orbit.read()
    const mesh=bodies[0]
    mesh.geometry.translate(.5,0,0)
    const vertices=mesh.geometry.attributes.position
    const motion={target:'book',to:[8,.15,-4] as [number,number,number],seconds:2}
    let previous=before.zoom
    for(let step=0;step<=20;step++){
      ui.render(motion,step/10)
      const pose=orbit.read()
      expect(pose.yaw).toBe(before.yaw)
      expect(pose.pitch).toBe(before.pitch)
      expect(pose.zoom).toBeLessThanOrEqual(previous)
      if(step===0)expect(pose.zoom).toBe(before.zoom)
      previous=pose.zoom
      for(let i=0;i<vertices.count;i++){
        const [x,y]=project(mesh.localToWorld(new T.Vector3().fromBufferAttribute(vertices,i)))
        expect(Math.abs(x-400)).toBeLessThanOrEqual(400.0001)
        expect(Math.abs(y-300)).toBeLessThanOrEqual(300.0001)
      }
    }
    expect(previous).toBeLessThan(before.zoom)
    expect(mesh.position.toArray()).toEqual(motion.to)
  })
}

it('cancels camera and object gestures on blur without leaving a captured pointer',()=>{
  const {orbit,pointer,sim,captured,project}=sceneInput()
  pointer('pointerdown',8,8)
  window.dispatchEvent(new Event('blur'))
  pointer('pointermove',200,200)
  expect(orbit.read().yaw).toBe(0)
  pointer('pointerdown',...project(new T.Vector3(0,.3,0)))
  sim.step()
  expect(sim.items[0].dragging).toBe(true)
  window.dispatchEvent(new Event('blur'))
  expect(captured.size).toBe(0)
  expect(sim.items[0].dragging).toBe(false)
  expect(sim.items[0].body.translation().y).toBeCloseTo(.15)
})

it.each([
  {dx:0,up:0,cancel:true},
  {dx:3,up:3,cancel:true},
  {dx:12,up:0,cancel:false},
  {dx:0,up:12,cancel:false}
])('returns a lifted dynamic object after taps only, move=$dx, up=$up',({dx,up,cancel})=>{
  const {sim,pointer,project}=sceneInput(false,[
    {id:'pencil',prefab:'box@1',position:[2,.11,1.93],size:[1.94,.22,.22],
      physics:{type:'dynamic'},behaviors:[{type:'drag',plane:'XZ',lift:.9}]}
  ])
  const pencil=sim.items[1]
  const [x,y]=project(new T.Vector3(2,.22,1.93))
  pointer('pointerdown',x,y)
  sim.step()
  expect(pencil.body.translation().z).toBeCloseTo(2.68)
  if(dx) pointer('pointermove',x+dx,y)
  sim.step()
  pointer('pointerup',x+up,y)
  for(let i=0;i<90;i++) sim.step()
  expect(pencil.dragging).toBe(false)
  expect(pencil.body.translation().z).toBeCloseTo(cancel?1.93:2.68,2)
  expect(pencil.body.translation().x).toBeCloseTo(cancel?2:2+up/100,2)
})

it('places the shadow on the elevated support below the book, ignoring the sensor',()=>{
  const {ui,sim,shadows}=sceneInput(false,[
    {id:'shelf',prefab:'box@1',position:[2,.15,0],size:[1.6,.3,1.6],physics:{type:'fixed'}},
    {id:'floor',prefab:'box@1',position:[0,-.25,0],size:[8,.5,7],physics:{type:'fixed'}}
  ],[{id:'trigger',shape:'box',center:[2,.4,0],size:[2,.1,2]}])
  sim.grab(sim.items[0])
  sim.step()
  sim.move(sim.items[0],[2,.15,0])
  sim.step()
  ui.render()
  expect(shadows[0].visible).toBe(true)
  expect(shadows[0].position.y).toBeCloseTo(.309,3)
  if(import.meta.env.MODE==='observe'){
    const hint=ui.observe!().supports.book
    expect(hint.id).toBe('shelf')
    expect(hint.gap).toBeCloseTo(.25)
  }
})

it('I16 releases at the same wall and settles once at 30, 60 and 120 render frames per second',()=>{
  const results=[30,60,120].map(hz=>{
    const sim=simulate({id:'timing',revision:1,schemaVersion:1,seed:1,scene:{gravity:[0,-9.81,0],template:'studio@1'},
      objects:[
        {id:'piece',prefab:'box@1',position:[-2,.3,0],size:[.6,.6,.6],physics:{type:'dynamic',restitution:0},
          behaviors:[{type:'drag',plane:'XZ',lift:.25}]},
        {id:'wall',prefab:'box@1',position:[.1,1,0],size:[.2,2,3],physics:{type:'fixed'}},
        {id:'ground',prefab:'box@1',position:[0,-.25,0],size:[8,.5,7],physics:{type:'fixed'}}
      ],zones:[],winCondition:{type:'hold',seconds:.5,child:{type:'at',target:'piece',position:[-.3,.3,0],tolerance:.01}},
      onWin:[{type:'showSuccess'}]})
    cleanups.push(()=>sim.dispose())
    const clock=new PlayClock(0,1/60,.35)
    const o=sim.items[0]
    let release=0,land=0
    for(let frame=1;frame<=hz*3;frame++){
      clock.advance(1000*frame/hz+1,()=>{
        sim.step()
        if(release&&!land&&sim.contacts().some(c=>c.from==='piece'&&c.to==='ground')) land=sim.tick
        return !!sim.hold.events
      })
      if(frame===hz/2) expect(sim.grab(o)).toBe(true)
      if(frame===hz*.7) sim.move(o,[2,.3,0])
      if(frame===hz){
        expect(o.body.translation().x).toBeCloseTo(-.3,2)
        expect(o.body.translation().y).toBeCloseTo(.55,2)
        expect(sim.hold.elapsed).toBe(0)
        release=sim.tick
        sim.release(o)
        expect(o.dragging).toBe(false)
      }
    }
    expect(land).toBeGreaterThan(release)
    expect(sim.hold.events).toBe(1)
    expect(sim.tick).toBeGreaterThanOrEqual(release+30)
    return {release,land,win:sim.tick}
  })
  expect(results[1]).toEqual(results[0])
  expect(results[2]).toEqual(results[0])
})
