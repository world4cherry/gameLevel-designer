import {afterEach,expect,it,vi} from 'vitest'
import {sampleTarget} from './replay-browser'

afterEach(()=>vi.unstubAllGlobals())
it('waits out late phase drift for moving offsets while retaining the latest visible point',async()=>{
  // A turn at tick 13 makes the straight run eligible from tick 16.
  // The next draw skips tick 17. Its measured velocity is unchanged.
  // After single steps 19 and 20, project to tick 22. Never aim at
  // tick 16 using the aged interval, or use tick 18 itself to dispatch.
  const steps=[0,1,2,4,5,6,7,8,9,10,11,12,13,14,15,16,18,19,20,21,22]
  let index=10
  function read(){
    const draws=steps.slice(0,index+1).map(tick=>({
      tick,time:performance.now(),visible:{obj:true},screen:{obj:[tick<=12?tick+100:124-tick,100]}
    }))
    return {...draws.at(-1),draws,input:[]}
  }
  vi.stubGlobal('window',{observe:read})
  vi.stubGlobal('requestAnimationFrame',(cb:()=>void)=>{
    if(++index>=steps.length)throw Error('missed the first safe sample')
    cb()
  })
  const r=await sampleTarget({id:'obj',shift:4,touch:true,tap:true,budget:2000})
  expect(steps[index]).toBe(20)
  expect(r).toMatchObject({visible:true,moving:true,xy:[102,100]})
})
