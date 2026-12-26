import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,realpathSync} from 'node:fs'
import {resolve} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {crc32,inflateSync} from 'node:zlib'
import type {Level,XYZ} from '../engine/types'
import {matchesLens,referenceLens,samePose as close} from './framing-audit'

export type Angle={yaw:number,pitch:number,zoom:number}
type Size={width:number,height:number}
type Basis={id:string,basisRotation:XYZ,bodyRotation:XYZ}

// G01 determines the natural axes (instance override, otherwise GLB yaw
// or identity). Keep them distinct from the physics pose in the level.
export function visualBases(objects:Pick<Basis,'id'|'basisRotation'>[],level:Level):Basis[]{
  const rotation=new Map(level.objects.map(o=>[o.id,o.rotation]))
  return objects.map(({id,basisRotation})=>({id,basisRotation,bodyRotation:rotation.get(id)??[0,0,0]}))
}

export type VisualExpected={
  key:string,hash:string,seed:number,kitHash:string,players:Record<string,string>,
  objectIds:string[],scene:Level['scene'],angles?:Angle[],bases:Basis[],collection?:boolean
}
type FileRecord={file:string,bytes:number,sha256:string}
type Shot={objectId:string|null,view:string,viewport:Size}
export type VisualView=Shot & {
  tick:number,colliderCount:number,image:FileRecord,overlay:FileRecord,
  camera:{type:string,position:number[],quaternion:number[],matrix:number[],
    zoom:number,near:number,far:number,orbit:Angle|null}
}
export type VisualManifest=Omit<VisualExpected,'scene'|'angles'> & {
  schemaVersion:1,browser:string,status:'已采集',angles:Angle[],views:VisualView[],
  states:{viewport:Size,before:string,after:string}[]
}
function invalid(at:string):never{
  throw Error('E_VIEWS 未验 '+at)
}

export function visualPlanForViews({objectIds,scene,angles,bases}:VisualExpected){
  if(!Array.isArray(objectIds)||objectIds.some(id=>typeof id!=='string'||!id)||new Set(objectIds).size!==objectIds.length)
    invalid('/objectIds')
  const {minPitch=25,maxPitch=85,minZoom=.75,maxZoom=1.8,yawLimit=180}=scene.orbit??{}
  const initial={yaw:0,pitch:Math.max(minPitch,Math.min(maxPitch,Math.atan2(scene.art?12:13,10)*180/Math.PI)),
    zoom:Math.max(minZoom,Math.min(maxZoom,1))}
  const sample={yaw:Math.min(yawLimit,35),pitch:minPitch===initial.pitch?maxPitch:minPitch,
    zoom:maxZoom===initial.zoom?minZoom:Math.min(maxZoom,initial.zoom*1.15)}
  const canMove=!!scene.orbit&&!close(sample,initial)
  const targets=angles??(canMove?[sample]:[])
  if(!Array.isArray(targets)||!!targets.length!==canMove)invalid('/angles')
  targets.forEach((a,i)=>{
    if(!a||![a.yaw,a.pitch,a.zoom].every(Number.isFinite)||Math.abs(a.yaw)>yawLimit||a.yaw===180||
       a.pitch<minPitch||a.pitch>maxPitch||a.zoom<minZoom||a.zoom>maxZoom||
       close(a,initial)||targets.slice(0,i).some(b=>close(a,b)))invalid('/angles/'+i)
  })
  const basis=new Map(bases.map(b=>[b.id,b]))
  if(basis.size!==bases.length)invalid('/bases')
  const groups=[{width:390,height:844},{width:1280,height:720},{width:360,height:800},{width:430,height:932}]
    .map(viewport=>({viewport,shots:[{objectId:null,view:'default',viewport},
      ...targets.map((angle,i)=>({objectId:null,view:'interaction-'+(i+1),viewport,angle}))] as (Shot & {angle?:Angle,basisRotation?:XYZ})[]}))
  if(objectIds.length){
    const viewport={width:768,height:768}
    const views=['default','front','side','top','oblique','low']
    groups.push({viewport,shots:objectIds.flatMap(objectId=>{
      const b=basis.get(objectId)
      if(!b||!finite(b.basisRotation,3)||!finite(b.bodyRotation,3))invalid('/bases/'+objectId)
      return views.map(view=>({objectId,view,viewport,basisRotation:b.basisRotation}))
    })})
  }
  return {groups,angles:targets,initial:scene.orbit?initial:null,basis}
}

const sha=(value:string)=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const finite=(v:number[],length:number)=>Array.isArray(v)&&v.length===length&&v.every(Number.isFinite)

// Reconstruct rotations independently from the level and G01 axes. No
// renderer imports and no assumptions about pixel uniqueness on symmetric art.
type Q=[number,number,number,number]
function mul([x,y,z,w]:Q,[a,b,c,d]:Q):Q{
  return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c]
}
function xyz([x,y,z]:XYZ){
  const [a,b,c]=[x,y,z].map(r=>r*Math.PI/360)
  return mul(mul([Math.sin(a),0,0,Math.cos(a)],[0,Math.sin(b),0,Math.cos(b)]),[0,0,Math.sin(c),Math.cos(c)])
}
function nominal(yaw:number,pitch:number){
  return mul(xyz([0,yaw,0]),xyz([-pitch,0,0]))
}
function cameraRotation(view:string,orbit:Angle|null,scene:Level['scene'],basis?:Basis){
  if(!basis||view==='default'){
    const pitch=Math.atan2(scene.art?12:13,10)*180/Math.PI
    return nominal(orbit?.yaw??0,orbit?.pitch??pitch)
  }
  const offsets:Record<string,Q>={front:nominal(0,0),side:nominal(90,0),top:nominal(0,90),
    oblique:nominal(45,45),low:nominal(25,5)}
  return mul(mul(xyz(basis.bodyRotation),xyz(basis.basisRotation)),offsets[view])
}

function checkCamera(at:string,c:VisualView['camera'],viewport:Size,q:Q,scene?:Level['scene']){
  const {position,quaternion,matrix,near,far}=c
  const sign=quaternion.reduce((sum,x,i)=>sum+x*q[i],0)<0?-1:1
  // Physics poses are float32. Both quaternion signs encode the same pose.
  if(q.some((v,i)=>Math.abs(v-sign*quaternion[i])>2e-6))invalid(at+'/quaternion')
  const [x,y,z,w]=quaternion
  const right=[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)]
  const up=[2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)]
  const back=[2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)]
  if(scene&&!scene.framing){
    const center=scene.orbit?.center??[0,scene.art ? .4 : .6,0]
    const radius=Math.hypot(scene.art?12:13,10)
    if(position.some((v,i)=>Math.abs(v-center[i]-radius*back[i])>1e-5))invalid(at+'/position')
  }

  // The stored column-major world-to-clip matrix must encode the recorded
  // pose. Both supported cameras use centered frusta and square pixels.
  const perspective=c.type==='perspective'
  const scale=Math.hypot(matrix[0],matrix[4],matrix[8])
  if(!(scale>0&&Number.isFinite(scale)))invalid(at+'/matrix')
  function row(index:number,axis:number[],factor:number,offset=0){
    const values=axis.map(v=>v*factor)
    values.push(offset-values.reduce((s,v,j)=>s+v*position[j],0))
    for(const [j,value] of values.entries()){
      if(!Number.isFinite(value)||Math.abs(matrix[index+j*4]-value)>1e-6*Math.max(Math.abs(value),Math.abs(factor),1e-8))
        invalid(at+'/matrix')
    }
  }
  row(0,right,scale)
  row(1,up,scale*viewport.width/viewport.height)
  row(2,back,-(perspective?far+near:2)/(far-near),-(perspective?2*far*near:far+near)/(far-near))
  row(3,back,perspective?-1:0,perspective?0:1)
  return scale/c.zoom
}

// The capture paths are reconstructed from the expected plan, never from
// untrusted manifest values. Check lossless RGB/RGBA data, not just suffixes.
function checkPng(dir:string,record:FileRecord,name:string,{width,height}:Size){
  const path=resolve(dir,name)
  let b:Buffer
  try{
    const st=lstatSync(path)
    if(!st.isFile()||st.nlink!==1||realpathSync(path)!==path||st.size>width*height*5+65536)
      invalid(name)
    b=readFileSync(path)
  }catch{invalid(name)}
  if(record?.file!==name||record.bytes!==b.length||record.sha256!==createHash('sha256').update(b).digest('hex')||
    b.length<57||b.toString('hex',0,8)!=='89504e470d0a1a0a'||b.toString('ascii',12,16)!=='IHDR'||
    b.readUInt32BE(8)!==13||b.readUInt32BE(16)!==width||b.readUInt32BE(20)!==height||
    b[24]!==8||![2,6].includes(b[25])||b[26]||b[27]||b[28])invalid(name)
  const blocks:Buffer[]=[]
  let end=false
  for(let pos=8;pos<b.length;){
    if(end||pos+12>b.length)invalid(name)
    const n=b.readUInt32BE(pos),tag=b.toString('ascii',pos+4,pos+8)
    if(pos+12+n>b.length||crc32(b.subarray(pos+4,pos+8+n))!==b.readUInt32BE(pos+8+n))invalid(name)
    if(tag==='IDAT')blocks.push(b.subarray(pos+8,pos+8+n))
    if(tag==='IEND'&&!n)end=true
    pos+=n+12
  }
  if(!end)invalid(name)
  const stride=1+width*(b[25]===2?3:4),length=stride*height
  try{
    const raw=inflateSync(Buffer.concat(blocks),{maxOutputLength:length})
    if(raw.length!==length)invalid(name)
    for(let i=0;i<length;i+=stride)if(raw[i]>4)invalid(name)
  }catch{invalid(name)}
}

// The independent reviewer must also bind the saved manifest digest to the
// review. Recomputing its internal checks alone cannot attest authorship.
export function auditVisualViews(dir:string,manifest:unknown,expected:VisualExpected):VisualManifest{
  const m=manifest as VisualManifest
  const {groups,angles,initial,basis}=visualPlanForViews(expected)
  if(m?.schemaVersion!==1||m.status!=='已采集'||typeof m.browser!=='string'||!m.browser||
    m.key!==expected.key||m.seed!==expected.seed||m.hash!==expected.hash||m.kitHash!==expected.kitHash||
    expected.scene.framing&&(typeof expected.collection!=='boolean'||m.collection!==expected.collection)||
    !same(m.players,expected.players)||![m.hash,m.kitHash,m.players?.observe,m.players?.release].every(sha)||
    !same(m.objectIds,expected.objectIds)||!same(m.bases,expected.bases)||!same(m.angles,angles)||!Array.isArray(m.views)||
    !Array.isArray(m.states)||m.states.length!==groups.length)invalid('/visual-views.json')
  let i=0
  for(const [index,group] of groups.entries()){
    let lens:number|undefined
    const state=m.states[index]
    if(!same(state?.viewport,group.viewport)||!sha(state.before)||state.before!==state.after)invalid('/states/'+index)
    for(const {objectId,view,viewport,angle} of group.shots){
      const entry=m.views[i],c=entry?.camera
      const at='/views/'+i+' '+(objectId??'scene')+' '+view+' '+viewport.width+'x'+viewport.height
      const orbit=objectId===null?(angle??initial):null
      const decoration=objectId?.startsWith('/')
      if(!entry||entry.objectId!==objectId||entry.view!==view||entry.tick!==0||!same(entry.viewport,viewport)||
        !Number.isSafeInteger(entry.colliderCount)||(decoration?entry.colliderCount!==0:entry.colliderCount<1))invalid(at)
      if(c?.type!==(expected.scene.camera??'orthographic')||!finite(c.position,3)||!finite(c.quaternion,4)||
        Math.abs(Math.hypot(...c.quaternion)-1)>1e-6||!finite(c.matrix,16)||c.matrix.every(x=>!x)||
        ![c.zoom,c.near,c.far].every(Number.isFinite)||c.zoom<=0||c.near<=0||c.far<=c.near||
        (orbit?(!c.orbit||!close(c.orbit,orbit)||c.zoom!==c.orbit.zoom):c.orbit!==null||c.zoom!==1))invalid(at+'/camera')
      const rotation=cameraRotation(view,objectId===null?orbit:initial,expected.scene,objectId===null?undefined:basis.get(objectId))
      const scale=checkCamera(at+'/camera',c,viewport,rotation,objectId===null?expected.scene:undefined)
      if(expected.scene.framing){
        const reference=referenceLens(expected.scene,viewport,expected.collection!,orbit)
        if(objectId===null){
          if(!matchesLens(c.position,reference.position))invalid(at+'/camera/position')
          if(c.near!==reference.near||c.far!==reference.far||!matchesLens(c.matrix,reference.matrix))
            invalid(at+'/camera/framing')
        }else if(c.type==='perspective'){
          // A subject's pose and clipping planes are local, but its FOV is
          // inherited from the original square player view.
          const focal=2*reference.scale*reference.radius/viewport.height
          if(Math.abs(scale-focal)>1e-6*focal)invalid(at+'/camera/fov')
        }
      }
      if(objectId===null){
        lens??=scale
        if(Math.abs(scale-lens)>1e-6*lens)invalid(at+'/camera/zoom')
      }
      checkPng(dir,entry.image,'view-'+(i+1)+'.png',viewport)
      checkPng(dir,entry.overlay,'view-'+(i+1)+'-overlay.png',viewport)
      if(!decoration&&entry.image.sha256===entry.overlay.sha256)invalid(at+'/overlay')
      i++
    }
  }
  if(m.views.length!==i)invalid('/views/length')
  return m
}
