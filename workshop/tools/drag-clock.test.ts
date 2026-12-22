import {expect,it,vi,afterEach} from 'vitest'
import {drive,recorder} from './replay-browser'
import type {Page} from 'playwright'
import type {Trial} from './replay-core'
afterEach(()=>vi.unstubAllGlobals())
async function run(stall=0,limit=30000){
  const t=Date.now()
  let ms=0,pressed=false
  const markers:string[]=[]
  vi.stubGlobal('performance',{now:()=>Date.now()-t+ms})
  const mouse={
    async move(){
      if(!pressed){ms=14650;return}
      ms+=92+stall
      markers.push('move')
    },
    async down(){pressed=true;markers.push('down')},
    async up(){pressed=false;markers.push('up')}
  }
  const page={mouse,evaluate:async()=>true} as unknown as Page
  const log=recorder(page)
  log.capture=async()=>{markers.push('capture');ms+=3100}
  const test:Trial={kind:'solution',id:'synthetic',timeoutMs:limit,observeMs:0,
    expected:{raw:{},tolerance:0,settlements:1},
    steps:[{type:'down',x:100,y:100,durationMs:0,timeoutMs:16000},
    {type:'move',x:200,y:100,durationMs:800,timeoutMs:4300},
    {type:'up',x:200,y:100,durationMs:0,timeoutMs:1000}]}
  await drive(page,false,test,0,log)
  return markers
}
it('keeps ten move samples and takes the slow checkpoint after pointerup',async()=>{
  expect(await run()).toEqual(['down',...Array(10).fill('move'),'up','capture'])
})
it('retains the original per-step deadline when input itself is slow',async()=>{
  await expect(run(310)).rejects.toThrow('E_TIMEOUT /steps/1')
})
it('still charges the checkpoint to the overall deadline',async()=>{
  await expect(run(0,18000)).rejects.toThrow('E_TIMEOUT')
})
