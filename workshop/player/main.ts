import R from '@dimforge/rapier3d-compat'
import {simulate,dt,type Level,type Sim} from '../engine/world'
import {validate} from '../contracts/validate'
import {view} from './view'
import {PlayClock} from './clock'
import {placementGoals} from './placement'
import {buildEffects} from './effects'
import {controls} from './input'
import {initial,resource} from './resources'
import {selectLevel,showGroup} from './navigation'
import {debugView} from './debug-view'
import {diagnostics,drawSample} from './diagnostics'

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
const next=document.createElement('button')
next.id='next'
next.hidden=true
action.after(next)
let current:AbortController|undefined
let physicsReady:Promise<void>|undefined
let external=false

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
  if(!external && legacy && defaultLinks.some(link=>link.getAttribute('href')==='?id='+level.id+'&v='+level.revision)){
    nav.replaceChildren(...defaultLinks)
    for(const el of nav.querySelectorAll('a')) el.classList.toggle('active',el.search==='?id='+level.id+'&v='+level.revision)
  }
}

function run(level:Level,sim:Sim,ui:ReturnType<typeof view>,signal:AbortSignal,fail:(error:unknown)=>void,startedAt:number){
  const win=level.onWin[0]
  // Always allow the success particles (340 ms) and chime to finish before opening the dialog.
  const clock=new PlayClock(performance.now(),dt,Math.max(.35,win.motion?.seconds??0))
  const input=controls(canvas,signal,sim,ui,effects,()=>clock.paused||!!sim.hold.events)
  const clearance=!!sim.targets.length && !level.scene.task
  const total=sim.items.filter(o=>o.click?.action==='eliminate').length
  const goals=placementGoals(level)
  const collection=document.body.classList.contains('collection')
  const pushLift=sim.items.some(o=>o.drag?.gesture==='pushLift')
  const rail=sim.items.some(o=>o.drag?.rail)
  const undo=rail?document.createElement('button'):null
  if(undo){
    const row=document.createElement('div')
    row.className='rail-controls'
    undo.textContent='↶ 撤销'
    undo.id='undo-rail'
    undo.disabled=true
    undo.onclick=()=>{
      if(!input.pressed&&!clock.paused&&!clock.presenting&&sim.undoRail())effects.play('drop')
    }
    status.before(row)
    row.append(status,undo)
    signal.addEventListener('abort',()=>row.replaceWith(status),{once:true})
  }
  const initialView=ui.orbit?.read()
  const materials=new Map(level.objects.map(o=>[o.id,o.physics.material]))
  const audioEvents:{tick:number,from:string,to:string,played:boolean}[]=[]
  const overlay=import.meta.env.MODE==='observe'&&(level.scene.orbit||new URLSearchParams(location.search).get('colliders')==='1')
    ? debugView(sim,ui,signal) : undefined
  let raf=0
  let rendered=0
  let ready=false
  let readyAt:number|undefined
  const draws:{seq:number}[]=[]
  const switches=import.meta.env.MODE==='observe'?sim.items.filter(o=>o.click?.action==='toggle'):[]
  const history:{tick:number,time:number,elapsed:number,pageShown:boolean}[]=[]
  const pauses:{tick:number,time:number,paused:boolean}[]=[]
  const stepButton=import.meta.env.MODE==='observe'?document.createElement('button'):null
  const metrics=import.meta.env.MODE==='observe'?diagnostics(level,startedAt):undefined

  function simulateStep(){
    sim.step()
    input.sync()
    for(const {from,to,speed} of sim.impacts){
      const played=effects.impact(materials.get(from),materials.get(to),speed)
      if(import.meta.env.MODE==='observe'){
        audioEvents.push({tick:sim.tick,from,to,played})
        if(audioEvents.length>1200)audioEvents.splice(0,200)
      }
    }
    if(!sim.hold.events) return false
    // Reveal the full authored path even if the player zoomed in while clearing it.
    if(win.motion)ui.orbit?.reset()
    effects.play('win')
    effects.burst(innerWidth/2,innerHeight*.45)
    return true
  }
  function render(){
    if((pushLift||rail)&&initialView&&ui.orbit){
      const {zoom,yaw,pitch}=ui.orbit.read()
      document.body.classList.toggle('close-view',zoom>1.05||Math.abs(yaw)>8||pitch>initialView.pitch+6)
    }
    const pose=ui.render(clock.presenting?win.motion:undefined,clock.elapsed,input.pressed,input.carryPointer)
    overlay?.()
    if(import.meta.env.MODE==='observe' && clock.presenting){
      history.push({tick:sim.tick,time:performance.now(),elapsed:clock.elapsed,pageShown:false,...pose})
    }
    rendered++
    const eliminated=total?sim.items.filter(o=>o.click?.action==='eliminate'&&!o.alive).length:0
    const placed=goals.count(sim.hold.detail)
    const progress=clock.presenting?1:total?eliminated/total:collection&&goals.total?placed/goals.total:
      collection&&sim.targets.length?1-sim.count/sim.targets.length:sim.hold.elapsed/Math.max(1,sim.hold.ticks)
    const guide=ui.guide
    if(undo)undo.disabled=!sim.moves||!!input.pressed||clock.presenting
    const clearing=sim.targets.length>0&&!sim.count
      ?input.pressed?.dragging?'请松手':'保持清空…'
      :''
    const hint=clock.presenting?(total?'已消灭　'+eliminated+' / '+total:'目标达成！'):
      rail?'已移开 '+(sim.targets.length-sim.count)+' / '+sim.targets.length+'　·　'+sim.moves+' 步'+(clearing?'　'+clearing:''):
      pushLift&&input.gesture==='pending'?'继续按住拿起':
      pushLift&&input.gesture==='push'?'推动中　·　松手停止施力':
      guide?.state==='snap'?'已对准　·　松手归位':
      guide?.state==='blocked'?'移动受阻　·　请绕开或调高':
      guide?.unstable?'重心偏离支撑　·　可能倾倒':
      guide?'对准落点　·　滚轮或第二指调高':
      pushLift&&input.gesture==='carry'?'已拿起　·　滚轮或第二指调高':
      collection&&goals.total?'已归位　'+placed+' / '+goals.total:
      collection&&sim.targets.length?(input.pressed?.dragging?'移到警戒线外再松手':'已移开　'+(sim.targets.length-sim.count)+' / '+sim.targets.length):
      input.pressed?.dragging?'松开手指':
      clearance?sim.count?'区内剩余　'+sim.count+' / '+sim.targets.length:'保持在区域外…':
      total&&input.missed?'已消灭　'+eliminated+' / '+total+'　·　错过了，试试轻点':
      total>1&&eliminated===total-1&&sim.items.some(o=>o.alive&&o.wander&&(o.wander.lastSpeed??0)>o.wander.speed)?
        '已消灭　'+eliminated+' / '+total+'　·　最后一个加速了！':
      total?'已消灭　'+eliminated+' / '+total:sim.hold.elapsed?'保持当前状态…':'挑战中'
    if(status.textContent!==hint) status.textContent=hint
    track.style.width=100*progress+'%'
    if(import.meta.env.MODE==='observe'){
      const draw={...drawSample(ui,switches,input.pressed,rendered,sim.tick,input.received),
        eliminated,status:hint,
        particles:document.getElementById('particles')!.childElementCount}
      draws.push(draw)
      if(draws.length>4800) draws.splice(1,600)
    }
  }
  function draw(now:number){
    try{
      if(!clock.paused){
        const before=metrics&&sim.tick
        const finished=clock.advance(now,simulateStep)
        render()
        if(metrics&&ready&&before!==undefined)metrics.frame(now,sim.tick-before)
        if(finished && ready){
          pause.disabled=true
          const summary=win.message??(clearance?'条纹区已清空':'已完成目标')
          message('挑战成功！',rail?summary+'　共 '+sim.moves+' 步':summary,'再玩一次')
          const following=nav.querySelector('a.active')?.nextElementSibling
          const link=following??nav.querySelector('a:not(.active)')
          if((collection||external)&&link instanceof HTMLAnchorElement){
            next.textContent=following?'下一关　→':'回到首关'
            next.hidden=false
            next.onclick=()=>{dialog.close();link.click()}
          }
          if(import.meta.env.MODE==='observe') history.push({...history.at(-1)!,time:performance.now(),pageShown:true})
          return
        }
      }
      if(!ready&&rendered>=3){
        ready=true
        readyAt=performance.now()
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
    metrics?.pause()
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
    // Polling a target must not clone thousands of older snapshots per input.
    // No argument retains the full read-only export. -1 reads the last tick.
    // -2 is the live inspector. Avoid cloning thousands of input and render samples on every poll.
    const subjects=sim.items.map(({s})=>({id:s.id,tags:s.tags??[],prefab:s.prefab}))
    Object.assign(window,{observe:(since=0,afterDraw=0,afterInput=0)=>structuredClone({...ui.observe!(),
      raw:{schemaVersion:1,id:level.id,revision:level.revision,subjects,received:input.received},
      frames:since===-1||since===-2?sim.frames.slice(-1):since>0?sim.frames.filter(f=>f.tick>=since):sim.frames,
      input:since===-2?input.samples.slice(-1):afterInput?input.samples.filter(e=>e.seq>afterInput):input.samples,
      audioEvents:since===-2?[]:audioEvents,
      diagnostics:metrics!.read(sim.hold.detail,sim.frames.at(-1)!.objects,readyAt),
      tick:sim.tick,paused:clock.paused,detail:sim.hold.detail,
      gesture:input.gesture,liftProgress:input.liftProgress,carryHeight:input.carryHeight,
      seed:level.seed,dt,ready,readyAt,pauses:since===-2?[]:pauses,
      draws:since===-2?[]:afterDraw<0?draws.slice(afterDraw):afterDraw?draws.filter(d=>d.seq>afterDraw):draws,
      presentation:{active:clock.presenting,started:history[0]?.time,history:since===-2?[]:history,elapsed:clock.elapsed},rendered})})
  }
  render()
  raf=requestAnimationFrame(draw)
}

async function restart(){
  const startedAt=import.meta.env.MODE==='observe'?performance.now():0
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
  next.hidden=true
  next.onclick=null
  pause.disabled=true
  nav.replaceChildren()
  nav.classList.remove('external')
  document.body.classList.remove('gallery','collection','close-view')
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
    const q=new URLSearchParams(location.search)
    const {id,v,group}=await selectLevel(await resource('/navigation.json',signal),q,initial,external)
    signal.throwIfAborted()
    external=!!group
    const resp=await resource('/levels/'+id+'/'+v+'/level.json',signal)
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
      ? await (await import('./gallery')).gallery(sim,level,canvas,signal,external)
      : view(sim,level,canvas,signal)
    signal.throwIfAborted()
    if(group)$('small').textContent=showGroup(nav,group,id,v,q.has('nav'))
    $('main').hidden=false
    run(level,sim,ui,signal,fail,startedAt)
  }catch(error){fail(error)}
}

dialog.oncancel=e=>e.preventDefault()
$('#reset').onclick=restart
nav.addEventListener('click',event=>{
  const link=event.target instanceof Element?event.target.closest('a'):null
  if(!link||event.button!==0||event.ctrlKey||event.shiftKey||event.altKey||event.metaKey) return
  event.preventDefault()
  if(location.protocol==='file:'){ location.href=link.href;return }
  if(link.href!==location.href) history.pushState(null,'',link.href)
  void restart()
})
window.addEventListener('popstate',restart)
void restart()
