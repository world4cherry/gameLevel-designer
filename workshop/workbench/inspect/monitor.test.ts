import { describe,it,expect } from 'vitest'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { matches, freshness, command, type Snapshot } from './monitor'
import { projector, wire } from './overlay'

describe('R09.3 same-session diagnostics',()=>{
  const sample={
    ready:true, tick:33, frames:[{tick:33}], diagnostics:{id:'fixture',revision:3},
    paused:false, presentation:{active:false}, rendered:13
  } as Snapshot

  it('discards the prior revision and rejects stale physical frames',()=>{
    expect(matches(sample,'fixture@3')).toBe(true)
    expect(matches(sample,'fixture@2')).toBe(false)
    expect(matches({...sample,tick:34},'fixture@3')).toBe(false)
    expect(matches({...sample,ready:false},'fixture@3')).toBe(false)
    expect(matches({...sample,frames:[]},'fixture@3')).toBe(false)
  })

  it('stops labeling a stalled stream live, excludes paused and presentation clocks',()=>{
    const fresh=freshness()
    expect(fresh(sample,0)).toBe(true)
    expect(fresh(sample,500)).toBe(true)
    expect(fresh(sample,501)).toBe(false)
    expect(fresh({...sample,rendered:14},700)).toBe(true)
    expect(fresh({...sample,paused:true},3200)).toBe(true)
    expect(fresh({...sample,presentation:{active:true,elapsed:.5}},6000)).toBe(true)
  })

  it('does not redirect a resume to a success or failure dialog',()=>{
    let clicks=0
    const action={textContent:'再玩一次',click:()=>clicks++}
    const doc={querySelector:()=>({querySelector:()=>action})} as unknown as Document
    command(doc,'resume')
    expect(clicks).toBe(0)
    action.textContent='继续'
    command(doc,'resume')
    expect(clicks).toBe(1)
  })
})

describe('R09.3 projected overlays',()=>{
  it('uses the offset and CSS dimensions of the current viewport after rotation',()=>{
    const viewport={left:36,top:31,width:800,height:400,matrix:new Matrix4().makeRotationZ(Math.PI/2).toArray()}
    const pixel=projector(viewport)(new Vector3(.5,.25,0))
    expect(pixel[0]).toBeCloseTo(336)
    expect(pixel[1]).toBeCloseTo(131)
  })
  it('projects all edges after rotation about a collider’s own center',()=>{
    const q=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI/2)
    const points:Vector3[]=[]
    wire('box',[2,1,-1],[2,4,6],q.toArray(),(a,b)=>points.push(a,b))
    expect(points.length).toBe(24)
    for(const p of points){
      expect(Math.abs(p.x-2)).toBeCloseTo(3)
      expect(Math.abs(p.y-1)).toBeCloseTo(2)
      expect(Math.abs(p.z+1)).toBeCloseTo(1)
    }
  })
  it.each([['ball',96],['cylinder',72]] as const)('draws %s at full outer radius', (shape,n)=>{
    let count=0
    wire(shape,[0,0,0],[2,2,2],null,(p)=>{
      count++
      expect(shape==='ball'?p.length():Math.hypot(p.x,p.z)).toBeCloseTo(1)
    })
    expect(count).toBe(n)
  })
})
