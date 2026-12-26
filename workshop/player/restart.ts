// A browser may omit the compatibility click after a pinch and a viewport
// change. Only take over an unambiguous single-finger tap on this control.
// Native clicks remain the activation path for mouse, keyboard and AT.
export function bindSingleTap(button:HTMLElement & {disabled?:boolean}){
  let tap:{id:number,x:number,y:number,time:number}|undefined
  const cancel=()=>{tap=undefined}
  const inside=(t:Touch)=>{
    const box=button.getBoundingClientRect()
    return t.clientX>=box.left&&t.clientX<box.right&&t.clientY>=box.top&&t.clientY<box.bottom
  }
  function matches(t:Touch|undefined){
    return !!(tap&&t&&t.identifier===tap.id&&inside(t)&&Math.hypot(t.clientX-tap.x,t.clientY-tap.y)<=8)
  }
  // One binding for the page lifetime, independent of game restarts.
  window.addEventListener('touchstart',e=>{
    cancel()
    const t=e.changedTouches[0]
    if(e.touches.length===1&&t&&e.composedPath().includes(button)&&!button.disabled&&inside(t))
      tap={id:t.identifier,x:t.clientX,y:t.clientY,time:e.timeStamp}
  },{capture:true,passive:true})
  button.addEventListener('touchmove',e=>{
    if(e.touches.length!==1||!matches(e.touches[0]))cancel()
  },{passive:true})
  button.addEventListener('touchcancel',cancel)
  window.addEventListener('blur',cancel)
  window.addEventListener('orientationchange',cancel)
  button.addEventListener('touchend',e=>{
    const activate=tap&&e.timeStamp-tap.time<500&&e.touches.length===0&&
      e.changedTouches.length===1&&matches(e.changedTouches[0])
    cancel()
    if(!activate||button.disabled||!e.cancelable||e.defaultPrevented)return
    // Cancel only the compatibility click for the tap handled here.
    e.preventDefault()
    button.click()
  },{passive:false})
}

export function bindRestart(button:HTMLButtonElement,restart:()=>void){
  bindSingleTap(button)
  button.addEventListener('click',restart)
}
