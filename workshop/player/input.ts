import {Plane,Vector3} from 'three'
import {orbitInput} from './orbit'
import './lift.css'
import type {Sim} from '../engine/world'
import type {bindView} from './stage'
import type {buildEffects} from './effects'

type Item=Sim['items'][number]
type Drag={offset:Vector3,plane:Plane,last:Vector3,lag:Vector3,moved:boolean}
type Action=
  | {mode:'pending',since:number,down:PointerEvent,at:PointerEvent,timer:ReturnType<typeof setTimeout>,ring:HTMLElement}
  | {mode:'push',plane:Plane}
  | {mode:'carry',start:number,from:number,height:number,at:PointerEvent,raising:boolean,helper?:PointerEvent}
type Press={item:Item,id:number,x:number,y:number,drag?:Drag,action?:Action}
type Feedback=ReturnType<typeof buildEffects>
const waitMs=500,riseMs=150
const touch=(e:PointerEvent)=>e.pointerType==='touch'
const eventTime=(e:PointerEvent)=>e.timeStamp>0?Math.min(performance.now(),e.timeStamp):performance.now()
const planeAt=(v:Vector3)=>new Plane(new Vector3(0,1,0),-v.y)
function showProgress(e:PointerEvent){
  const ring=document.createElement('div')
  ring.id='lift-ring'
  ring.setAttribute('aria-label','长按拿起')
  const dy=touch(e)?63:39
  ring.style.left=Math.max(23,Math.min(innerWidth-23,e.clientX))+'px'
  ring.style.top=(e.clientY>dy+23?e.clientY-dy:e.clientY+dy)+'px'
  document.body.append(ring)
  return ring
}

export function controls(canvas:HTMLCanvasElement, signal:AbortSignal, sim:Sim,
                         ui:ReturnType<typeof bindView>, effects:Feedback, blocked:()=>boolean){
  let press:Press|undefined
  const camera=ui.orbit&&orbitInput(canvas,signal,ui.orbit,()=>blocked()||!!press)
  const samples:{type:string,tick:number,time:number,x:number,y:number,hitId:string|null,capturedId:string|null,
    gesture:'camera'|'drag'|'click'|Action['mode']|null,orbit:{yaw:number,pitch:number,zoom:number}|null,
    pointerId:number,pointerType:string}[]=[]
  function record(e:PointerEvent,item?:Item){
    if(import.meta.env.MODE==='observe'){
      const hit=e.type==='pointerdown'?item:ui.pick(e)
      samples.push({type:e.type,tick:sim.tick,time:e.timeStamp,x:e.clientX,y:e.clientY,
        gesture:camera?.owns(e.pointerId)?'camera':item?.locked?null:press?.action?.mode??(item?.drag?'drag':item?.click?'click':null),
        orbit:ui.orbit?.read()??null,
        ...(hit&&ui.center?ui.center(hit):{center:null,visible:false}),
        pointerId:e.pointerId,pointerType:e.pointerType,
        hitId:hit?.s.id??null,capturedId:e.type==='pointerdown'?null:item?.s.id??null})
      if(samples.length>6000) samples.splice(0,1000)
    }
  }
  function stopProgress(a:Extract<Action,{mode:'pending'}>){
    clearTimeout(a.timer)
    a.ring.remove()
  }
  function disconnect(id:number){
    if(canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }
  function clear(){
    const current=press
    press=undefined
    ui.setAnchor?.()
    const a=current?.action
    if(a?.mode==='pending') stopProgress(a)
    if(a?.mode==='carry'&&a.helper)disconnect(a.helper.pointerId)
    if(current)disconnect(current.id)
    return current
  }
  function cancel(e?:PointerEvent){
    if(!e||camera?.owns(e.pointerId)){
      if(e) record(e)
      camera?.cancel()
    }
    if(e&&endHelper(e))return
    if(e && e.pointerId!==press?.id) return
    const current=clear()
    if(current?.drag||current?.action?.mode==='push') sim.release(current.item,true)
    if(e) record(e,current?.item)
  }
  function endHelper(e:PointerEvent){
    const a=press?.action
    if(a?.mode!=='carry'||a.helper?.pointerId!==e.pointerId)return false
    a.helper=undefined
    disconnect(e.pointerId)
    return true
  }
  function choose(p:Press,e?:PointerEvent){
    const a=p.action
    if(press!==p || a?.mode!=='pending')return
    if(blocked()||signal.aborted||!canvas.hasPointerCapture(p.id)){cancel();return}
    // A move or release queued during a slow frame still belongs to its
    // original time, even when dispatched after the long-press deadline.
    const elapsed=(e?eventTime(e):performance.now())-a.since
    const carry=elapsed>=waitMs
    if(!carry&&(!e||Math.hypot(p.x-e.clientX,p.y-e.clientY)<=(touch(a.down)?8:4))){
      // A timer can wake a fraction of one millisecond early.
      if(e)a.at=e
      else a.timer=setTimeout(()=>choose(p),Math.ceil(waitMs-elapsed))
      return
    }
    const point=new Vector3()
    // A dynamic object may have rolled away during the hold. Do not grab air.
    if(ui.pick(a.down,point)!==p.item){cancel();return}
    if(carry){
      const center=new Vector3().copy(p.item.body.translation())
      if(!sim.grab(p.item)){cancel();return}
      p.drag={plane:planeAt(point),offset:center.clone().sub(point),last:center,lag:new Vector3(),moved:false}
      p.action={mode:'carry',start:performance.now(),from:center.y,
        height:Math.max(center.y,p.item.drag?.carryHeight??center.y),at:a.at,raising:true}
      effects.play('grab')
    }else{
      if(!sim.beginPush(p.item,point)){cancel();return}
      p.action={mode:'push',plane:planeAt(point)}
    }
    ui.setAnchor?.(p.item,point)
    stopProgress(a)
  }
  function start(e:PointerEvent){
    if(blocked() || e.button!==0) return
    if(press){
      const a=press.action
      if(touch(e)&&!e.isPrimary){
        if(a?.mode==='carry'&&touch(a.at)&&!a.helper){
          try{canvas.setPointerCapture(e.pointerId);a.helper=e}catch{cancel()}
        }else if(!a&&!press.drag)cancel()
      }
      return
    }
    if(!e.isPrimary&&!camera?.active) return
    const point=new Vector3()
    const item=ui.pick(e,point)
    if(camera?.active || !item || item.locked || !(item.drag||item.click)){
      camera?.start(e)
      record(e,item)
      return
    }
    const next:Press={item,id:e.pointerId,x:e.clientX,y:e.clientY}
    if(item.drag?.gesture==='pushLift'){
      const since=eventTime(e)
      next.action={mode:'pending',since,down:e,at:e,
        timer:setTimeout(()=>choose(next),Math.max(0,since+waitMs-performance.now())),ring:showProgress(e)}
    }else if(item.drag){
      const p=new Vector3().copy(item.body.translation())
      // For perspective, the plane through the centre changes the apparent
      // distance of an off-centre surface point as it moves across the screen.
      const plane=planeAt(point)
      if(!ui.aim(e).intersectPlane(plane,point) || !sim.grab(item)) return
      ui.setAnchor?.(item,point)
      next.drag={plane,offset:p.clone().sub(point),last:p,lag:new Vector3(),moved:false}
      if(item.drag.lift||item.drag.liftMode==='adaptive') dragTo(e,item,next.drag)
      effects.play('grab')
    }
    press=next
    record(e,item)
    try{ canvas.setPointerCapture(e.pointerId) }catch{ cancel() }
  }
  function dragTo(e:PointerEvent,item:Item,drag:Drag,height?:number){
    const ray=ui.aim(e)
    const pos=ray.intersectPlane(drag.plane,new Vector3())
    if(!pos || Math.abs(ray.direction.y)<1e-6) return
    pos.add(drag.offset)
    // Discard blocked travel, then close the gap gradually as the pointer moves.
    // A stationary pointer (including pointerup) cannot spend old motion in one jump.
    const correction=.45*pos.distanceTo(drag.last)
    drag.last.copy(pos)
    drag.lag.setLength(Math.max(0,drag.lag.length()-correction))
    const target=pos.sub(drag.lag).toArray()
    const actual=height!==undefined
      ? sim.move(item,target,ray.direction.clone().divideScalar(ray.direction.y),height)
      : item.drag?.lift||item.drag?.liftMode==='adaptive'
      ? sim.move(item,target,ray.direction.clone().divideScalar(ray.direction.y))
      : sim.move(item,target)
    if(actual) drag.lag.subVectors(drag.last,actual)
  }
  function follow(p:Press,e:PointerEvent){
    const a=p.action
    if(a?.mode==='push'){
      const pos=ui.aim(e).intersectPlane(a.plane,new Vector3())
      if(pos)sim.push(p.item,pos)
    }else if(a?.mode==='carry'&&p.drag){
      a.at=e
      const t=Math.min(1,(performance.now()-a.start)/riseMs)
      a.raising=t<1
      dragTo(e,p.item,p.drag,a.from+(a.height-a.from)*t*t*(3-2*t))
    }
  }
  function adjust(p:Press,dy:number){
    const a=p.action
    if(a?.mode!=='carry')return
    a.height=Math.min(Math.max(6,a.from),Math.max(0,a.height+dy))
    follow(p,a.at)
  }
  canvas.addEventListener('wheel',e=>{
    if(blocked()||press?.action?.mode!=='carry')return
    e.preventDefault()
    adjust(press,-e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)*.002)
  },{passive:false,signal})
  // Keep the platform's touch callout from stealing the long press.
  canvas.addEventListener('contextmenu',e=>{
    const a=press?.action
    if(a?.mode==='pending'&&touch(a.down)||a?.mode==='carry'&&touch(a.at))e.preventDefault()
  },{signal})
  function move(e:PointerEvent){
    if(camera?.owns(e.pointerId)){
      camera.move(e)
      record(e)
      return
    }
    if(!press || blocked())return
    const a=press.action
    if(a?.mode==='carry'&&a.helper?.pointerId===e.pointerId){
      adjust(press,(a.helper.clientY-e.clientY)*.01)
      a.helper=e
      return
    }
    if(e.pointerId!==press.id)return
    choose(press,e)
    if(!press)return
    const {item,drag,x,y}=press
    record(e,item)
    if(press.action)follow(press,e)
    else if(drag){
      drag.moved ||= Math.hypot(x-e.clientX,y-e.clientY)>3
      dragTo(e,item,drag)
    }else if(Math.hypot(x-e.clientX,y-e.clientY)>10){
      cancel()
    }
  }
  function finish(e:PointerEvent){
    if(camera?.owns(e.pointerId)){
      camera.move(e)
      record(e)
      camera.cancel()
      return
    }
    if(endHelper(e)||!press || e.pointerId!==press.id) return
    if(blocked()) return cancel(e)
    choose(press,e)
    if(!press)return
    const {item,drag,x,y,action}=press
    record(e,item)
    if(action?.mode==='push'||action?.mode==='carry'){
      follow(press,e)
      clear()
      sim.release(item)
      if(action.mode==='carry')effects.play('drop')
      if(item.locked)effects.burst(e.clientX,e.clientY)
      return
    }
    clear()
    if(drag){
      // A tap lifts along the camera ray. Dropping vertically from there
      // would move the object sideways even though the pointer did not move.
      if(!drag.moved && Math.hypot(x-e.clientX,y-e.clientY)<=3 && item.s.physics?.type==='dynamic'
          && (item.drag?.lift||item.drag?.liftMode==='adaptive')){
        sim.release(item,true)
        return
      }
      dragTo(e,item,drag)
      sim.release(item)
      effects.play('drop')
      if(item.locked) effects.burst(e.clientX,e.clientY)
    }else if(item.click&&Math.hypot(x-e.clientX,y-e.clientY)<=10 && ui.pick(e)===item && sim.click(item)){
      effects.play('hit')
      effects.burst(e.clientX,e.clientY)
    }
  }
  canvas.addEventListener('pointerdown',start,{signal})
  canvas.addEventListener('pointermove',move,{signal})
  canvas.addEventListener('pointerup',finish,{signal})
  canvas.addEventListener('pointercancel',cancel,{signal})
  canvas.addEventListener('lostpointercapture',cancel,{signal})
  window.addEventListener('blur',()=>cancel(),{signal})
  signal.addEventListener('abort',()=>cancel(),{once:true})
  function sync(){
    if(blocked()||sim.hold.events || (press && (press.drag||press.action?.mode==='push')&&!press.item.dragging))return cancel()
    if(!press)return
    const a=press.action
    if(a?.mode==='pending'){
      a.ring.style.setProperty('--angle',liftProgress()*360+'deg')
    }else if(a?.mode==='carry'&&a.raising)follow(press,a.at)
  }
  function liftProgress(){
    const a=press?.action
    return a?.mode==='pending'?Math.min(1,(performance.now()-a.since)/waitMs):0
  }
  return {cancel,sync,samples,get pressed(){return press?.item},
    get gesture(){return press?.action?.mode??'idle'},
    get liftProgress(){return liftProgress()},
    get carryHeight(){return press?.action?.mode==='carry'?press.action.height:null}}
}
