import R from '@dimforge/rapier3d-compat'
import {simulate,dt,type Level,type Sim} from '../engine/world'
import {validate} from '../contracts/validate'
import {view} from './view'
import {PlayClock} from './clock'
import {buildEffects} from './effects'
import {controls} from './input'

const $=(selector:string)=>document.querySelector<HTMLElement>(selector)!
const canvas=document.querySelector('canvas')!
const dialog=document.querySelector('dialog')!
const pause=document.querySelector<HTMLButtonElement>('#pause')!
const effects=buildEffects(document.querySelector('#sound')!,$('#particles'))
const nav=$('nav')
const defaultLinks=Array.from(nav.children)
const status=$('#status')
const track=$('#track div')
const action=$('#action')
let current:AbortController|undefined
let physicsReady:Promise<void>|undefined

function message(title:string,text:string,button:string,onAction:()=>void=restart){
  $('h2').textContent=title
  $('dialog p').textContent=text
  action.textContent=button
  action.onclick=()=>{
    action.onclick=null
    dialog.close()
    onAction()
  }
  dialog.showModal()
}

function showHeading(level:Level){
  const {title,task}=level.scene
  const rule=level.winCondition
  const legacy=!title&&!task&&rule.type==='hold'&&rule.child.type==='all'
    &&rule.child.children.some(c=>c.type==='countInZone')
  document.title=title??(legacy?'浮岛实验室 · 物理工坊':'互动游戏工坊')
  $('h1').textContent=title??(legacy?'移出条纹区':'互动挑战')
  $('main p').textContent=task??(legacy?'将目标移出条纹区，松手后保持 '+rule.seconds+' 秒':'')
  $('small').textContent=legacy?'PHYSICS　/　01':'V '+level.revision
  $('.brand').lastChild!.textContent=legacy?'浮岛实验室':'互动工坊'
  if(legacy && defaultLinks.some(link=>link.getAttribute('href')==='?id='+level.id+'&v='+level.revision)){
    nav.replaceChildren(...defaultLinks)
    for(const el of nav.querySelectorAll('a')) el.classList.toggle('active',el.search==='?id='+level.id+'&v='+level.revision)
  }
}

function run(level:Level,sim:Sim,ui:ReturnType<typeof view>,signal:AbortSignal,fail:(error:unknown)=>void){
  const win=level.onWin[0]
  // Always allow the success particles (340 ms) and chime to finish before opening the dialog.
  const clock=new PlayClock(performance.now(),dt,Math.max(.35,win.motion?.seconds??0))
  const input=controls(canvas,signal,sim,ui,effects,()=>clock.paused||!!sim.hold.events)
  const clearance=!!sim.targets.length && !level.scene.task
  const total=sim.items.filter(o=>o.click?.action==='eliminate').length
  let raf=0
  let rendered=0
  let ready=false
  const history:{tick:number,time:number,elapsed:number,pageShown:boolean}[]=[]
  const pauses:{tick:number,time:number,paused:boolean}[]=[]
  const stepButton=import.meta.env.MODE==='observe'?document.createElement('button'):null

  function simulateStep(){
    sim.step()
    input.sync()
    if(!sim.hold.events) return false
    effects.play('win')
    effects.burst(innerWidth/2,innerHeight*.45)
    return true
  }
  function render(){
    const pose=ui.render(clock.presenting?win.motion:undefined,clock.elapsed,input.pressed)
    if(import.meta.env.MODE==='observe' && clock.presenting){
      history.push({tick:sim.tick,time:performance.now(),elapsed:clock.elapsed,pageShown:false,...pose})
    }
    rendered++
    const eliminated=total?sim.items.filter(o=>o.click?.action==='eliminate'&&!o.alive).length:0
    const progress=clock.presenting?1:total?eliminated/total:sim.hold.elapsed/Math.max(1,sim.hold.ticks)
    const hint=clock.presenting?'目标达成！':input.pressed?.dragging?'松开手指':
      clearance?sim.count?'区内剩余　'+sim.count+' / '+sim.targets.length:'保持在区域外…':
      total?'已消灭　'+eliminated+' / '+total:sim.hold.elapsed?'保持当前状态…':'挑战中'
    if(status.textContent!==hint) status.textContent=hint
    track.style.width=100*progress+'%'
  }
  function draw(now:number){
    try{
      if(!clock.paused){
        const finished=clock.advance(now,simulateStep)
        render()
        if(finished && ready){
          pause.disabled=true
          message('挑战成功！',win.message??(clearance?'条纹区已清空':'已完成目标'),'再玩一次')
          if(import.meta.env.MODE==='observe') history.push({...history.at(-1)!,time:performance.now(),pageShown:true})
          return
        }
      }
      if(!ready&&rendered>=3){
        ready=true
        canvas.dataset.ready='1'
        performance.mark('interactive')
      }
      raf=requestAnimationFrame(draw)
    }catch(error){fail(error)}
  }
  function freeze(){
    if(clock.paused||pause.disabled) return
    input.cancel()
    clock.pause()
    if(import.meta.env.MODE==='observe') pauses.push({tick:sim.tick,time:performance.now(),paused:true})
    effects.pause()
    if(stepButton) stepButton.hidden=clock.presenting
    message('已暂停','场景和计时已冻结','继续',()=>{
      clock.resume(performance.now())
      if(import.meta.env.MODE==='observe') pauses.push({tick:sim.tick,time:performance.now(),paused:false})
      effects.resume()
      if(stepButton) stepButton.hidden=true
    })
  }
  pause.disabled=false
  pause.addEventListener('click',freeze,{signal})
  document.addEventListener('visibilitychange',()=>{if(document.hidden) freeze()},{signal})
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(raf)
    effects.reset()
    stepButton?.remove()
    if(import.meta.env.MODE==='observe') Reflect.deleteProperty(window,'observe')
  },{once:true})
  if(import.meta.env.MODE==='observe'&&stepButton){
    stepButton.id='step'
    stepButton.textContent='单步'
    stepButton.hidden=true
    stepButton.onclick=()=>{
      if(clock.paused&&!clock.presenting){
        try{
          clock.single(simulateStep)
          render()
          stepButton.hidden=clock.presenting
        }catch(error){fail(error)}
      }
    }
    action.before(stepButton)
    Object.assign(window,{observe:()=>structuredClone({...ui.observe!(),input:input.samples,
      tick:sim.tick,paused:clock.paused,detail:sim.hold.detail,
      seed:level.seed,dt,ready,pauses,
      presentation:{active:clock.presenting,started:history[0]?.time,history,elapsed:clock.elapsed},rendered})})
  }
  render()
  raf=requestAnimationFrame(draw)
}

async function restart(){
  current?.abort()
  const session=current=new AbortController()
  const {signal}=session
  function fail(error:unknown){
    if(signal.aborted) return
    session.abort()
    dialog.close()
    pause.disabled=true
    delete canvas.dataset.ready
    status.textContent='加载或运行失败'
    message('场景无法运行',String(error),'重试')
  }
  dialog.close()
  action.onclick=null
  pause.disabled=true
  nav.replaceChildren()
  document.body.classList.remove('gallery')
  for(const property of ['--sky','--base','--accent']) document.body.style.removeProperty(property)
  delete canvas.dataset.models
  delete canvas.dataset.ready
  performance.clearMarks('interactive')
  status.textContent='正在准备场景…'
  track.style.width='0%'
  $('main').hidden=true
  try{
    if(!canvas.getContext('webgl2',{alpha:true,antialias:true})) throw Error('需要支持 WebGL 2 的浏览器')
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail('图形设备连接中断')},{signal})
    if(typeof WebAssembly==='undefined') throw Error('WASM 不可用')
    const q=new URLSearchParams(location.search),id=q.get('id')??'lab',v=q.get('v')??'1'
    if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(id)||!/^\d+$/.test(v)) throw Error('关卡地址无效')
    const resp=await fetch('/levels/'+id+'/'+v+'/level.json',{signal})
    if(!resp.ok) throw Error('找不到关卡资源')
    const level:Level=await resp.json()
    signal.throwIfAborted()
    validate('Level',level)
    if(level.id!==id||String(level.revision)!==v) throw Error('关卡版本不匹配')
    showHeading(level)
    status.textContent='正在启动物理环境…'
    try{
      physicsReady??=R.init()
      await physicsReady
    }catch{
      physicsReady=undefined
      throw Error('WASM 物理模块启动失败')
    }
    signal.throwIfAborted()
    const sim=simulate(level)
    signal.addEventListener('abort',sim.dispose,{once:true})
    const ui=level.scene.art
      ? await (await import('./gallery')).gallery(sim,level,canvas,signal)
      : view(sim,level,canvas,signal)
    signal.throwIfAborted()
    $('main').hidden=false
    run(level,sim,ui,signal,fail)
  }catch(error){fail(error)}
}

dialog.oncancel=e=>e.preventDefault()
$('#reset').onclick=restart
nav.addEventListener('click',event=>{
  const link=event.target instanceof Element?event.target.closest('a'):null
  if(!link||event.button!==0||event.ctrlKey||event.shiftKey||event.altKey||event.metaKey) return
  event.preventDefault()
  if(link.href!==location.href) history.pushState(null,'',link.href)
  void restart()
})
window.addEventListener('popstate',restart)
void restart()
