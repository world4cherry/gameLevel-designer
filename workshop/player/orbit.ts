import {MathUtils,Vector3,type OrthographicCamera,type PerspectiveCamera} from 'three'
import type {Level} from '../engine/types'

type Point={clientX:number,clientY:number}
const distance=(a:Point,b:Point)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
const {clamp,degToRad,radToDeg}=MathUtils

export function orbitCamera(camera:OrthographicCamera|PerspectiveCamera,center:Vector3,
                            options:NonNullable<Level['scene']['orbit']>){
  const {minPitch=25,maxPitch=85,minZoom=.75,maxZoom=1.8,yawLimit=180}=options
  const initial=camera.position.clone().sub(center)
  const radius=initial.length()
  const defaultPitch=clamp(radToDeg(Math.asin(initial.y/radius)),minPitch,maxPitch)
  let yaw=0,pitch=defaultPitch
  function update(){
    camera.position.setFromSphericalCoords(radius,degToRad(90-pitch),degToRad(yaw)).add(center)
    camera.lookAt(center)
    // Another pointer can arrive before the next render.
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
  }
  function rotate(dx:number,dy:number){
    yaw-=dx*.32
    yaw=yawLimit<180?clamp(yaw,-yawLimit,yawLimit):MathUtils.euclideanModulo(yaw+180,360)-180
    pitch=clamp(pitch+dy*.24,minPitch,maxPitch)
    update()
  }
  function scale(factor:number){
    camera.zoom=clamp(camera.zoom*factor,minZoom,maxZoom)
    update()
  }
  function reset(){
    yaw=0
    pitch=defaultPitch
    camera.zoom=clamp(1,minZoom,maxZoom)
    update()
  }
  reset()
  return {rotate,scale,reset,read:()=>({yaw,pitch,zoom:camera.zoom})}
}

// Only a gesture that began on the background may rotate or pinch. A second
// finger may land over a movable object without transferring ownership.
export function orbitInput(canvas:HTMLCanvasElement,signal:AbortSignal,orbit:ReturnType<typeof orbitCamera>,
                           blocked:()=>boolean){
  const points=new Map<number,PointerEvent>()
  let moving=false
  function cancel(){
    const ids=[...points.keys()]
    points.clear()
    moving=false
    for(const id of ids) if(canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }
  function start(e:PointerEvent){
    if(points.has(e.pointerId)||points.size>=2) return
    if(points.size&&(e.pointerType!=='touch'||points.values().next().value?.pointerType!=='touch')) return
    points.set(e.pointerId,e)
    try{canvas.setPointerCapture(e.pointerId)}catch{cancel()}
  }
  function move(e:PointerEvent){
    const old=points.get(e.pointerId)
    if(!old) return
    if(blocked()) return cancel()
    if(points.size===2){
      const other=[...points.values()].find(p=>p.pointerId!==e.pointerId)!
      const from=distance(old,other),to=distance(e,other)
      if(from>4&&to>4) orbit.scale(to/from)
    }else{
      if(!moving && distance(e,old)<=4) return
      moving=true
      orbit.rotate(e.clientX-old.clientX,e.clientY-old.clientY)
    }
    points.set(e.pointerId,e)
  }
  canvas.addEventListener('wheel',e=>{
    if(blocked()||points.size) return
    e.preventDefault()
    const px=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)
    orbit.scale(Math.exp(clamp(-px*.0015,-2,2)))
  },{passive:false,signal})
  const button=document.createElement('button')
  button.id='view-reset'
  button.title='恢复视角 · 拖动空白处转动，滚轮或双指缩放'
  button.setAttribute('aria-label','恢复视角')
  button.innerHTML='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.8"><path d="M12 2 21 7v10l-9 5-9-5V7Z M3 7l9 5 9-5 M12 12v10"/></svg>'
  button.style.lineHeight='0'
  button.addEventListener('click',()=>{
    if(!blocked()&&!points.size) orbit.reset()
  },{signal})
  document.querySelector('#sound')?.before(button)
  signal.addEventListener('abort',()=>{cancel();button.remove()},{once:true})
  return {start,move,cancel,owns:(id:number)=>points.has(id),get active(){return points.size>0}}
}
