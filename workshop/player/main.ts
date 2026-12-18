import R from '@dimforge/rapier3d-compat'
import {Plane,Vector3} from 'three'
import {simulate,dt,type Level} from '../engine/world'
import {validate} from '../contracts/validate'
import {view} from './view'
const $=(s:string)=>document.querySelector<HTMLElement>(s)!
const dialog=document.querySelector('dialog')!,canvas=document.querySelector('canvas')!
const q=new URLSearchParams(location.search),id=q.get('id')??'lab',v=q.get('v')??'1'
const restart=()=>location.reload()
$('#reset').onclick=restart
document.querySelectorAll('a').forEach(a=>a.classList.toggle('active',a.search===`?id=${id}&v=${v}`))
function message(title:string,text:string,button:string,action=restart){
 $('h2').textContent=title;$('dialog p').textContent=text;$('#action').textContent=button;$('#action').onclick=()=>{dialog.close();action()};dialog.showModal()
}
dialog.oncancel=e=>e.preventDefault()
function error(e:unknown){message('场景无法运行',String(e),'重试')}
async function start(){
 if(!canvas.getContext('webgl2',{alpha:true,antialias:true}))throw Error('需要支持 WebGL 2 的浏览器')
 if(typeof WebAssembly==='undefined')throw Error('WASM 不可用')
 if(!/^[\w-]+$/.test(id)||!/^\d+$/.test(v))throw Error('关卡地址无效')
 const resp=await fetch(`/levels/${id}/${v}/level.json`)
 if(!resp.ok)throw Error('找不到关卡资源')
 const level:Level=await resp.json();validate('Level',level)
 if(level.id!==id||String(level.revision)!==v)throw Error('关卡版本不匹配')

 try{await R.init()}catch{throw Error('WASM 物理模块启动失败')}
 const sim=simulate(level)
 const ui='art' in level.scene ? await (await import('./gallery')).gallery(sim,level,canvas) : view(sim,level,canvas)
 $('#seconds').textContent=String(level.winCondition.seconds)
 let paused=false,last=performance.now(),debt=0
 type Item=typeof sim.items[number]
 let grab:{o:Item,pointer:number,offset:Vector3,plane:Plane}|undefined
 function release(){if(grab){sim.release(grab.o);grab=undefined}}
 canvas.onpointerdown=e=>{
  if(paused||sim.hold.events||grab||!e.isPrimary||e.button!==0)return
  const o=ui.pick(e);if(!o?.s.behaviors?.some(b=>b.type==='drag'))return
  const p=new Vector3().copy(o.body.translation()),plane=new Plane(new Vector3(0,1,0),-p.y)
  const offset=p.sub(ui.aim(e).intersectPlane(plane,new Vector3())!)
  grab={o,pointer:e.pointerId,offset,plane};canvas.setPointerCapture(e.pointerId)
  o.dragging=true;o.body.setBodyType(R.RigidBodyType.KinematicPositionBased,true)
 }
 canvas.onpointermove=e=>{
  if(grab?.pointer!==e.pointerId)return
  const {o,plane,offset}=grab
  const pos=ui.aim(e).intersectPlane(plane,new Vector3())!.add(offset)
  o.body.setNextKinematicTranslation(pos)
 }
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(grab?.pointer===e.pointerId)release()}
 window.onblur=release
 $('#pause').onclick=()=>{
  if(sim.hold.events||paused)return
  paused=true;release();message('已暂停','场景和计时已冻结','继续',()=>{last=performance.now();paused=false})
 }
 function draw(now:number){
  try{
   if(!paused&&!sim.hold.events){
    debt+=Math.min(.15,Math.max(0,(now-last)/1000))
    while(debt>=dt&&!sim.hold.events){sim.step();debt-=dt;if(grab&&!grab.o.dragging)release()}
    ui.render()
    $('#status').textContent=sim.count?`区内剩余　${sim.count} / ${sim.targets.length}`:grab?'松开手指':'保持在区域外…'
    $('#track div').style.width=`${100*sim.hold.elapsed/sim.hold.ticks}%`
    if(sim.hold.events){release();setTimeout(()=>message('挑战成功！','条纹区已清空','再玩一次'),350)}
   }
   last=now;requestAnimationFrame(draw)
  }catch(e){error(e)}
 }
 ui.render();requestAnimationFrame(draw)
 if(import.meta.env.MODE==='observe')Object.assign(window,{observe:()=>structuredClone(ui.observe())})
 requestAnimationFrame(()=>requestAnimationFrame(()=>{canvas.dataset.ready='1';performance.mark('interactive')}))
}
start().catch(error)

