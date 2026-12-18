import {Plane,Vector3} from 'three'
import type {Sim} from '../engine/world'
import type {bindView} from './stage'
import type {buildEffects} from './effects'

type Item=Sim['items'][number]
type Press={item:Item,id:number,x:number,y:number,drag?:{offset:Vector3,plane:Plane}}
type Feedback=ReturnType<typeof buildEffects>

export function controls(canvas:HTMLCanvasElement, signal:AbortSignal, sim:Sim,
                         ui:ReturnType<typeof bindView>, effects:Feedback, blocked:()=>boolean){
  let press:Press|undefined
  const samples:{type:string,tick:number,time:number,x:number,y:number,hitId:string|null,capturedId:string|null,
    pointerId:number,pointerType:string}[]=[]
  function record(e:PointerEvent,item?:Item){
    if(import.meta.env.MODE==='observe'){
      const hit=e.type==='pointerdown'?item:ui.pick(e)
      samples.push({type:e.type,tick:sim.tick,time:e.timeStamp,x:e.clientX,y:e.clientY,
        pointerId:e.pointerId,pointerType:e.pointerType,
        hitId:hit?.s.id??null,capturedId:e.type==='pointerdown'?null:item?.s.id??null})
      if(samples.length>6000) samples.splice(0,1000)
    }
  }
  function clear(){
    const current=press
    press=undefined
    if(current && canvas.hasPointerCapture(current.id)) canvas.releasePointerCapture(current.id)
    return current
  }
  function cancel(e?:PointerEvent){
    if(e && e.pointerId!==press?.id) return
    const current=clear()
    if(current?.drag) sim.release(current.item,true)
    if(e) record(e,current?.item)
  }
  function start(e:PointerEvent){
    if(blocked() || press || !e.isPrimary || e.button!==0) return
    const item=ui.pick(e)
    record(e,item)
    if(!item || item.locked || !(item.drag||item.click)) return
    const next:Press={item,id:e.pointerId,x:e.clientX,y:e.clientY}
    if(item.drag){
      const p=new Vector3().copy(item.body.translation())
      const plane=new Plane(new Vector3(0,1,0),-p.y)
      const point=ui.aim(e).intersectPlane(plane,new Vector3())
      if(!point || !sim.grab(item)) return
      next.drag={plane,offset:p.sub(point)}
      effects.play('grab')
    }
    press=next
    try{ canvas.setPointerCapture(e.pointerId) }catch{ cancel() }
  }
  function dragTo(e:PointerEvent,item:Item,drag:NonNullable<Press['drag']>){
    const pos=ui.aim(e).intersectPlane(drag.plane,new Vector3())
    if(pos) sim.move(item,pos.add(drag.offset).toArray())
  }
  function move(e:PointerEvent){
    if(!press || e.pointerId!==press.id || blocked()) return
    const {item,drag,x,y}=press
    record(e,item)
    if(drag){
      dragTo(e,item,drag)
    }else if(Math.hypot(x-e.clientX,y-e.clientY)>10){
      cancel()
    }
  }
  function finish(e:PointerEvent){
    if(!press || e.pointerId!==press.id) return
    if(blocked()) return cancel(e)
    const {item,drag,x,y}=press
    clear()
    record(e,item)
    if(drag){
      dragTo(e,item,drag)
      sim.release(item)
      effects.play('drop')
      if(item.locked) effects.burst(e.clientX,e.clientY)
    }else if(Math.hypot(x-e.clientX,y-e.clientY)<=10 && ui.pick(e)===item && sim.click(item)){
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
  signal.addEventListener('abort',()=>clear(),{once:true})
  function sync(){
    if(sim.hold.events || (press?.drag && !press.item.dragging)) cancel()
  }
  return {cancel,sync,samples,get pressed(){return press?.item}}
}
