import {afterEach,expect,it,vi} from 'vitest'
import {Box3,BoxGeometry,Group,Mesh,MeshStandardMaterial,OrthographicCamera,PerspectiveCamera,Ray,Scene,Texture,Vector3} from 'three'
import {railArrows} from './miniatures'
import {PlayClock} from './clock'
import {bindView,checkPassage,disposeTrees,lerpPosition} from './stage'
import {controls} from './input'

afterEach(()=>vi.unstubAllGlobals())

it('keeps a single simulation step per quantized 60 Hz draw after a startup stall',()=>{
  const c=new PlayClock(0,1/60,.35)
  let ticks=0
  const step=()=>{ticks++;return false}
  c.advance(500,step)
  expect(ticks).toBe(9)
  for(let i=1;i<=600;i++){
    const jitter=[0,.2,-.1,.1,-.2][i%5]
    c.advance(500+Math.round(i*10000/60)/10+jitter,step)
    expect(ticks).toBe(9+i)
  }
})

it.each([30,59,120,144])('tracks elapsed time across %s Hz draws after a stall',hz=>{
  const c=new PlayClock(0,1/60,.35)
  let ticks=0
  const step=()=>{ticks++;return false}
  c.advance(500,step)
  for(let i=1;i<=hz*10;i++){
    const tenths=Math.round(i*10000/hz)
    c.advance(500+tenths/10,step)
    // Compare using integer thousandths of a step. At an exact boundary
    // floating subtraction may defer the step to the next draw, never
    // borrow it before it is due or fall behind away from that boundary.
    const remaining=500+tenths*6-(ticks-9)*1000
    expect(remaining).toBeGreaterThanOrEqual(0)
    expect(remaining).toBeLessThanOrEqual(1000)
  }
  expect(ticks).toBe(609)
})

it('retains only actual overrun and never wins before the next whole step',()=>{
  const c=new PlayClock(0,1/60,.35)
  let ticks=0
  const step=()=>++ticks===10
  c.advance(151,step)
  c.advance(166.6,step)
  expect(ticks).toBe(9)
  expect(c.presenting).toBe(false)
  c.advance(166.7,step)
  expect(ticks).toBe(10)
  expect(c.presenting).toBe(true)
  expect(c.elapsed).toBe(0)
})

it('caps each repeated stall and preserves the bounded remainder across pause',()=>{
  const c=new PlayClock(0,1/60,.35)
  let ticks=0
  const step=()=>{ticks++;return false}
  for(let i=1;i<=10;i++){
    c.advance(i*500,step)
    expect(ticks).toBe(9*i)
  }
  c.pause()
  c.advance(9000,step)
  c.resume(10000)
  c.advance(10008,step)
  expect(ticks).toBe(90)
  c.advance(10009,step)
  expect(ticks).toBe(91)
})

it('does not discard an existing larger fractional step on a stall',()=>{
  const c=new PlayClock(0,1/60,.35)
  let ticks=0
  const step=()=>{ticks++;return false}
  c.advance(12,step)
  c.advance(512,step)
  expect(ticks).toBe(9)
  c.advance(517,step)
  expect(ticks).toBe(10)
})

it('pausing freezes simulation and does not accumulate a catch-up burst',()=>{
  const c=new PlayClock(0,1/60,.35),step=vi.fn(()=>false)
  c.advance(17,step)
  c.pause()
  c.advance(2017,step)
  expect(step).toHaveBeenCalledTimes(1)
  c.single(step)
  expect(step).toHaveBeenCalledTimes(2)
  c.resume(2017)
  c.advance(2034,step)
  expect(step).toHaveBeenCalledTimes(3)
})

it('stops immediately on a winning simulation step and measures presentation independently',()=>{
  const c=new PlayClock(0,1/60,5),step=vi.fn(()=>true)
  expect(c.advance(110,step)).toBe(false)
  expect(c.presenting).toBe(true)
  expect(c.elapsed).toBe(0)
  expect(c.advance(2110,step)).toBe(false)
  expect(c.elapsed).toBe(2)
  c.pause()
  c.single(step)
  c.advance(5010,step)
  expect(c.elapsed).toBe(2)
  c.resume(6010)
  expect(c.advance(9009,step)).toBe(false)
  expect(c.advance(9011,step)).toBe(true)
  expect(c.elapsed).toBe(5)
  expect(step).toHaveBeenCalledTimes(1)
})

it('projects an animated endpoint without modifying the source physical pose',()=>{
  const position=new Vector3(-1,1,3)
  const motion={target:'moving',to:[3,1,1] as [number,number,number],seconds:2}
  expect(lerpPosition(position,motion,0).toArray()).toEqual([-1,1,3])
  expect(lerpPosition(position,motion,1).toArray()).toEqual([1,1,2])
  expect(lerpPosition(position,motion,2.001).toArray()).toEqual([3,1,1])
  expect(position.toArray()).toEqual([-1,1,3])
})

it('requires the trailing edge to move strictly beyond the declared plane in either direction',()=>{
  const box=new Box3(new Vector3(-1,-1,-1),new Vector3(1,1,1))
  for(const direction of [1,-1] as const){
    const finish={axis:'z' as const,direction,line:0}
    checkPassage(box,finish,true)
    const touching=box.clone().translate(new Vector3(0,0,direction))
    expect(()=>checkPassage(touching,finish,false)).toThrow('未越过')
    const passed=touching.translate(new Vector3(0,0,direction*.01))
    checkPassage(passed,finish,false)
    expect(()=>checkPassage(passed,finish,true)).toThrow('起点')
  }
})

it('releases shared mesh geometry, material and texture once on disposal',()=>{
  const map=new Texture(), box=new BoxGeometry(), paint=new MeshStandardMaterial({map})
  const item=new Mesh(box,paint)
  const body=new Group().add(item.clone(),item.clone())
  const disposals=[vi.spyOn(box,'dispose'),vi.spyOn(paint,'dispose'),vi.spyOn(map,'dispose')]
  disposeTrees([body,item])
  for(const spy of disposals) expect(spy).toHaveBeenCalledTimes(1)
})

it('respects occluding decorations and ignores a hidden parent while ray picking',()=>{
  vi.stubGlobal('innerWidth',400)
  vi.stubGlobal('innerHeight',800)
  const camera=new OrthographicCamera(-2,2,4,-4,.1,30)
  camera.position.set(0,0,8)
  camera.updateMatrixWorld()
  const scene=new Scene()
  const body=new Mesh(new BoxGeometry(),new MeshStandardMaterial())
  const prop=new Group().add(body.clone())
  prop.position.z=2
  scene.add(body,prop)
  scene.updateMatrixWorld(true)
  const item={s:{id:'selected'}}
  const stage={camera,scene} as Parameters<typeof bindView>[0]
  const sim={items:[item]} as Parameters<typeof bindView>[1]
  const ui=bindView(stage,sim,[body],[body,prop])
  const center={clientX:200,clientY:400}
  expect(ui.pick(center)).toBeUndefined()
  prop.visible=false
  expect(ui.pick(center)).toBe(item)
  body.visible=false
  expect(ui.pick(center)).toBeUndefined()
  disposeTrees([scene])
})

it('keeps visible glass in front, excluding hidden materials, fully transparent faces and clipped geometry',()=>{
  vi.stubGlobal('innerWidth',400)
  vi.stubGlobal('innerHeight',400)
  const camera=new PerspectiveCamera(90,1,1,10)
  camera.updateMatrixWorld()
  const scene=new Scene()
  // At this oblique angle the ray travels farther than camera.far to
  // reach the target. Its view depth is still inside the frustum.
  const body=new Mesh(new BoxGeometry(24,1,1),new MeshStandardMaterial())
  body.position.z=-9.5
  const cover=new Mesh(new BoxGeometry(8,1,.2),new MeshStandardMaterial({transparent:true,opacity:.18}))
  cover.position.z=-2
  scene.add(body,cover)
  scene.updateMatrixWorld()
  const item={s:{id:'behind'}}
  const ui=bindView({camera,scene} as Parameters<typeof bindView>[0],
    {items:[item]} as Parameters<typeof bindView>[1],[body],[cover,body])
  const point={clientX:350,clientY:200}
  expect(ui.pick(point)).toBeUndefined()
  cover.material.visible=false
  expect(ui.pick(point)).toBe(item)
  cover.material.visible=true
  cover.material.opacity=0
  expect(ui.pick(point)).toBe(item)
  cover.material.opacity=.18
  cover.position.z=-.8
  scene.updateMatrixWorld()
  expect(ui.pick(point)).toBe(item)
  body.position.z=-11
  scene.updateMatrixWorld()
  expect(ui.pick(point)).toBeUndefined()
  disposeTrees([scene])
})

it.each([true,false])('anchors rail marks to the scaled visual while picking the underlying surface, vertical=%s',vertical=>{
  vi.stubGlobal('innerWidth',400)
  vi.stubGlobal('innerHeight',400)
  const camera=new OrthographicCamera(-2,2,2,-2,.1,30)
  camera.position.set(0,8,2)
  camera.lookAt(0,0,0)
  camera.updateMatrixWorld()
  const block=new Mesh(new BoxGeometry(1,1,1),new MeshStandardMaterial())
  block.position.y=-.055
  block.scale.set(1,.37,2.375)
  if(!vertical)block.rotation.y=Math.PI/2
  const body=new Group().add(block)
  const marks=railArrows(body,vertical?[1,.37,2.375]:[2.375,.37,1],vertical)
  body.add(marks)
  const scene=new Scene().add(body)
  scene.updateMatrixWorld()
  const item={s:{id:'plank'}}
  const ui=bindView({camera,scene} as Parameters<typeof bindView>[0],
    {items:[item]} as Parameters<typeof bindView>[1],[body],[block])
  expect(marks.children).toHaveLength(4)
  for(const mark of marks.children){
    const p=mark.getWorldPosition(new Vector3())
    expect(p.y).toBeCloseTo(.13+.008,6)
    expect(Math.abs(vertical?p.z:p.x)).toBeGreaterThan(.8)
    p.project(camera)
    const hit=new Vector3()
    expect(ui.pick({clientX:200*(1+p.x),clientY:200*(1-p.y)},hit)).toBe(item)
    expect(hit.y).toBeCloseTo(.13,6)
  }
  disposeTrees([scene])
})

// Unit-level event wiring only. Real browser input is exercised by integration tests.
function fixture(drag:boolean){
  vi.stubGlobal('window',new EventTarget())
  const canvas=Object.assign(new EventTarget(),{
    hasPointerCapture:()=>true,setPointerCapture:vi.fn(),releasePointerCapture:vi.fn()
  }) as unknown as HTMLCanvasElement
  const controller=new AbortController()
  const item={s:{id:'object',physics:{type:'kinematic'}},
    drag:drag?{type:'drag',plane:'XZ'}:undefined,click:!drag,body:{translation:()=>new Vector3()}}
  const sim={tick:0,grab:vi.fn(()=>true),move:vi.fn(),click:vi.fn(()=>true),release:vi.fn()}
  const ui={pick:()=>item,aim:(e:PointerEvent)=>new Ray(new Vector3(e.clientX,1,0),new Vector3(0,-1,0))}
  const effects={play:vi.fn(),burst:vi.fn()}
  type Args=Parameters<typeof controls>
  const input=controls(canvas,controller.signal,sim as unknown as Args[2],ui as unknown as Args[3],
    effects as unknown as Args[4],()=>false)
  function pointer(type:string,x=1,pointerId=1){
    canvas.dispatchEvent(Object.assign(new Event(type),{clientX:x,clientY:0,isPrimary:true,button:0,pointerId}))
  }
  return {item,sim,input,pointer,controller,ui,canvas}
}

it.each([
  {from:12,to:18,clicks:0},
  {from:2,to:4,clicks:1},
])('rechecks a moving target under a stationary touch ($from → $to px from center)',({from,to,clicks})=>{
  const {item,sim,input,controller,ui,canvas}=fixture(false)
  vi.stubGlobal('innerWidth',400)
  vi.stubGlobal('innerHeight',800)
  // One world unit per CSS pixel, with the touch fixed at the viewport center.
  const camera=new OrthographicCamera(-200,200,400,-400,.1,30)
  camera.position.z=8
  camera.updateMatrixWorld()
  const body=new Mesh(new BoxGeometry(30,30,1),new MeshStandardMaterial())
  const scene=new Scene().add(body)
  const stage={camera,scene} as Parameters<typeof bindView>[0]
  const view=bindView(stage,{items:[item]} as unknown as Parameters<typeof bindView>[1],[body],[body])
  Object.assign(ui,{pick:view.pick})
  function touch(type:string,offset:number){
    body.position.x=offset
    scene.updateMatrixWorld(true)
    canvas.dispatchEvent(Object.assign(new Event(type),{
      pointerType:'touch',pointerId:1,isPrimary:true,button:0,clientX:200,clientY:400
    }))
  }
  Object.assign(item,{alive:true,wander:{},click:{action:'eliminate'}})
  touch('pointerdown',from)
  expect(input.pressed).toBe(item)
  expect(sim.click).not.toHaveBeenCalled()
  sim.tick+=2
  touch('pointerup',to)
  expect(input.pressed).toBeUndefined()
  expect(sim.click).toHaveBeenCalledTimes(clicks)
  expect(input.missed).toBe(!clicks)
  if(clicks)expect(sim.click).toHaveBeenCalledWith(item)
  controller.abort()
  disposeTrees([scene])
})

it('limits miss feedback to a short tap on a moving elimination target',()=>{
  const {item,sim,pointer,input,ui,controller}=fixture(false)
  const clock=vi.spyOn(performance,'now').mockReturnValue(100)
  try{
    const original=ui.pick
    const miss=(end='pointerup',x=1)=>{
      ui.pick=original
      pointer('pointerdown')
      expect(input.missed).toBe(false)
      ui.pick=()=>({...item})
      pointer(end,x)
      return input.missed
    }
    Object.assign(item,{alive:true,click:{action:'eliminate'}})
    expect(miss()).toBe(false)
    Object.assign(item,{wander:{}})
    expect(miss('pointercancel')).toBe(false)
    expect(miss('pointerup',12)).toBe(false)
    expect(miss()).toBe(true)
    clock.mockReturnValue(1000)
    expect(input.missed).toBe(false)
    expect(miss()).toBe(true)
    expect(miss('pointercancel')).toBe(false)
    expect(miss()).toBe(true)
    controller.abort()
    expect(input.missed).toBe(false)
    expect(sim.click).not.toHaveBeenCalled()
  }finally{clock.mockRestore()}
})

it('rejects releases when the pressed object moved away or became occluded',()=>{
  const {sim,pointer,controller,ui,item}=fixture(false)
  pointer('pointerdown')
  ui.pick=()=>({...item,s:{...item.s,id:'foreground'}})
  pointer('pointerup')
  expect(sim.click).not.toHaveBeenCalled()
  controller.abort()
})

it('rejects a captured click released past the canvas edge even over the same projected surface',()=>{
  const {sim,pointer,controller,canvas}=fixture(false)
  Object.assign(canvas,{getBoundingClientRect:()=>({left:0,top:0,right:400,bottom:800,width:400,height:800})})
  pointer('pointerdown',397)
  pointer('pointerup',401)
  expect(sim.click).not.toHaveBeenCalled()
  pointer('pointerdown',397)
  pointer('pointerup',399)
  expect(sim.click).toHaveBeenCalledOnce()
  controller.abort()
})

it('releases a drag once on cancellation and disconnects old level input on abort',()=>{
  const {sim,item,input,pointer,controller}=fixture(true)
  pointer('pointerdown')
  pointer('pointermove',2)
  expect(sim.move).toHaveBeenCalledWith(item,[1,0,0])
  pointer('pointerup',2,2)
  expect(input.pressed).toBe(item)
  pointer('pointercancel')
  pointer('lostpointercapture')
  expect(sim.release).toHaveBeenCalledExactlyOnceWith(item,true)
  expect(input.pressed).toBeUndefined()
  controller.abort()
  pointer('pointerdown')
  expect(sim.grab).toHaveBeenCalledTimes(1)
})

it('uses final release coordinates even when the last move event is coalesced',()=>{
  const {sim,item,pointer,controller}=fixture(true)
  pointer('pointerdown')
  pointer('pointerup',3)
  expect(sim.move).toHaveBeenCalledExactlyOnceWith(item,[2,0,0])
  expect(sim.release).toHaveBeenCalledExactlyOnceWith(item)
  controller.abort()
})

it('rejects a swipe returning to its starting point, cancellation and double release',()=>{
  const {sim,item,pointer,controller}=fixture(false)
  pointer('pointerdown')
  pointer('pointermove',15)
  pointer('pointerup')
  pointer('pointerdown')
  pointer('pointercancel')
  pointer('pointerup')
  expect(sim.click).not.toHaveBeenCalled()
  pointer('pointerdown')
  pointer('pointerup')
  pointer('pointerup')
  expect(sim.click).toHaveBeenCalledExactlyOnceWith(item)
  controller.abort()
})
