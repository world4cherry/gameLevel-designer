import {MathUtils,Plane,Vector3,type Ray} from 'three'
import {orbitInput} from './orbit'
import './lift.css'
import type {Sim} from '../engine/world'
import type {bindView,PickEvidence} from './stage'
import type {buildEffects} from './effects'
import type {ControlledTime} from './controlled'

type Item=Sim['items'][number]
type RailGrip={x:number,y:number,dx:number,dy:number,along:number}
type Drag={offset:Vector3,plane:Plane,last:Vector3,lag:Vector3,moved:boolean,suspended?:boolean,rebased?:boolean,rail?:RailGrip}
type Action=
  | {mode:'pending',since:number,down:PointerEvent,at:PointerEvent,stop:()=>void,ring:HTMLElement}
  | {mode:'push',plane:Plane}
  | {mode:'carry',start:number,from:number,height:number,at:PointerEvent,raising:boolean,helper?:PointerEvent,stop?:()=>void}
type Press={item:Item,id:number,x:number,y:number,drag?:Drag,action?:Action}
type Feedback=ReturnType<typeof buildEffects>
const waitMs=500,riseMs=150
const touch=(e:PointerEvent)=>e.pointerType==='touch'
const tolerance=(e:PointerEvent)=>touch(e)?8:4
const up=new Vector3(0,1,0)
// Near the perspective horizon a pixel can produce metres of travel. Freeze
// planar input above the horizon and below a 1:20 downward slope.
const stableRay=(dy:number)=>dy<=-.05
const eventTime=(e:PointerEvent)=>e.timeStamp>0?Math.min(performance.now(),e.timeStamp):performance.now()
const planeAt=(v:Vector3)=>new Plane(new Vector3(0,1,0),-v.y)

// A raised opening projects to a different point on the pickup plane. Ease
// towards its actual height only near the visible opening and after travel.
// Leave a central dead band for precise drags. Sweep and snap remain physical.
function aimAtOpening(item:Item,ray:Ray,pos:Vector3){
  const snap=item.snap
  if(snap?.aimHeight===undefined)return
  const aim=ray.intersectPlane(new Plane(up,-snap.aimHeight),new Vector3())
  if(!aim)return
  const [x,,z]=snap.position,r=snap.radius
  const range=Math.hypot(aim.x-x,aim.z-z)
  const travel=Math.hypot(pos.x-item.start[0],pos.z-item.start[2])
  const delta=aim.sub(pos).setY(0)
  const shift=Math.max(0,delta.length()-.55*r)
  // At grazing angles a grip near the end of a long object can project
  // outside the table before the pointer reaches the opening.
  const reach=1.25*r+1.2*shift
  if(shift>0&&range<reach){
    const strength=(1-MathUtils.smoothstep(range,0,reach))*MathUtils.smoothstep(travel,0,r)
    pos.addScaledVector(delta.normalize(),strength*shift)
  }
}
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
                         ui:ReturnType<typeof bindView>, effects:Feedback, blocked:()=>boolean,time?:ControlledTime){
  const now=()=>time?time.now():performance.now()
  const elapsedSince=(start:number,e?:PointerEvent)=>time?time.elapsed(start):(e?eventTime(e):now())-start
  function defer(ms:number,run:()=>void){
    if(time)return time.defer(ms,run)
    const handle=setTimeout(run,ms)
    return ()=>clearTimeout(handle)
  }
  let press:Press|undefined
  const camera=ui.orbit&&orbitInput(canvas,signal,ui.orbit,()=>blocked()||!!press)
  const viewport=()=>canvas.getBoundingClientRect?.()??{
    left:0,top:0,width:globalThis.innerWidth,height:globalThis.innerHeight
  }
  let basis:ReturnType<typeof viewport>
  let pose:ReturnType<NonNullable<typeof ui.orbit>['read']>|undefined
  let layout:number|undefined,ratio:number
  // Native input can precede the next resize callback. Also handle a canvas
  // translated inside a page, which does not trigger a ResizeObserver at all.
  function stale(){
    if(!press&&!camera?.active)return false
    // An orbit can legitimately receive many deltas before its next draw.
    // A held object must continue to use the view where it was acquired.
    if(press&&ui.viewReady?.()===false)return true
    if(press&&pose&&ui.orbit){
      const current=ui.orbit.read()
      if(pose.yaw!==current.yaw||pose.pitch!==current.pitch||pose.zoom!==current.zoom)return true
    }
    if(ui.framing&&(layout!==ui.framing.read().revision||ratio!==(globalThis.devicePixelRatio??1)))return true
    const r=viewport()
    return r.left!==basis.left||r.top!==basis.top||r.width!==basis.width||r.height!==basis.height
  }
  let received=0,missUntil=0
  let railNotice:'end'|'blocked'|undefined,railUntil=0
  function clearRailNotice(){railNotice=undefined}
  const samples:{type:string,tick:number,time:number,x:number,y:number,hitId:string|null,capturedId:string|null,
    seq:number,receivedAt:number,units?:number,captured:ReturnType<NonNullable<typeof ui.center>>|null,
    gesture:'camera'|'drag'|'click'|Action['mode']|null,orbit:{yaw:number,pitch:number,zoom:number}|null,
    pointerId:number,pointerType:string,ray?:PickEvidence,actionIndex?:number}[]=[]
  function record(e:PointerEvent,item?:Item,ray?:PickEvidence,actionIndex?:number){
    if(import.meta.env.MODE==='observe'){
      const hit=e.type==='pointerdown'?item:ui.pick(e,undefined,value=>{ray=value})
      samples.push({seq:++received,type:e.type,tick:sim.tick,time:e.timeStamp,receivedAt:performance.now(),x:e.clientX,y:e.clientY,ray,
        ...(time?{units:time.units}:{}),
        ...(actionIndex!==undefined?{actionIndex}:{}),
        captured:item&&e.type!=='pointerdown'&&ui.center?ui.center(item):null,
        gesture:camera?.owns(e.pointerId)?'camera':item?.locked?null:press?.action?.mode??(item?.drag?'drag':item?.click?'click':null),
        orbit:ui.orbit?.read()??null,
        ...(hit&&ui.center?ui.center(hit):{center:null,visible:false}),
        pointerId:e.pointerId,pointerType:e.pointerType,
        hitId:hit?.s.id??null,capturedId:e.type==='pointerdown'?null:item?.s.id??null})
      if(samples.length>6000) samples.splice(0,1000)
    }
  }
  function stopProgress(a:Extract<Action,{mode:'pending'}>){
    a.stop()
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
    if(a?.mode==='carry')a.stop?.()
    if(a?.mode==='carry'&&a.helper)disconnect(a.helper.pointerId)
    if(current)disconnect(current.id)
    return current
  }
  function cancel(e?:PointerEvent){
    // A normal pointerup also generates lostpointercapture after clear().
    if(!e)missUntil=0
    if(!e||camera?.owns(e.pointerId)){
      if(e) record(e)
      camera?.cancel()
    }
    if(e&&endHelper(e))return
    if(e && e.pointerId!==press?.id) return
    clearRailNotice()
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
    if(blocked()||signal.aborted||stale()||!canvas.hasPointerCapture(p.id)){cancel();return}
    // A move or release queued during a slow frame still belongs to its
    // original time, even when dispatched after the long-press deadline.
    const elapsed=elapsedSince(a.since,e)
    const carry=elapsed>=waitMs
    if(!carry&&(!e||Math.hypot(p.x-e.clientX,p.y-e.clientY)<=tolerance(a.down))){
      // A timer can wake a fraction of one millisecond early.
      if(e)a.at=e
      else a.stop=defer(Math.ceil(waitMs-elapsed),()=>choose(p))
      return
    }
    const point=new Vector3()
    // A dynamic object may have rolled away during the hold. Do not grab air.
    if(ui.pick(a.down,point)!==p.item){cancel();return}
    if(carry){
      const center=new Vector3().copy(p.item.body.translation())
      if(!sim.grab(p.item)){cancel();return}
      p.drag={plane:planeAt(point),offset:center.clone().sub(point),last:center,lag:new Vector3(),moved:false}
      p.action={mode:'carry',start:now(),from:center.y,
        height:Math.max(center.y,p.item.drag?.carryHeight??center.y),at:a.at,raising:true}
      if(time&&time.units%50!==0)p.action.stop=time.defer(riseMs,()=>{
        if(press===p&&p.action?.mode==='carry'&&p.action.raising)sync()
      })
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
    if(stale())return cancel()
    if(!press&&!camera?.active){
      if(ui.viewReady?.()===false)return
      basis=viewport()
      pose=ui.framing?ui.orbit?.read():undefined
      layout=ui.framing?.read().revision
      ratio=globalThis.devicePixelRatio??1
    }
    if(press){
      const a=press.action
      if(touch(e)&&!e.isPrimary){
        if(a?.mode==='carry'&&touch(a.at)&&!a.helper){
          try{canvas.setPointerCapture(e.pointerId);a.helper=e}catch{cancel()}
        }else if(press.item.drag?.rail||(!a&&!press.drag))cancel()
      }
      return
    }
    if(!e.isPrimary&&!camera?.active) return
    missUntil=0
    clearRailNotice()
    const point=new Vector3()
    // Count accepted actions before grab() can append one. Two presses
    // can belong to the same next simulation step.
    const actionIndex=import.meta.env.MODE==='observe'?sim.pendingActionCount?.():undefined
    let ray:PickEvidence|undefined
    const item=ui.pick(e,point,import.meta.env.MODE==='observe'?value=>{ray=value}:undefined)
    if(camera?.active || !item || item.locked || !(item.drag||item.click)){
      camera?.start(e)
      record(e,item,ray,actionIndex)
      return
    }
    const next:Press={item,id:e.pointerId,x:e.clientX,y:e.clientY}
    if(ui.framing&&item.drag&&!stableRay(ui.aim(e).direction.y))return
    if(item.drag?.gesture==='pushLift'){
      const since=time?time.now():eventTime(e)
      next.action={mode:'pending',since,down:e,at:e,
        stop:defer(time?waitMs:Math.max(0,since+waitMs-now()),()=>choose(next)),ring:showProgress(e)}
    }else if(item.drag){
      const p=new Vector3().copy(item.body.translation())
      // For perspective, the plane through the centre changes the apparent
      // distance of an off-centre surface point as it moves across the screen.
      const plane=planeAt(point)
      if(!ui.aim(e).intersectPlane(plane,point))return
      let rail:RailGrip|undefined
      if(ui.framing&&item.drag.rail){
        const dir=ui.railDirection(point,item.s.physics.translations?.[0]?0:2)
        if(!dir)return
        rail={x:e.clientX,y:e.clientY,dx:dir.x,dy:dir.y,along:0}
      }
      if(!sim.grab(item))return
      ui.setAnchor?.(item,point)
      next.drag={plane,offset:p.clone().sub(point),last:p,lag:new Vector3(),moved:false,rail}
      if(item.drag.lift||item.drag.liftMode==='adaptive') dragTo(e,item,next.drag)
      effects.play('grab')
    }
    press=next
    record(e,item,ray,actionIndex)
    try{ canvas.setPointerCapture(e.pointerId) }catch{ cancel() }
  }
  function dragTo(e:PointerEvent,item:Item,drag:Drag,height?:number){
    const ray=ui.aim(e)
    const vertical=item.drag?.liftMode==='vertical'
    // Fixed-camera kinematic drags predate ray-compensated carrying. Their
    // waypoints refer to the original XZ plane, even for tall lifts.
    const planar=!ui.orbit&&item.s.physics.type==='kinematic'&&item.drag?.liftMode!=='adaptive'
    // A vertical carry uses the original surface plane for XZ and the world
    // up axis for height. Neither the lift animation nor the helper finger
    // should turn sub-threshold jitter into horizontal travel.
    let hit=(vertical||ui.framing)&&!stableRay(ray.direction.y)?null:ray.intersectPlane(drag.plane,new Vector3())
    if(hit&&drag.rail){
      // Keep the raw horizon check. Then remove perpendicular screen drift
      // BEFORE unprojecting: a vertical swipe can change world X in perspective.
      const r=drag.rail
      const along=(e.clientX-r.x)*r.dx+(e.clientY-r.y)*r.dy
      // A roundoff-only delta must not spend blocked travel or clear its cue.
      if(Math.abs(along-r.along)>1e-7)r.along=along
      const axisRay=ui.aim({clientX:r.x+r.dx*r.along,clientY:r.y+r.dy*r.along})
      hit=stableRay(axisRay.direction.y)?axisRay.intersectPlane(drag.plane,hit):null
    }
    if(ui.framing){
      if(!hit){drag.suspended=true;return}
      if(drag.suspended){
        // The 150 ms lift can finish while the original ray is unavailable.
        // Apply only its elapsed height through the normal collision sweep,
        // then rebase on the reachable pose (also for ray-aligned lifts).
        if(height!==undefined&&height!==item.destination[1]){
          const [x,,z]=item.destination
          sim.move(item,[x,item.start[1],z],up,height)
        }
        // Rebase the original contact plane at the last reachable pose.
        // Never charge travel through the horizon to the first valid ray.
        const axis=vertical||planar?up:ray.direction.clone().divideScalar(ray.direction.y)
        drag.last.fromArray(item.destination).addScaledVector(axis,item.start[1]-item.destination[1])
        drag.offset.subVectors(drag.last,hit)
        drag.lag.set(0,0,0)
        drag.suspended=false
        // The pointer may now be metres away from the held object. Until a
        // fresh pickup, keep motion relative and let only the physical pose
        // decide whether a release is close enough to snap.
        drag.rebased=true
        return
      }
    }
    if(!vertical&&(!hit||Math.abs(ray.direction.y)<1e-6)) return
    const travel=vertical&&!drag.moved?null:hit
    const pos=travel ? travel.add(drag.offset) : drag.last.clone()
    if(vertical&&travel&&!drag.rebased)aimAtOpening(item,ray,pos)
    if(ui.framing&&item.drag?.rail){
      // Sideways motion must not consume any blocked travel on the rail.
      const cross=item.s.physics.translations?.[0]?2:0
      pos.setComponent(cross,drag.last.getComponent(cross))
    }
    // Discard blocked travel, then close the gap gradually as the pointer moves.
    // A stationary pointer (including pointerup) cannot spend old motion in one jump.
    const correction=.45*pos.distanceTo(drag.last)
    drag.last.copy(pos)
    drag.lag.setLength(Math.max(0,drag.lag.length()-correction))
    const target=pos.sub(drag.lag).toArray()
    const actual=height!==undefined
      ? sim.move(item,target,vertical?up:ray.direction.clone().divideScalar(ray.direction.y),height)
      : item.drag?.lift||item.drag?.liftMode==='adaptive'
      ? sim.move(item,target,planar?up:ray.direction.clone().divideScalar(ray.direction.y))
      : sim.move(item,target)
    if(actual){
      drag.lag.subVectors(drag.last,actual)
      if(item.drag?.rail){
        const axis=item.s.physics.translations?.[0]?0:2
        drag.lag.setComponent(axis===0?2:0,0)
        // Compare only the legal axis. Orthogonal finger drift is not a collision.
        // Pointerup at the last coordinate spends no travel and must not erase the cue.
        if(correction>0){
          const [lo,hi,pitch]=item.drag.rail
          const requested=target[axis],bounded=MathUtils.clamp(requested,lo,hi)
          const tolerance=pitch*.04
          railNotice=Math.abs(bounded-actual.getComponent(axis))>tolerance?'blocked':
            Math.abs(requested-bounded)>tolerance?'end':undefined
          railUntil=now()+850
        }
      }
    }
  }
  function follow(p:Press,e:PointerEvent){
    const a=p.action
    if(a?.mode==='push'){
      const ray=ui.aim(e)
      const pos=(ui.framing||p.item.drag?.liftMode==='vertical')&&!stableRay(ray.direction.y)
        ?null:ray.intersectPlane(a.plane,new Vector3())
      // Keeping the previous constraint alive would keep applying force.
      if(!pos&&ui.framing)return cancel()
      if(pos)sim.push(p.item,pos)
    }else if(a?.mode==='carry'&&p.drag){
      a.at=e
      p.drag.moved ||= Math.hypot(p.x-e.clientX,p.y-e.clientY)>tolerance(e)
      const t=Math.min(1,elapsedSince(a.start)/riseMs)
      a.raising=t<1
      dragTo(e,p.item,p.drag,a.from+(a.height-a.from)*t*t*(3-2*t))
    }
  }
  function adjust(p:Press,dy:number){
    const a=p.action
    // A suspended ray has no usable contact plane. Never queue changes
    // for re-entry. The original timed lift continues on its own clock.
    if(a?.mode!=='carry'||p.drag?.suspended)return
    a.height=Math.min(Math.max(6,a.from),Math.max(0,a.height+dy))
    follow(p,a.at)
  }
  canvas.addEventListener('wheel',e=>{
    if(blocked()||press?.action?.mode!=='carry')return
    e.preventDefault()
    if(stale())return cancel()
    adjust(press,-e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)*.002)
  },{passive:false,signal})
  // Keep the platform's touch callout from stealing the long press.
  canvas.addEventListener('contextmenu',e=>{
    const a=press?.action
    if(a?.mode==='pending'&&touch(a.down)||a?.mode==='carry'&&touch(a.at))e.preventDefault()
  },{signal})
  function move(e:PointerEvent){
    if(stale())return cancel()
    if(camera?.owns(e.pointerId)){
      camera.move(e)
      record(e)
      return
    }
    if(!press || blocked())return
    const a=press.action
    if(a?.mode==='carry'&&a.helper?.pointerId===e.pointerId){
      adjust(press,(a.helper.clientY-e.clientY)*.01)
      // Advance the baseline even if this sample was discarded.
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
    if(stale())return cancel()
    if(camera?.owns(e.pointerId)){
      camera.move(e)
      record(e)
      camera.cancel()
      return
    }
    if(endHelper(e))return
    if(!press){if(!blocked())record(e);return}
    if(e.pointerId!==press.id)return
    if(blocked()) return cancel(e)
    choose(press,e)
    if(!press)return
    const {item,drag,x,y,action}=press
    record(e,item)
    if(action?.mode==='push'||action?.mode==='carry'){
      follow(press,e)
      if(!press)return
      if(drag?.suspended)return cancel()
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
      if(drag.suspended){sim.release(item,true);return}
      sim.release(item)
      effects.play('drop')
      if(item.locked) effects.burst(e.clientX,e.clientY)
    }else if(item.click&&Math.hypot(x-e.clientX,y-e.clientY)<=10){
      // Pointer capture can deliver a release just outside the canvas.
      // A projected triangle beyond the visible edge is not a tap target.
      const rect=canvas.getBoundingClientRect?.()
      const outside=rect&&(e.clientX<rect.left||e.clientX>=rect.right||e.clientY<rect.top||e.clientY>=rect.bottom)
      if(outside||ui.pick(e)!==item){
        if(item.alive&&item.wander&&item.click.action==='eliminate')missUntil=now()+800
      }else if(sim.click(item)){
        effects.play('hit')
        effects.burst(e.clientX,e.clientY)
      }
    }
  }
  canvas.addEventListener('pointerdown',start,{signal})
  canvas.addEventListener('pointermove',move,{signal})
  canvas.addEventListener('pointerup',finish,{signal})
  canvas.addEventListener('pointercancel',cancel,{signal})
  canvas.addEventListener('lostpointercapture',cancel,{signal})
  window.addEventListener('blur',()=>cancel(),{signal})
  // A pointerup from the old projection must never be interpreted with the
  // new camera. This clears pending timers, both captures and camera pinches.
  const resized=()=>cancel()
  window.addEventListener('resize',resized,{signal})
  window.addEventListener('orientationchange',resized,{signal})
  window.screen?.orientation?.addEventListener('change',resized,{signal})
  window.visualViewport?.addEventListener('resize',resized,{signal})
  signal.addEventListener('abort',()=>cancel(),{once:true})
  // Reject a stale driver before the solver uses it, even when a CSS
  // translation produces neither a resize nor a new pointer event.
  function cancelStale(){
    if(ui.framing&&stale())cancel()
  }
  function sync(){
    if(blocked()||sim.hold.events||stale() || (press && (press.drag||press.action?.mode==='push')&&!press.item.dragging))return cancel()
    if(!press)return
    const a=press.action
    if(a?.mode==='pending'){
      a.ring.style.setProperty('--angle',liftProgress()*360+'deg')
    }else if(a?.mode==='carry'&&a.raising)follow(press,a.at)
  }
  function liftProgress(){
    const a=press?.action
    return a?.mode==='pending'?Math.min(1,elapsedSince(a.since)/waitMs):0
  }
  return {cancel,cancelStale,sync,samples,get received(){return received},get pressed(){return press?.item},
    clearRailNotice,get railNotice(){return railUntil>now()?railNotice:undefined},
    get missed(){return missUntil>now()},
    get gesture(){return press?.action?.mode??'idle'},
    get carryPointer(){
      const a=press?.action
      if(a?.mode==='carry')return {clientX:a.at.clientX,clientY:a.at.clientY,
        ...(press?.drag?.suspended?{suspended:true}:{})}
    },
    get liftProgress(){return liftProgress()},
    get carryHeight(){return press?.action?.mode==='carry'?press.action.height:null}}
}
