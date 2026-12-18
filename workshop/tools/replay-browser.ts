import type {Page} from 'playwright'
import {setTimeout as delay} from 'node:timers/promises'
import type {Trial} from './replay-core'

type Dispatch={step:number,type:string,x:number,y:number,ms:number,target?:string,visible?:boolean}

/** Only the public read-only snapshot crosses from the game into the driver. */
export function recorder(page:Page){
  const frames:any[]=[],input:Dispatch[]=[]
  let state:any=null,startedAt:number|undefined
  async function capture(){
    const next=await page.evaluate(from=>{
      const data=(window as any).observe()
      return {...data,frames:data.frames.filter((f:any)=>f.tick>=from)}
    },frames.length)
    for(const frame of next.frames) frames.push(frame)
    state={...next,frames}
    return state
  }
  return {capture,input,get state(){return state},start(){
    startedAt=performance.now()
    return startedAt
  },get actionMs(){return startedAt===undefined?undefined:performance.now()-startedAt}}
}

export async function drive(page:Page,touch:boolean,test:Trial,offset:number,log:ReturnType<typeof recorder>){
  const cdp=touch?await page.context().newCDPSession(page):null
  const start=log.start(),deadline=start+test.timeoutMs
  let end=deadline,path='',lastCapture=start,x=0,y=0
  function check(){
    if(performance.now()>=end) throw Error('E_TIMEOUT '+path)
  }
  async function wait(ms:number){
    const until=Math.min(end,performance.now()+ms)
    while(performance.now()<until){
      await delay(Math.min(15000,Math.ceil(until-performance.now())))
      check()
      if(performance.now()-lastCapture>=15000){
        await log.capture()
        lastCapture=performance.now()
      }
    }
    check()
  }
  let step=0
  for(const s of test.steps){
    path='/steps/'+step
    end=Math.min(deadline,performance.now()+s.timeoutMs)
    check()
    if(s.type==='wait'){await wait(s.durationMs);step++;continue}
    const target=s.target
    const point=target===undefined ? {xy:[s.x!,s.y!],visible:undefined,lastDown:undefined} :
      await page.evaluate(id=>{
        const data=(window as any).observe()
        const lastDown=data.input.filter((e:any)=>e.type==='pointerdown').at(-1)?.time
        return {xy:data.screen[id],visible:data.visible[id],lastDown}
      },target)
    if(!point.xy?.every(Number.isFinite)||point.xy.length!==2) throw Error('E_INPUT '+path+'/target '+target)
    let [a,b]=point.xy as [number,number]
    if(offset&&(s.type==='down'||s.type==='click')){
      if(!target||!point.visible) throw Error('E_OFFSET '+path+'/target requires a visible center')
      a+=offset
      offset=0
    }
    async function send(type:'down'|'move'|'up',u:number,v:number){
      check()
      if(cdp){
        await cdp.send('Input.dispatchTouchEvent',{
          type:({down:'touchStart',move:'touchMove',up:'touchEnd'} as const)[type],
          touchPoints:type==='up'?[]:[{x:u,y:v,id:1}]
        })
      }else if(type==='move') await page.mouse.move(u,v)
      else await page.mouse[type]()
      x=u;y=v
      log.input.push({step,type,x,y,ms:performance.now()-start,target,visible:point.visible})
      check()
    }
    if(s.type==='move'){
      const u=x,v=y
      for(let i=1;i<=10;i++){
        await wait(s.durationMs/10)
        await send('move',u+(a-u)*i/10,v+(b-v)*i/10)
      }
    }else{
      if(s.type!=='up'){
        if(!cdp) await page.mouse.move(a,b)
        await send('down',a,b)
      }else if(x!==a||y!==b){
        // CDP ends at the last touch point. Move explicitly for an up at a new point.
        await send('move',a,b)
      }
      if(s.durationMs) await wait(s.durationMs)
      if(s.type!=='down') await send('up',a,b)
      if(target&&(s.type==='down'||s.type==='click')){
        const hit=await page.evaluate(()=>(window as any).observe().input
          .filter((e:any)=>e.type==='pointerdown').at(-1))
        if(!point.visible||!hit||hit.time===point.lastDown||hit.hitId!==target)
          throw Error('E_HIT '+path+'/target expected '+target+', visible '+point.visible+', hit '+(hit?.hitId??null))
        check()
      }
    }
    step++
    if(performance.now()-lastCapture>=15000){
      await log.capture()
      lastCapture=performance.now()
    }
  }
  end=deadline
  path='/observeMs'
  const afterDispatch=test.kind==='author'&&log.input.length?
    await page.evaluate(()=>(window as any).observe().tick):undefined
  if(test.observeMs) await wait(test.observeMs)
  if(afterDispatch!==undefined){
    // Pointer samples carry the last completed tick. The transition caused by
    // that input first appears in the next frame, even for a 1 ms observation.
    while(!await page.evaluate(tick=>{
      const state=(window as any).observe()
      const last=state.input.at(-1),frame=state.frames.at(-1)
      return frame.events>0||frame.tick>Math.max(tick,last?.tick??0)
    },afterDispatch)) await wait(4)
    check()
  }
  if(test.kind!=='author'){
    if(offset) throw Error('E_OFFSET /steps no target')
    path='/timeoutMs'
    // A final click may arrive between two physics ticks.
    while(!await page.evaluate(()=>{
      const state=(window as any).observe()
      // Keep the entire presentation when the observer exports a history.
      // Older lab builds only have the physical settlement event.
      const history=state.presentation?.history
      return state.frames.at(-1)?.events&&(!history||history.at(-1)?.pageShown)
    })){
      await wait(50)
    }
    check()
  }
}
