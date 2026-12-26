import {afterEach,expect,it,vi} from 'vitest'
import {bindRestart} from './restart'

afterEach(()=>vi.unstubAllGlobals())
function fixture(){
  const w=new EventTarget()
  vi.stubGlobal('window',w)
  const restart=vi.fn()
  const button=Object.assign(new EventTarget(),{
    disabled:false,getBoundingClientRect:()=>({left:10,right:54,top:20,bottom:64}),
    click(this:EventTarget){this.dispatchEvent(new Event('click'))}
  })
  bindRestart(button as unknown as HTMLButtonElement,restart)
  const point=(x=35,id=1)=>({identifier:id,clientX:x,clientY:35})
  const finger=point()
  function touch(type:string,all=[finger],changed=[finger],time=0,cancelable=true){
    const event=new Event(type,{cancelable})
    Object.defineProperty(event,'timeStamp',{value:time})
    Object.assign(event,{touches:all,changedTouches:changed,composedPath:()=>[button,w]})
    const target=type==='touchstart'?w:button
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  const start=()=>touch('touchstart')
  const end=(p=finger,time=85,cancelable=true)=>touch('touchend',[],[p],time,cancelable)
  return {w,restart,button,point,touch,start,end}
}

it('a short tap handles one activation and consumes only its compatibility click',()=>{
  const {button,restart,start,end}=fixture()
  for(let i=0;i<4;i++){
    expect(start()).toBe(false)
    expect(end()).toBe(true)
    expect(end()).toBe(false)
  }
  expect(restart).toHaveBeenCalledTimes(4)
  button.click()
  expect(restart).toHaveBeenCalledTimes(5)
})
it('cannot synthesize a restart from a drag, cancel, second finger, disabled control or changed orientation',()=>{
  const {w,button,restart,start,end,touch,point}=fixture()
  start();touch('touchmove',[point(53)]);expect(end()).toBe(false)
  start();touch('touchcancel',[]);expect(end()).toBe(false)
  start();touch('touchstart',[point(),point(42,2)]);expect(end()).toBe(false)
  start();w.dispatchEvent(new Event('orientationchange'));expect(end()).toBe(false)
  start();w.dispatchEvent(new Event('blur'));expect(end()).toBe(false)
  start();expect(end(point(66))).toBe(false)
  start();expect(end(point(35,2))).toBe(false)
  start();expect(end(point(),500)).toBe(false)
  start();expect(end(point(),85,false)).toBe(false)
  start();button.disabled=true;expect(end()).toBe(false)
  expect(restart).not.toHaveBeenCalled()
})
