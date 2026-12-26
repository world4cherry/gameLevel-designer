// Independent host-side checks. No Three, Rapier, player or overlay import.
import assert from 'node:assert/strict'
import {add,mul,sub,initial,cameraSpec,lens} from './geometry.mjs'
import {colors,limits,viewport} from './fixture-plan.mjs'

const length=(a,b)=>Math.hypot(...sub(a,b))
const close=(actual,target,tolerance,what)=>assert(Number.isFinite(actual)&&Math.abs(actual-target)<=tolerance,
  what+' '+actual+' vs '+target+' (tolerance '+tolerance+')')
const pixel=(a,b,what)=>close(length(a,b),0,limits.endpointPx,what)
const finite=v=>Array.isArray(v)&&v.length&&v.every(Number.isFinite)

function line(row,spec){
  const {points,id}=row
  assert.equal(points.length,17,id)
  const a=points[0].screen,b=points.at(-1).screen
  const [dx,dy]=sub(b,a)
  const span=length(a,b)
  assert(span>1,id+' degenerate line')
  let deviation=0,pixelError=0
  for(const {world,screen} of points){
    const [x,y]=sub(screen,a)
    deviation=Math.max(deviation,Math.abs(x*dy-y*dx)/span)
    pixelError=Math.max(pixelError,length(screen,spec.project(world).screen))
  }
  close(deviation,0,limits.linePx,id+' straightness')
  close(pixelError,0,limits.endpointPx,id+' projected points')
  return {id,span,deviation,pixelError,depth:spec.project(points[8].world).d}
}

function ink(row,spec){
  const {id,interior,patch}=row
  const expected=spec.project(interior.world)
  assert(expected.inside)
  pixel([patch.x,patch.y],expected.screen,id+' ruler patch')
  const color=colors[id]
  const rgb=[color>>16,(color>>8)&255,color&255]
  assert.equal(patch.rgba.length,100)
  let error=Infinity
  for(let i=0;i<100;i+=4)
    if(patch.rgba[i+3]>245)error=Math.min(error,length(patch.rgba.slice(i,i+3),rgb))
  // This is a visibility check, not the metric for endpoints or straightness.
  assert(error<48,id+' no matching ruler ink near calibrated point '+error)
  return {rgb,error}
}

function box(row,level){
  const bodies=row.snapshot.objects
  assert.equal(bodies.length,level.objects.length)
  for(const [i,o] of bodies.entries()){
    const source=level.objects[i]
    assert.equal(o.id,source.id)
    assert(o.present&&o.alive&&o.enabled)
    close(length(o.position,source.position),0,limits.transformM,o.id+' physical pose')
    close(length(o.collider.size,source.size),0,limits.transformM,o.id+' physical scale')
    const model=row.geometry.find(mesh=>mesh.name===o.id)
    assert(model?.visible&&finite(model.positions)&&finite(model.world)&&finite(model.matrix),o.id+' model')
    close(length(model.world.slice(12,15),o.position),0,limits.transformM,o.id+' world')
    close(length(model.scale,[1,1,1]),0,limits.transformM,o.id+' scale')
    for(let j=0;j<3;j++){
      const values=model.positions.filter((_,i)=>i%3===j)
      close(Math.max(...values)-Math.min(...values),source.size[j],limits.transformM,o.id+' vertex span')
    }
  }
}

export function invariant(row){
  const {time,...physics}=row.snapshot
  return {physics,geometry:row.geometry}
}

export function reviewPose(row,level,angle,baseline){
  const pose={...initial(level.scene),yaw:angle.yaw}
  const spec=cameraSpec(lens(level,viewport,true),pose,viewport)
  assert(row.ready)
  assert.equal(row.type,spec.type==='perspective'?'PerspectiveCamera':'OrthographicCamera')
  assert.equal(row.snapshot.tick,0)
  assert.equal(row.near,spec.near)
  assert.equal(row.far,spec.far)
  assert.equal(row.projection.left,0)
  assert.equal(row.projection.top,0)
  assert.equal(row.projection.width,viewport[0])
  assert.equal(row.projection.height,viewport[1])
  close(length(row.eye,spec.eye),0,limits.transformM,'eye')
  close(row.scale/spec.scale,1,1e-6,'scale')
  for(const k of ['yaw','pitch','zoom'])close(row.orbit[k],pose[k],1e-6,k)
  assert(finite(row.projection.matrix)&&finite(row.inverse))
  close(length(row.projection.matrix,spec.matrix),0,1e-6,'projection')
  box(row,level)
  if(baseline)assert.deepEqual(invariant(row),baseline,'camera movement changed physical or mesh data')
  const gauges=row.gauges.map(g=>({...line(g,spec),ink:ink(g,spec)}))
  const [near,far]=gauges
  assert.equal(near.id,angle.near)
  assert.equal(far.id,angle.far)
  assert(near.depth<far.depth)
  for(const g of row.gauges)
    close(length(g.points[0].world,g.points.at(-1).world),1.1,limits.transformM,'ruler physical length')
  const ratio=near.span/far.span
  const expected=spec.type==='perspective'?far.depth/near.depth:1
  close(ratio/expected,1,limits.ratio,'near/far ruler ratio')
  return {gauges,ratio,expected,edges:row.edges.map(e=>line(e,spec))}
}

export function reviewEvents(record,probe){
  const {events,point}=record
  assert.deepEqual(events.map(e=>e.pointerType),['mouse','touch'])
  for(const e of events){
    assert.equal(e.hitId,probe.first,probe.key+' '+e.pointerType+' first item')
    assert.equal(e.ray.hits[0]?.id,probe.first,probe.key+' first ray surface')
    assert(length([e.x,e.y],point)<1.5)
    const ids=e.ray.hits.map(hit=>hit.id)
    assert(ids.includes('target'))
    assert.equal(ids.includes('glass'),probe.first==='glass')
    e.ray.hits.forEach(({distance},i)=>{
      assert(Number.isFinite(distance)&&distance>0)
      if(i)assert(distance>=e.ray.hits[i-1].distance)
    })
  }
}

export function reviewCut(row,level,angle){
  const pose={...initial(level.scene),yaw:angle.yaw}
  const spec=cameraSpec(lens(level,viewport,true),pose,viewport)
  const depth=p=>spec.project(p).d
  const crossing=(a,b)=>add(a,mul(sub(b,a),(spec.near-depth(a))/(depth(b)-depth(a))))
  const endpoint=(a,b)=>spec.project(depth(a)<spec.near?crossing(a,b):a).screen
  assert.equal(row.lines.length,12)
  let count=0
  for(const {a,b,edge} of row.lines){
    if(depth(a)<spec.near&&depth(b)<spec.near){
      assert.equal(edge,null)
    }else{
      count++
      assert(edge)
      pixel(edge[0],endpoint(a,b),'near line A')
      pixel(edge[1],endpoint(b,a),'near line B')
    }
  }
  assert.equal(count,8)
  const [a,b,c,d]=row.poly
  const expected=[endpoint(a,d),endpoint(b,c),endpoint(c,b),endpoint(d,a)]
  assert.equal(row.clipped.length,4)
  for(const p of expected)assert(row.clipped.some(q=>length(p,q)<=limits.endpointPx),'clipped polygon endpoint')
  for(const {d,pixel:point} of row.probes){
    if(d<spec.near||d>spec.far)assert.equal(point,null,'clipped depth '+d)
    else pixel(point,viewport.map(x=>x/2),'visible depth '+d)
  }
  return {wireSegments:count,clippedPolygon:row.clipped,depths:row.probes}
}
