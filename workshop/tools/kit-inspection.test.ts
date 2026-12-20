import R from '@dimforge/rapier3d-compat'
import {Matrix4} from 'three'
import {expect,it} from 'vitest'
import {simulate} from '../engine/world'
import {assistLayout} from './layout-assist'
import {auditInspection} from './kit-inspection'
import {verifyDelivery} from './production'

it('binds the paired inspection to the delivered scene, viewport and actual sample',async()=>{
  await R.init()
  const doc=verifyDelivery('../production/levels/lab/1',{draft:true})
  const {level}=doc,sim=simulate(level)
  try{
    const frames=[sim.snapshot()]
    for(let i=1;i<=200;i++){
      sim.step()
      if(i>=170)frames.push(sim.snapshot())
    }
    const viewport={width:390,height:844}
    const observation={frames,raw:{id:level.id,revision:level.revision},seed:level.seed,tick:200,dt:1/60,
      viewport,visible:{orb:true},projection:{...viewport,left:0,top:0,matrix:new Matrix4().makeScale(.2,.1,.2).toArray()},
      ui:[{label:'暂停',left:250,top:30,width:40,height:40,control:true}]}
    const report=assistLayout(doc,undefined,observation)
    expect(report.stable.status).toBe('observed')
    const sealed=JSON.stringify({observation,report})
    auditInspection(doc,'390x844',JSON.parse(sealed))
    expect(()=>auditInspection(doc,'430x932',JSON.parse(sealed))).toThrow(/E_LAYOUT/)
    for(const change of [
      (v:any)=>v.observation.seed++,(v:any)=>v.observation.raw.revision++,
      (v:any)=>v.observation.frames.splice(1,1),(v:any)=>v.observation.frames[3].tick++,
      (v:any)=>v.observation.ui.pop(),(v:any)=>v.report.stable.status='forged'
    ]){
      const record=JSON.parse(sealed)
      change(record)
      expect(()=>auditInspection(doc,'390x844',record)).toThrow(/E_LAYOUT/)
    }
  }finally{sim.dispose()}
})
