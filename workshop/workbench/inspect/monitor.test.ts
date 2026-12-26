import { describe,it,expect,vi } from 'vitest'
import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { matches, freshness, command, type Snapshot } from './monitor'
import { watchFrame } from './Inspector'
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

  const viewport={left:10,top:22,width:390,height:844}
  const matrix=new Matrix4().toArray()
  const framing={tick:33,draw:13,matrix,viewport} as NonNullable<Snapshot['framing']>
  const paused={...sample,paused:true,projection:{...viewport,matrix},viewReady:true,framing}

  it('CA14 rejects unpainted views even with the same paused tick, then accepts the replacement draw',()=>{
    expect(matches(paused,'fixture@3')).toBe(true)
    const resized={...paused,viewReady:false,projection:{...paused.projection,width:430}}
    expect(matches(resized,'fixture@3')).toBe(false)
    expect(matches({...resized,framing:null},'fixture@3')).toBe(false)
    expect(matches({...paused,viewReady:false},'fixture@3')).toBe(false)
    const repainted={...resized,rendered:14,viewReady:true,framing:{...framing,draw:14,viewport:{...viewport,width:430}}}
    expect(matches(repainted,'fixture@3')).toBe(true)
    expect(matches({...sample,paused:true},'fixture@3')).toBe(true)
  })

  it('CA14 rejects inconsistent camera records even when marked ready',()=>{
    for(const record of [null,{...framing,tick:32},{...framing,draw:12},
      {...framing,viewport:{...viewport,left:11}},{...framing,matrix:new Matrix4().makeScale(2,2,1).toArray()}]){
      expect(matches({...paused,framing:record},'fixture@3')).toBe(false)
    }
  })

  it('does not extend a stalled render clock while waiting for a fresh paused or final draw',()=>{
    const fresh=freshness()
    expect(fresh(sample,0)).toBe(true)
    expect(fresh({...paused,viewReady:false},490)).toBe(false)
    expect(fresh({...paused,viewReady:false,presentation:{active:true,elapsed:1}},500)).toBe(false)
    expect(fresh(sample,501)).toBe(false)
    expect(fresh({...paused,rendered:14},1000)).toBe(true)
  })

  it.each(['step','resume'] as const)('CA14 clears stale zones on resize and restores them after %s',action=>{
    let value:Snapshot={...paused,frames:[{...sample.frames[0],sensors:[]}]}
    const win=Object.assign(new EventTarget(),{innerWidth:390,innerHeight:844,observe:()=>value})
    const repaint=()=>{
      const tick=34,draw=14
      value={...value,tick,frames:[{...value.frames[0],tick}],viewReady:true,rendered:draw,
        framing:{...framing,tick,draw,viewport:{...viewport,width:430}}}
    }
    const resume={textContent:'继续',click:vi.fn(()=>{value={...value,paused:false}})}
    const step={hidden:false,click:vi.fn(repaint)}
    const dialog={querySelector:(s:string)=>s==='#step'?step:resume}
    const remove=vi.fn(),append=vi.fn(),stroke=vi.fn()
    const doc={
      defaultView:win,location:new URL('https://example.test/diagnose/?id=fixture&v=3'),
      body:{append},getElementById:()=>null,querySelector:(s:string)=>s==='dialog[open]'?dialog:{},
      createElement:()=>({ownerDocument:{defaultView:win},style:{},remove,setAttribute:vi.fn(),
        getContext:()=>({clearRect:vi.fn(),beginPath:vi.fn(),setLineDash:vi.fn(),stroke})})
    }
    const frame={current:{contentDocument:doc,contentWindow:win} as unknown as HTMLIFrameElement}
    const update=vi.fn()
    vi.stubGlobal('document',{hidden:false})
    const stream=watchFrame({frame,levelKey:'fixture@3'},update)
    try{
      stream.sample()
      stream.sample('zones')
      expect(stroke).toHaveBeenCalledTimes(1)
      win.innerWidth=430
      value={...value,viewReady:false,projection:{...value.projection,width:430}}
      win.dispatchEvent(new Event('resize'))
      expect(remove).toHaveBeenCalledTimes(1)
      stream.sample()
      expect(update).toHaveBeenLastCalledWith({waiting:true,paused:true,showing:false})
      expect(stroke).toHaveBeenCalledTimes(1)
      // A round-trip resize can restore all old dimensions before any paint.
      const resized=value
      win.innerWidth=390
      value={...value,viewReady:true,projection:paused.projection}
      win.dispatchEvent(new Event('resize'))
      expect(update).toHaveBeenLastCalledWith({waiting:true,paused:true,showing:false})
      expect(stroke).toHaveBeenCalledTimes(1)
      win.innerWidth=430
      value=resized
      stream.sample(action)
      expect((action==='step'?step:resume).click).toHaveBeenCalledTimes(1)
      if(action==='resume'){
        expect(stroke).toHaveBeenCalledTimes(1)
        repaint()
        stream.sample()
      }
      expect(append).toHaveBeenCalledTimes(2)
      expect(stroke).toHaveBeenCalledTimes(2)
      expect(update).toHaveBeenLastCalledWith({value,bodies:false,zones:true})
      // A restart at the same URL replaces the observer and its overlay choices.
      win.observe=()=>value
      stream.sample('resume')
      expect(resume.click).toHaveBeenCalledTimes(action==='resume'?1:0)
      expect(update).toHaveBeenLastCalledWith({value,bodies:false,zones:false})
      expect(remove).toHaveBeenCalledTimes(2)
      update.mockClear()
      win.dispatchEvent(new Event('resize'))
      expect(update).toHaveBeenCalledTimes(1)
    }finally{
      stream.dispose()
      vi.unstubAllGlobals()
    }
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
    const project=projector(viewport)
    const pixel=project.point(new Vector3(.5,.25,0))
    expect(pixel?.[0]).toBeCloseTo(336)
    expect(pixel?.[1]).toBeCloseTo(131)
    expect(project.point(new Vector3(0,0,-1.1))).toBeNull()
    expect(project.line(new Vector3(0,0,-2),new Vector3(0,1,0))).toEqual([
      [expect.closeTo(236,9),expect.closeTo(231,9)],
      [expect.closeTo(36,9),expect.closeTo(231,9)]
    ])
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
  it('CA07 clips a wire box across the near plane and discards a box behind the camera',()=>{
    const camera=new PerspectiveCamera(90,1,1,20)
    const viewport={left:36,top:31,width:400,height:400,matrix:camera.projectionMatrix.toArray()}
    const project=projector(viewport)
    const segments:number[][]=[]
    const draw=(a:Vector3,b:Vector3)=>{
      const edge=project.line(a,b)
      if(edge)segments.push(edge.flat())
    }
    wire('box',[0,0,2],[1,1,1],null,draw)
    expect(segments).toHaveLength(0)
    wire('box',[0,0,-.5],[1,1,3],null,draw)
    expect(segments).toHaveLength(8)
    // The four receding edges end on z=-1. They never flip to the
    // opposite half of the canvas as a projection behind the eye would.
    for(const [x,y,u,v] of segments){
      for(const p of [x,u])expect(Math.abs(p-236)).toBeLessThanOrEqual(100.00001)
      for(const p of [y,v])expect(Math.abs(p-231)).toBeLessThanOrEqual(100.00001)
      expect((x-236)*(u-236)>0||(y-231)*(v-231)>0).toBe(true)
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
