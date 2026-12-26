import {afterEach,expect,it,vi} from 'vitest'
import * as T from 'three'
import {createCamera} from './camera-projection'
import {bindView,setup} from './stage'
import type {Level} from '../engine/types'

afterEach(()=>vi.unstubAllGlobals())

// Drive the stage's resize, fit, paint and picking path without a GPU.
vi.mock('three',async importOriginal=>({
  ...await importOriginal<typeof T>(),
  WebGLRenderer:class {
    domElement:HTMLCanvasElement
    constructor({canvas}:{canvas:HTMLCanvasElement}){this.domElement=canvas}
    info={memory:{}}
    setPixelRatio=vi.fn()
    setSize=vi.fn()
    render=vi.fn((scene:T.Scene)=>scene.updateMatrixWorld())
  }
}))

function screen(width=390,height=844,legacy=false){
  const rect={left:30,top:10,width,height}
  const canvas={getBoundingClientRect:()=>rect} as unknown as HTMLCanvasElement
  const level={scene:{camera:'perspective',framing:{profile:'natural@1',min:[-4,-.5,-3.5],max:[4,3.5,3.5]}},objects:[]} as unknown as Level
  if(legacy)delete level.scene.framing
  vi.stubGlobal('innerWidth',900)
  vi.stubGlobal('innerHeight',940)
  vi.stubGlobal('devicePixelRatio',1)
  vi.stubGlobal('document',{body:{classList:{contains:()=>true}}})
  vi.stubGlobal('window',new EventTarget())
  let notify:()=>void
  vi.stubGlobal('ResizeObserver',class {
    constructor(callback:()=>void){notify=callback}
    observe(){}
  })
  const stage=setup(canvas,level,new AbortController().signal)
  const body=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
  stage.scene.add(body)
  const item={s:{id:'target'},alive:true,body:{isEnabled:()=>true,translation:()=>new T.Vector3(0,.6,0),rotation:()=>new T.Quaternion()}}
  const sim={items:[item],tick:0,frames:[{objects:[]}],world:{bodies:{len:()=>1},colliders:{len:()=>0}}}
  const ui=bindView(stage,sim as unknown as Parameters<typeof bindView>[1],[body],[body])
  return {rect,ui,item,stage,sim,gl:stage.gl,resize:()=>notify(),level}
}

const noInsets={left:0,top:0,bottom:0,right:0}
it.each([
  {name:'default HUD',width:360,height:40,trial:false},
  {name:'comparison',width:360,height:10,trial:true},
  {name:'narrow iframe',width:16,height:354,trial:true}
])('suspends a positive but unusable $name canvas until a new draw',({width,height,trial})=>{
  const {rect,ui,item,stage,resize}=screen(360,354)
  const at={clientX:rect.left+180,clientY:rect.top+177}
  if(trial)ui.framing!.select('natural@1',{insets:noInsets,uniform:true})
  ui.render()
  expect(ui.pick(at)).toBe(item)
  const revision=ui.framing!.revision
  Object.assign(rect,{width,height})
  resize()
  expect(ui.hasFrame()).toBe(false)
  expect(ui.drawable()).toBe(false)
  ui.render()
  expect(ui.pick({clientX:rect.left+width/2,clientY:rect.top+height/2})).toBeUndefined()
  expect(stage.gl.setSize).toHaveBeenLastCalledWith(width,height,false)
  expect(stage.gl.render).toHaveBeenCalledTimes(1)
  expect(ui.framing!.revision).toBe(revision)
  Object.assign(rect,{width:360,height:354})
  resize()
  expect(ui.framing!.revision).toBeGreaterThan(revision)
  expect(ui.pick(at)).toBeUndefined()
  ui.render()
  expect(stage.gl.render).toHaveBeenCalledTimes(2)
  expect(stage.gl.setSize).toHaveBeenLastCalledWith(360,354,false)
  expect(ui.pick(at)).toBe(item)
})

it('retries a tiny initial canvas after selecting a lens and after a silent layout change',()=>{
  const {rect,ui,stage}=screen(360,10)
  expect(ui.drawable()).toBe(false)
  ui.framing!.select('parallel@1',{insets:noInsets})
  ui.render()
  expect(ui.hasFrame()).toBe(false)
  rect.height=30
  ui.render()
  expect(ui.viewReady()).toBe(true)
  expect(ui.framing!.read().safe.halfHeight).toBe(7)
  rect.height=16
  ui.render()
  expect(ui.hasFrame()).toBe(false)
  rect.height=30
  ui.render()
  expect(stage.gl.render).toHaveBeenCalledTimes(2)
  expect(ui.viewReady()).toBe(true)
})

it('rechecks a previously empty viewport when the new lens frees HUD space without resizing',()=>{
  const {ui,stage}=screen(360,30)
  expect(ui.drawable()).toBe(false)
  ui.framing!.select('mild@1',{insets:noInsets})
  expect(ui.drawable()).toBe(true)
  expect(ui.viewReady()).toBe(false)
  ui.render()
  expect(stage.gl.render).toHaveBeenCalledOnce()
  expect(ui.viewReady()).toBe(true)
})

it('keeps a positive legacy viewport usable',()=>{
  const legacy=screen(360,10,true)
  expect(legacy.stage.refresh()).toBe(true)
  legacy.ui.render()
  expect(legacy.stage.gl.render).toHaveBeenCalledOnce()
})

it('rejects invalid previews, explicit lens changes and persistent framing errors on refresh',()=>{
  const {rect,stage,level}=screen()
  expect(()=>createCamera(level).fit(360,10,true)).toThrow('取景空间')
  expect(()=>stage.framing!.select('mild@1',{insets:{...noInsets,left:360}})).toThrow('取景空间')
  stage.framing!.select('natural@1',{insets:w=>({...noInsets,right:w===390?0:NaN})})
  rect.width--
  expect(()=>stage.refresh()).toThrow('界面留边无效')
  rect.width++
  level.scene.framing!.max[1]=50
  rect.height++
  expect(()=>stage.refresh()).toThrow('深度范围')
  expect(()=>stage.refresh()).toThrow('深度范围')
})

it.each(['hidden render','hidden hit check'])('rejects a stale view across %s until repaint',mode=>{
  const {rect,ui,item}=screen()
  const p={clientX:225,clientY:432}
  ui.render()
  expect(ui.pick(p)).toBe(item)
  rect.height=0
  if(mode==='hidden render')ui.render()
  else expect(ui.pick(p)).toBeUndefined()
  rect.height=844
  expect(ui.viewReady()).toBe(false)
  expect(ui.pick(p)).toBeUndefined()
  ui.render()
  expect(ui.pick(p)).toBe(item)
})

it('does not announce readiness, run physics or consume victory time in a collapsed frame',async()=>{
  const {rect,ui,level,gl,sim}=screen()
  rect.width=0
  Object.assign(level,{id:'lab',revision:1,winCondition:{type:'at'},onWin:[{type:'showSuccess'}]})
  const hold={events:false}
  const step=vi.fn(()=>{hold.events=true})
  Object.assign(sim,{hold,step,impacts:[],dispose:vi.fn()})
  vi.doMock('@dimforge/rapier3d-compat',()=>({default:{init:async()=>{}}}))
  vi.doMock('../engine/world',()=>({dt:1/60,simulate:()=>sim}))
  vi.doMock('../contracts/validate',()=>({validate:vi.fn()}))
  vi.doMock('./view',()=>({view:()=>ui}))
  vi.doMock('./effects',()=>({buildEffects:()=>({play:vi.fn(),burst:vi.fn(),reset:vi.fn()})}))
  const cancelStale=vi.fn()
  vi.doMock('./input',()=>({controls:()=>({sync:vi.fn(),cancelStale,cancel:vi.fn(),samples:[]})}))
  vi.doMock('./resources',()=>({initial:undefined,resource:async()=>({ok:true,json:async()=>level})}))
  vi.doMock('./navigation',()=>({selectLevel:async()=>({id:'lab',v:'1'})}))
  vi.doMock('./placement',()=>({placementGoals:()=>({})}))
  vi.doMock('./restart',()=>({bindRestart:vi.fn()}))
  vi.doMock('./feedback',()=>({playerFeedback:()=>({hint:'',progress:0})}))
  const el=()=>Object.assign(new EventTarget(),{children:[],lastChild:{},style:{removeProperty:vi.fn()},
    parentElement:{style:{}},classList:{contains:()=>false,remove:vi.fn()},dataset:{} as Record<string,string>,
    after:vi.fn(),before:vi.fn(),querySelector:()=>null,replaceChildren:vi.fn(),getContext:()=>true,
    close:vi.fn(),showModal:vi.fn(),remove:vi.fn(),childElementCount:0})
  const elements=new Map<string,ReturnType<typeof el>>()
  const get=(key:string)=>{
    if(!elements.has(key))elements.set(key,el())
    return elements.get(key)!
  }
  vi.stubGlobal('document',Object.assign(new EventTarget(),{querySelector:get,getElementById:get,body:el(),createElement:el}))
  vi.stubGlobal('cancelAnimationFrame',vi.fn())
  vi.stubGlobal('window',new EventTarget())
  vi.stubGlobal('location',{search:''})
  vi.stubGlobal('innerWidth',900)
  vi.stubGlobal('innerHeight',940)
  let frame:FrameRequestCallback|undefined
  vi.stubGlobal('requestAnimationFrame',(next:FrameRequestCallback)=>{frame=next;return 1})
  await import('./main')
  await vi.waitFor(()=>expect(frame).toBeDefined())
  const at=performance.now()+30
  for(let i=0;i<4;i++)frame!(at+i*25)
  rect.width=10
  frame!(at+120)
  expect(get('canvas').dataset.ready).toBeUndefined()
  expect(gl.render).not.toHaveBeenCalled()
  expect(step).not.toHaveBeenCalled()
  if(import.meta.env.MODE==='observe'){
    expect(Reflect.get(window,'observe')(-3)).toMatchObject({screen:{},visible:{},rendered:0,draws:[]})
  }
  rect.width=390
  cancelStale.mockClear()
  frame!(at+200)
  expect(step).not.toHaveBeenCalled()
  expect(cancelStale).toHaveBeenCalled()
  cancelStale.mockClear()
  frame!(at+225)
  expect(cancelStale).toHaveBeenCalledBefore(step)
  frame!(at+250)
  expect(get('canvas').dataset.ready).toBe('1')
  expect(step).toHaveBeenCalledTimes(1)
  // The layout was observed at zero, but a hidden parent may suppress
  // animation frames completely until the iframe is visible again.
  rect.width=0
  expect(ui.viewReady()).toBe(false)
  if(import.meta.env.MODE==='observe'){
    const live=Reflect.get(window,'observe')(-3)
    expect(live).toMatchObject({rendered:3,draws:[]})
    expect(live.screen).toEqual({})
    expect(live.visible).toEqual({})
  }
  rect.width=390
  frame!(at+1000)
  expect(get('dialog').showModal).not.toHaveBeenCalled()
  rect.height=0
  frame!(at+1200)
  rect.height=10
  frame!(at+1500)
  rect.height=844
  frame!(at+2000)
  expect(get('dialog').showModal).not.toHaveBeenCalled()
  frame!(at+2400)
  expect(get('dialog').showModal).toHaveBeenCalledTimes(1)
  expect(get('h2')).toHaveProperty('textContent','挑战成功！')
})
