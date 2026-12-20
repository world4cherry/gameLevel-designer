import {expect,it} from 'vitest'
import {checkCapture,checkPress,checkObservation} from '../../tools/trace-audit'
import type {Level} from '../../engine/types'
it('E06 rejects replay stamps without physical observations and truncated images',()=>{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC','base64')
  checkCapture(png)
  expect(()=>checkCapture(png.subarray(0,8))).toThrow()
  expect(()=>checkCapture(png.subarray(0,-1))).toThrow()
  expect(()=>checkObservation({execution:'fixture',dispatch:[]},{} as Level,'touch',4,[],png,true)).toThrow('原始观测')
})
it('E08 checks the first press in event-time CSS coordinates and verifies each actual target',()=>{
  const point={type:'pointerdown',pointerType:'touch',hitId:'cup',visible:true,x:24,y:70,center:[20,70]}
  const press=(patch:object)=>checkPress({dispatch:[{type:'down',target:'cup',step:1}],input:[{...point,...patch}]},
    'touch',4,[{type:'wait'},{type:'click',target:'cup'}])
  press({})
  for(const patch of [{x:20},{y:74},{pointerType:'mouse'},{hitId:'other'},{visible:false},{type:'pointerup'}])
    expect(()=>press(patch)).toThrow('核验失败')
})
