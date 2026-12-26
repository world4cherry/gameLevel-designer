// Only the standalone comparison builder resolves the player's gallery import
// here. Scene construction, controls, clock, win rules and rendering stay in
// the ordinary player. No comparison UI is imported by a production entry.
import {gallery as create} from '../../player/gallery'
import {bindSingleTap} from '../../player/restart'
import type {LensProfile} from '../../player/camera-framing'

const $=<T extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<T>(s)!
const all=(s:string)=>Array.from(document.querySelectorAll<HTMLButtonElement>(s))
const lenses={A:'parallel@1',B:'mild@1',C:'natural@1'} as const satisfies Record<string,LensProfile>
type Code=keyof typeof lenses
const initial=new URLSearchParams(location.search)
const value=initial.get('cam')?.toUpperCase()??''
let code:Code=Object.hasOwn(lenses,value)?value as Code:'C'
const uniform=$<HTMLInputElement>('#uniform')
uniform.checked=initial.get('fit')!=='own'
const pitch=$<HTMLInputElement>('#pitch'),zoom=$<HTMLInputElement>('#zoom')
// The static panel lives for the page lifetime. A pinch may suppress the
// next compatibility click, especially immediately after changing orientation.
for(const button of all('[data-lens],[data-yaw],#closer,#names'))bindSingleTap(button)
bindSingleTap($<HTMLLabelElement>('.equal'))
let alertTimer=0
function notify(message:string){
  const label=$('#notice')
  label.textContent=message
  label.hidden=false
  clearTimeout(alertTimer)
  alertTimer=window.setTimeout(()=>{label.hidden=true},1800)
}

function icon(far:number){
  // Same two cubes and floor. Only the far end changes magnification.
  const box=(x:number,y:number,s:number,tint:string)=>'<g transform="translate('+x+' '+y+') scale('+s+')"><path d="M0 -9 10 -4 0 1 -10 -4Z" fill="'+tint+'"/><path d="M-10 -4 0 1V13L-10 8Z" fill="'+tint+'" filter="brightness(.84)"/><path d="M10 -4 0 1V13L10 8Z" fill="'+tint+'" filter="brightness(.68)"/></g>'
  const dx=22*far
  return '<svg width="70" height="46" viewBox="0 0 70 46" aria-hidden="true"><path d="M5 39 49 39 '+(42+dx)+' 9 '+(42-dx)+' 9Z" fill="#e1ece6" stroke="#aac6bc"/><path d="M12 25 55 25M26 39 42 9" fill="none" stroke="#fff" stroke-width="1.3"/>'+box(45,11,far,'#f8ca72')+box(23,25,1,'#65c2ad')+'</svg>'
}
// No lens information in the initial labels or the diagrams. Revealing them
// changes only the panel. Preserve that choice when following level links.
const names=$<HTMLButtonElement>('#names')
function disclose(visible:boolean){
  document.body.toggleAttribute('data-blind',!visible)
  names.textContent=visible?'隐藏名称':'显示名称'
  for(const [i,button] of all('[data-lens]').entries()){
    button.querySelector('.symbol')!.innerHTML=icon(visible?[1,.78,.54][i]:.78)
    if(visible)button.removeAttribute('aria-label')
    else button.setAttribute('aria-label','镜头 '+button.dataset.lens)
  }
  for(const a of document.querySelectorAll<HTMLAnchorElement>('nav a')){
    const url=new URL(a.href)
    if(visible)url.searchParams.set('names','1')
    else url.searchParams.delete('names')
    a.href=url.href
  }
}
disclose(initial.get('names')==='1')
names.addEventListener('click',()=>disclose(document.body.hasAttribute('data-blind')))

export async function gallery(...args:Parameters<typeof create>){
  const ui=await create(...args)
  const [sim,level,canvas,signal]=args
  const framing=ui.framing
  if(!framing)throw Error('对照场景缺少镜头配置')
  const {orbit}=ui, config=level.scene.orbit
  const closer=$<HTMLButtonElement>('#closer')
  closer.hidden=!orbit
  document.body.dataset.level=level.id
  document.title=level.scene.title+' · 小小物境视角对照'
  $('.orbit').hidden=!orbit
  $('#fixed').hidden=!!orbit
  $('#help').textContent=orbit?'拖动空白处旋转，滚轮或双指缩放。切换镜头保留当前进度。':'点击飞行中的蜜蜂。切换镜头时，蜜蜂会继续飞行。'
  if(config){
    pitch.min=String(config.minPitch??25)
    pitch.max=String(config.maxPitch??85)
    zoom.min=String(Math.round((config.minZoom??.75)*100))
    zoom.max=String(Math.round((config.maxZoom??1.8)*100))
  }
  const pointers=new Set<number>()
  const listen=(target:EventTarget,key:string,fn:(e:any)=>void)=>target.addEventListener(key,fn,{signal})
  listen(canvas,'pointerdown',(e:PointerEvent)=>pointers.add(e.pointerId))
  for(const key of ['pointerup','pointercancel','lostpointercapture'])
    listen(window,key,(e:PointerEvent)=>pointers.delete(e.pointerId))
  listen(window,'blur',()=>pointers.clear())
  function available(){
    if(!canvas.dataset.ready||sim.hold.events||$('dialog').hasAttribute('open'))return false
    if(pointers.size){
      notify('请先松开手指或鼠标，再切换视角')
      return false
    }
    return true
  }
  // The win dialog follows the next link programmatically. Only guard
  // direct navigation gestures while an object or camera is in use.
  $('nav').addEventListener('click',e=>{
    if(e.isTrusted&&!available()){
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  },{signal,capture:true})
  let last=''
  function showPose(){
    if(!orbit)return
    const pose=orbit.read()
    const next=[pose.yaw,pose.pitch,pose.zoom].join('/')
    if(next===last)return
    last=next
    pitch.value=String(pose.pitch)
    zoom.value=String(100*pose.zoom)
    closer.textContent=pose.zoom>1.01?'缩回 100%':'放大到 140%'
    $('#yaw').textContent=String(Math.round(pose.yaw))+'°'
    $('output[for=pitch]').textContent=Math.round(pose.pitch*10)/10+'°'
    $('output[for=zoom]').textContent=Math.round(pose.zoom*100)+'%'
    for(const el of all('[data-yaw]'))
      el.setAttribute('aria-pressed',String(Math.abs(pose.yaw-Number(el.dataset.yaw))<.1))
  }
  function choose(id:Code){
    framing!.select(lenses[id],{uniform:uniform.checked,insets:{top:0,bottom:0,left:0,right:0}})
    code=id
    document.body.dataset.cam=code
    for(const button of all('[data-lens]'))
      button.setAttribute('aria-pressed',String(button.dataset.lens===code))
    for(const a of document.querySelectorAll<HTMLAnchorElement>('nav a')){
      const u=new URL(a.href)
      u.searchParams.set('cam',code)
      u.searchParams.set('fit',uniform.checked?'same':'own')
      a.href=u.href
    }
    // The next player frame paints and publishes this change together.
    // A direct render would bypass its draw counter and input diagnostics.
  }
  function set(param:'pitch'|'yaw'|'zoom',value:number){
    if(!orbit||!available()){last='';showPose();return}
    orbit.pose({...orbit.read(),[param]:value})
  }
  for(const button of all('[data-lens]'))
    listen(button,'click',()=>{if(available())choose(button.dataset.lens as Code)})
  for(const button of all('[data-yaw]'))
    listen(button,'click',()=>set('yaw',Number(button.dataset.yaw)))
  listen(zoom,'input',()=>set('zoom',Number(zoom.value)/100))
  listen(closer,'click',()=>set('zoom',orbit&&orbit.read().zoom>1.01?1:1.4))
  listen(pitch,'input',()=>set('pitch',Number(pitch.value)))
  listen(uniform,'change',()=>{
    if(available())choose(code)
    else uniform.checked=!uniform.checked
  })
  listen(window,'keydown',(e:KeyboardEvent)=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return
    const key=e.key.toUpperCase()
    if(Object.hasOwn(lenses,key)&&available())choose(key as Code)
    if(/^[123]$/.test(key)&&available())document.querySelectorAll<HTMLAnchorElement>('nav a')[Number(key)-1]?.click()
  })
  // Update labels only when the player has painted a new angle.
  const render=ui.render
  ui.render=(...a:Parameters<typeof render>)=>{
    const result=render(...a)
    showPose()
    return result
  }
  choose(code)
  disclose(!document.body.hasAttribute('data-blind'))
  signal.addEventListener('abort',()=>{clearTimeout(alertTimer);$('#notice').hidden=true},{once:true})
  return ui
}
