import {Matrix4,Quaternion,Vector3} from 'three'
import {clipProjector} from './clip'
import type {Sim} from '../engine/world'
import type {bindView} from './stage'

// Only referenced in observe builds. Never add collision drawings to the pick list.
export function debugView(sim:Sim,ui:ReturnType<typeof bindView>,signal:AbortSignal){
  const layer=document.createElement('canvas')
  layer.id='physics-overlay'
  layer.style.cssText='position:fixed;inset:0;pointer-events:none;filter:none'
  const button=document.createElement('button')
  button.textContent='显示碰撞'
  button.style.cssText='position:fixed;left:10px;bottom:8px;width:82px;height:30px;font-size:14px;border-radius:12px'
  layer.hidden=true
  button.onclick=()=>{
    layer.hidden=!layer.hidden
    button.textContent=layer.hidden?'显示碰撞':'隐藏碰撞'
    draw()
  }
  document.body.append(layer,button)
  signal.addEventListener('abort',()=>{layer.remove();button.remove()},{once:true})
  if(ui.framing){
    // A paused player can resize without rendering. Keep the toggle enabled
    // but discard lines from the old canvas until the next matching frame.
    const clearStale=()=>{
      if(!layer.hidden&&!ui.viewReady())layer.getContext('2d')!.clearRect(0,0,layer.width,layer.height)
    }
    window.addEventListener('resize',clearStale,{signal})
    if(typeof ResizeObserver!=='undefined'){
      const resize=new ResizeObserver(clearStale)
      resize.observe(ui.visualSource!().stage.gl.domElement)
      signal.addEventListener('abort',()=>resize.disconnect(),{once:true})
    }
  }
  function draw(){
    if(layer.hidden)return
    if(ui.framing&&!ui.viewReady()){
      layer.getContext('2d')!.clearRect(0,0,layer.width,layer.height)
      return
    }
    const frame=sim.frames.at(-1)
    if(!frame)return
    const {projection,grab,supports,guide}=ui.observe!()
    const project=clipProjector(new Matrix4().fromArray(projection.matrix),projection)
    if(layer.width!==innerWidth)layer.width=innerWidth
    if(layer.height!==innerHeight)layer.height=innerHeight
    const ctx=layer.getContext('2d')!
    ctx.clearRect(0,0,layer.width,layer.height)
    function dot(pos:Vector3,radius:number,color:string,outline=false){
      const p=project.point(pos)
      if(!p)return
      ctx.beginPath();ctx.arc(...p,radius,0,Math.PI*2)
      ctx.fillStyle=color;ctx.fill()
      if(outline){ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke()}
    }
    function line(a:Vector3,b:Vector3,color:string,width=1){
      const p=project.line(a,b)
      if(!p)return
      ctx.strokeStyle=color
      ctx.lineWidth=width
      ctx.beginPath()
      ctx.moveTo(...p[0]);ctx.lineTo(...p[1]);ctx.stroke()
    }
    for(const o of frame.objects)if(o.enabled&&o.alive){
      collisionLines(o.colliders,line,o.dragging?'#ff4028':'#113a64ab')
      if(o.worldCom&&o.mass)dot(new Vector3(...o.worldCom),3,'#9128d7')
      if(o.dragging&&supports[o.id]){
        const p=new Vector3(...o.position)
        line(p,p.clone().setY(supports[o.id].y),'#ff6c00',3)
      }
    }
    for(const c of frame.contacts){
      const p=new Vector3(...c.point)
      line(p,new Vector3(...c.normal).multiplyScalar(.36).add(p),'#00da94',3)
    }
    if(guide?.landing)dot(new Vector3(...guide.landing.contact),4,'#ff6c00')
    if(grab)dot(new Vector3(...grab.world),6,'#f03320',true)
  }
  return draw
}

type Colliders=Sim['frames'][number]['objects'][number]['colliders']
export function collisionLines(colliders:Colliders,line:(a:Vector3,b:Vector3,color:string)=>void,color:string){
  for(const c of colliders){
    if(!c.present||!c.position||!c.orientation)continue
    const center=new Vector3(...c.position),q=new Quaternion(...c.orientation)
    if(c.shape==='cylinder'){
      const at=(i:number,s:number)=>{
        const a=i*Math.PI/16
        return new Vector3(Math.sin(a)*c.size[0]/2,s*c.size[1]/2,Math.cos(a)*c.size[2]/2)
          .applyQuaternion(q).add(center)
      }
      for(let i=0;i<32;i++){
        for(const s of [1,-1])line(at(i,s),at(i+1,s),color)
        if(i%4===0)line(at(i,-1),at(i,1),color)
      }
    }else if(c.shape==='ball'){
      for(const dir of ['x','y','z'] as const){
        const arc=(i:number)=>{
          const a=i*Math.PI/16,p=new Vector3(Math.sin(a),Math.cos(a),0)
          if(dir==='x')p.set(0,p.y,p.x)
          if(dir==='y')p.set(p.x,0,p.y)
          return p.multiplyScalar(c.size[0]/2).add(center)
        }
        for(let i=0;i<32;i++)line(arc(i),arc(i+1),color)
      }
    }else{
      const points=Array.from({length:8},(_,i)=>new Vector3(...c.size)
        .multiply(new Vector3(i&1?.5:-.5,i&2?.5:-.5,i&4?.5:-.5)).applyQuaternion(q).add(center))
      points.forEach((p,i)=>{for(const j of [1,2,4])if(!(i&j))line(p,points[i+j],color)})
    }
  }
}
