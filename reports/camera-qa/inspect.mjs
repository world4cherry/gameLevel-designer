// The player is called only to obtain measurements. Expected pixel positions,
// dimensions, depth clipping and corrected world rays come from geometry.mjs.
import assert from 'node:assert/strict'
import {add,sub,mul,dot,corners,plan} from './geometry.mjs'
const T=plan.thresholds
const distance=(a,b)=>Math.hypot(...sub(a,b))
const equalWithin=(a,b,t,message)=>assert(Number.isFinite(a)&&Math.abs(a-b)<=t,message+' '+a+' vs '+b)
const relative=(a,b)=>Math.abs(a/b-1)
const side=(p,q,s)=>add(p,mul(q,s))

function probes(spec,frame){
  const {center,right,up,back,eye,R,near,far}=spec
  const box=corners(frame)
  // Floor edge and vertical wall edge. Sample the actual projective line,
  // not an interpolation between the endpoint pixels.
  const edges=[[0,1],[0,2],[0,4]].flatMap(([a,b])=>
    [.25,.5,.75].map(t=>add(mul(box[a],1-t),mul(box[b],t))))
  const depths=box.map(p=>spec.project(p).d)
  const rulers=[Math.min(...depths),Math.max(...depths)].flatMap(d=>{
    const p=side(center,back,R-d)
    return [p,side(p,right,.25),side(p,up,.25)]
  })
  const clip=[-.25,near/2,near*2,far-1,far+1].map(d=>side(eye,back,-d))
  return [center,...box,...edges,...rulers,...clip]
}

export function measure(driver,scale,spec,frame) {
  const c=driver.camera,[w,h]=spec.viewport,[left,top]=spec.offset
  c.updateMatrixWorld(true)
  const matrix=c.projectionMatrix.clone().multiply(c.matrixWorldInverse)
  const inverse=c.matrixWorld.clone().multiply(c.projectionMatrixInverse)
  const points=probes(spec,frame).map(world=>{
    const p=c.position.clone().fromArray(world).project(c)
    return {world,screen:[left+(1+p.x)*w/2,top+(1-p.y)*h/2],z:p.z}
  })
  return {matrix:matrix.toArray(),inverse:inverse.toArray(),eye:c.position.toArray(),
    type:c.isPerspectiveCamera?'perspective':'orthographic',
    scale,near:c.near,far:c.far,pose:driver.orbit?.read()??null,zoom:c.zoom,points}
}

function fromNdc(m,point){
  const v=[...point,1]
  const q=v.map((_,i)=>v.reduce((sum,val,j)=>sum+m[4*j+i]*val,0))
  return q.slice(0,3).map(x=>x/q[3])
}

function checkMatrix(m,spec) {
  assert(m.length===16&&m.every(Number.isFinite),'matrix size')
  const expected=spec.matrix
  for(let i=0;i<16;i++){
    const r=i%4
    const norm=Math.hypot(expected[r],expected[r+4],expected[r+8])
    const tolerance=T.matrixRelative*Math.max(1e-8,norm,Math.abs(expected[i]))
    equalWithin(m[i],expected[i],tolerance,'matrix row '+r)
  }
}

export function review(row,spec,frame,orbit,envelope) {
  const {pose,type,scale,eye,near,far,viewport:[w,h],offset:[left,top]}=spec
  assert.equal(row.type,type,'lens type')
  assert.equal(row.near,near)
  assert.equal(row.far,far)
  assert(distance(row.eye,eye)<=T.eyeM,'camera eye')
  equalWithin(row.zoom,pose.zoom,1e-7,'zoom')
  if(orbit){
    for(const k of ['yaw','pitch','zoom'])equalWithin(row.pose[k],pose[k],T.angleDeg,'pose '+k)
  }else assert.equal(row.pose,null,'fixed camera')
  const ratio=relative(row.scale,scale)
  assert(ratio<=T.scaleRelative,'absolute fit')
  checkMatrix(row.matrix,spec)
  const points=probes(spec,frame)
  assert.equal(row.points.length,points.length)
  assert(row.inverse.length===16&&row.inverse.every(Number.isFinite),'inverse size')
  let screenError=0,worldError=0,skipped=0
  for(const [i,world] of points.entries()) {
    const p=row.points[i],correct=spec.project(world)
    assert(distance(p.world,world)<=T.eyeM,'rigid landmark')
    const delta=distance(p.screen,correct.screen)
    assert(delta<=T.endpointPx,'endpoint pixels')
    screenError=Math.max(screenError,delta)
    const [x,y]=p.screen
    const inside=p.z>=-1&&p.z<=1&&x>=left&&x<left+w&&y>=top&&y<top+h
    const edge=Math.min(Math.abs(x-left),Math.abs(x-left-w),Math.abs(y-top),Math.abs(y-top-h))
    if(edge>1e-6)assert.equal(inside,correct.inside,'clipping')
    if(i>=1&&i<=8&&envelope&&pose.zoom<=1) {
      assert(inside&&Math.abs(x-left-w/2)<=envelope.a+1e-5&&Math.abs(y-top-h/2)<=envelope.b+1e-5,'safe bounds')
    }
    if(!correct.inside)continue
    // Use theoretical screen positions and the separately recorded inverse.
    // A stale projection/inverse pair cannot make this round trip self-validating.
    const uv=[2*(correct.screen[0]-left)/w-1,1-2*(correct.screen[1]-top)/h]
    const start=fromNdc(row.inverse,[...uv,-1]),end=fromNdc(row.inverse,[...uv,1])
    const line=sub(end,start)
    // A grazing horizontal ray uses a screen-parallel plane for the
    // geometric inverse check. Input invalidation has separate tests.
    const grazing=Math.abs(line[1])/Math.hypot(...line)<.05
    const normal=grazing?spec.back:[0,1,0]
    if(grazing)skipped++
    const at=dot(sub(world,start),normal)/dot(line,normal)
    const deltaM=distance(add(start,mul(line,at)),world)
    assert(deltaM<=T.worldM,'inverse ray')
    worldError=Math.max(worldError,deltaM)
  }
  const s=row.points.map(p=>p.screen)
  const square=i=>{
    const width=distance(s[i],s[i+1]),height=distance(s[i],s[i+2])
    assert(relative(width,height)<=T.squareRelative,'square pixels')
    return width
  }
  const ruler=square(18)/square(21)
  const target=type==='perspective'?spec.project(points[21]).d/spec.project(points[18]).d:1
  assert(relative(ruler,target)<=T.ratioRelative,'depth magnification')
  for(const [edge,k] of [2,3,5].entries()){
    const start=s[1],vec=sub(s[k],start)
    const size=Math.hypot(...vec)
    for(const point of s.slice(9+3*edge,12+3*edge)){
      const [x,y]=sub(point,start)
      const gap=size<1e-8?Math.hypot(x,y):Math.abs(x*vec[1]-y*vec[0])/size
      assert(gap<=T.straightPx,'edge straightness')
    }
  }
  return {scaleRelative:ratio,endpointPx:screenError,inverseM:worldError,alternatePlanes:skipped}
}
