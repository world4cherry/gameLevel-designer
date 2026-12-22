import {expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three'
import {simulate,type Level} from '../engine/world'
import {validate} from '../contracts/validate'
import {createCamera} from '../player/camera-projection'
import kitchen from '../../production/levels/L03/6/level.json'

it.each([42,43,44])('keeps the opening bee silhouettes separate for seed %s',async seed=>{
  await R.init()
  validate('Level',kitchen)
  const level=structuredClone(kitchen) as unknown as Level
  const authored=level.seed
  level.seed=seed
  const {camera,fit}=createCamera(level)
  const width=390, height=844
  const pixelsPerMeter=fit(width,height,true)
  camera.updateMatrixWorld()
  const sim=simulate(level)
  try{
    const bees=sim.items.filter(o=>o.s.tags?.includes('fly'))
    expect(bees).toHaveLength(2)
    // Use full bounding spheres so a change to body size also changes the margin.
    const diameter=Math.max(...bees.map(o=>Math.hypot(...o.s.size!)))
    let opening=Infinity,later=Infinity
    for(let tick=0;tick<=900;tick++){
      const [a,b]=bees.map(o=>new Vector3().copy(o.body.translation()).project(camera))
      const gap=Math.hypot((a.x-b.x)*width/2,(a.y-b.y)*height/2)/pixelsPerMeter
      if(tick<=180)opening=Math.min(opening,gap)
      else later=Math.min(later,gap)
      sim.step()
    }
    expect(opening).toBeGreaterThan(diameter)
    // The default run also exercises picking in a later crossing.
    if(seed===authored)expect(later).toBeLessThan(.1)
  }finally{sim.dispose()}
})
