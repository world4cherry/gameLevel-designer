import Ajv from 'ajv'
import type {Axis,Level,XYZ} from '../engine/types'

type Detail={
  index:number,label:string,size?:XYZ,diameter?:number,thickness?:number,
  along?:Axis,angle?:number,tolerance?:number,relativeTo?:Axis
}
type Spacing={a:number,b:number,axis:Axis,distance:number,tolerance:number}
type Joint={a:number,b:number,anchorA:XYZ,anchorB:XYZ,gap:number,tolerance:number}
type Exception={kind:'stretch'|'suspended'|'simplified'|'scenery',reason:string,basis:string,version:number}
export type Sample={
  id:string,version:number,category:string,purpose:string,reference:string,unit:'m',
  axes:[Axis,Axis,Axis],size:XYZ,tolerance:number,fit:'uniform'|'procedural',
  parts?:Detail[],spacing?:Spacing[],joints?:Joint[],proxyTolerance?:number,exceptions?:Exception[]
}
type Foot={part:number,support:string,surface:number,gap:number,tolerance:number}
export type Waypoint={position:XYZ,rotation?:XYZ,lifted?:boolean}
export type Instance={
  id:string,sample:string,scale?:number,basisRotation?:XYZ,contacts?:Foot[],path?:Waypoint[],
  facing?:{local:XYZ,world:XYZ,angle:number,part?:number},
  obstacles?:string[]
}
export type VisualPlan={
  schemaVersion:1,id:string,revision:number,stage:'graybox'|'sample'|'instance',
  samples:Sample[],instances:Instance[]
}

const obj=(properties:object,optional:string[]=[])=>({type:'object',properties,additionalProperties:false,
  required:Object.keys(properties).filter(k=>!optional.includes(k))})
const list=(items:object,maxItems=600,minItems=0)=>({type:'array',items,maxItems,minItems})
const text={type:'string',minLength:1,maxLength:500,pattern:'\\S'}
const num={type:'number'},positive={...num,exclusiveMinimum:0},int={type:'integer',minimum:1}
const index={type:'integer',minimum:0},distance={...num,minimum:0},tol={...distance,exclusiveMaximum:1}
const xyz=list(num,3,3),size=list(positive,3,3),axis={enum:['x','y','z']}
const sample=obj({
  id:text,version:int,category:text,purpose:text,reference:text,unit:{const:'m'},
  axes:{...list(axis,3,3),uniqueItems:true},size,tolerance:tol,fit:{enum:['uniform','procedural']},
  parts:list(obj({index,label:text,size,diameter:positive,thickness:positive,along:axis,
    angle:{...distance,maximum:90},tolerance:tol,relativeTo:axis},
    ['size','diameter','thickness','along','angle','tolerance','relativeTo'])),
  spacing:list(obj({a:index,b:index,axis,distance:positive,tolerance:distance})),
  joints:list(obj({a:index,b:index,anchorA:xyz,anchorB:xyz,gap:distance,tolerance:distance})),
  proxyTolerance:distance,
  exceptions:list(obj({kind:{enum:['stretch','suspended','simplified','scenery']},reason:text,basis:text,version:int}),4)
},['parts','spacing','joints','proxyTolerance','exceptions'])
const instance=obj({
  id:text,sample:text,scale:positive,basisRotation:xyz,
  facing:obj({local:xyz,world:xyz,angle:{...distance,maximum:180},part:index},['part']),
  contacts:list(obj({part:index,support:text,surface:index,gap:num,tolerance:distance})),
  path:list(obj({position:xyz,rotation:xyz,lifted:{type:'boolean'}},['rotation','lifted']),128,1),
  obstacles:{...list(text),uniqueItems:true}
},['scale','basisRotation','facing','contacts','path','obstacles'])
const ajv=new Ajv({ownProperties:true})
const valid=ajv.compile<VisualPlan>(obj({schemaVersion:{const:1},id:text,revision:int,
  stage:{enum:['graybox','sample','instance']},samples:list(sample),instances:list(instance)}))

export function visualPlan(level:Level,input?:unknown):VisualPlan{
  if(input===undefined)return {schemaVersion:1,id:level.id,revision:level.revision,stage:'graybox',samples:[],instances:[]}
  if(!valid(input))throw Error('E_VISUAL '+ajv.errorsText(valid.errors,{dataVar:'plan'}))
  if(input.id!==level.id||input.revision!==level.revision)throw Error('E_VISUAL /id /revision')
  for(const rows of [input.samples,input.instances]){
    if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('E_VISUAL duplicate id')
  }
  for(const s of input.samples){
    if(s.exceptions?.some(e=>e.version!==s.version))throw Error('E_VISUAL exception version '+s.id)
    if(s.joints?.some(j=>j.a===j.b)||s.spacing?.some(j=>j.a===j.b))throw Error('E_VISUAL joint '+s.id)
  }
  for(const i of input.instances)if(i.facing){
    for(const v of [i.facing.local,i.facing.world]){
      const length=Math.hypot(...v)
      if(!Number.isFinite(length)||length<1e-9)throw Error('E_VISUAL facing '+i.id)
    }
  }
  return input
}

type Query={category:string,exact?:boolean,style?:string,size:XYZ,space:XYZ,maxBytes:number,maxTriangles?:number,tolerance:number,yaw?:number}
const queryOK=ajv.compile<Query>(obj({category:text,style:text,size,space:size,maxBytes:int,
  exact:{type:'boolean'},maxTriangles:int,tolerance:tol,yaw:{...num,minimum:-360,maximum:360}},['exact','style','maxTriangles','yaw']))
type Asset={id:string,tags:string[],roles:string[],style:string,license:string,bytes:number,triangles:number,size:XYZ,sha256:string}
const rowOK=ajv.compile<Asset>({type:'object',required:['id','tags','roles','style','license','bytes','triangles','size','sha256'],
  properties:{id:text,tags:list(text),roles:list(text),style:text,license:text,bytes:int,triangles:int,
    size,sha256:{type:'string',pattern:'^[0-9a-f]{64}$'}}})

// Intersect the permissible scale intervals on all three axes. A yawed
// catalog box is conservative, so a rejection here is only a suggestion.
export function fitMaterials(assets:unknown,query:unknown){
  if(!queryOK(query))throw Error('E_FIT '+ajv.errorsText(queryOK.errors))
  const rows=Array.isArray(assets)?assets:(assets as {assets?:unknown})?.assets
  if(!Array.isArray(rows))throw Error('E_FIT catalog')
  const {category,style,size:target,space,maxBytes,maxTriangles,tolerance,yaw=0}=query
  const term=category.trim().toLowerCase()
  const angle=yaw*Math.PI/180,c=yaw%180===0?1:yaw%90===0?0:Math.abs(Math.cos(angle)),s=yaw%180===0?0:Math.abs(Math.sin(angle))
  const candidates=[],rejected=[]
  for(const a of rows){
    if(!rowOK(a)){rejected.push({id:a?.id,reasons:['目录字段或尺寸缺失']});continue}
    const reasons:string[]=[]
    const fields=[a.id,...a.tags,...a.roles].map(v=>v.toLowerCase())
    const partial=!fields.includes(term)
    if(partial&&(query.exact||!fields.some(v=>v.includes(term))))reasons.push('类别')
    if(style&&style!==a.style)reasons.push('风格')
    if(a.license!=='CC0-1.0')reasons.push('许可')
    if(a.bytes>maxBytes||maxTriangles!==undefined&&a.triangles>maxTriangles)reasons.push('预算')
    const [x,y,z]=a.size,rotated=[c*x+s*z,y,s*x+c*z],max=Math.max(x,y,z)
    const ratios=a.size.map((v,i)=>target[i]/v)
    const min=Math.max(.01/max,...ratios.map(v=>v*(1-tolerance)))
    const limit=Math.min(20/max,...ratios.map(v=>v*(1+tolerance)))
    const room=Math.min(...rotated.map((v,i)=>space[i]/v))
    if(limit+1e-10<min)reasons.push('比例或 extent 范围')
    if(room+1e-10<min)reasons.push('旋转后的可用空间')
    if(reasons.length){rejected.push({id:a.id,reasons});continue}
    // Minimum worst relative error occurs at equal and opposite errors on
    // the two extreme ratios. Clamp it to the common feasible interval.
    const lo=Math.min(...ratios),hi=Math.max(...ratios)
    const scale=Math.min(room,limit,Math.max(min,2*lo/(1+lo/hi)))
    const size=a.size.map(v=>v*scale),error=Math.max(...size.map((v,i)=>Math.abs(v/target[i]-1)))
    candidates.push({id:a.id,sha256:a.sha256,bytes:a.bytes,triangles:a.triangles,license:a.license,
      style:a.style,partial,tags:a.tags,roles:a.roles,sourceSize:a.size,scale,extent:Math.max(.01,Math.min(20,max*scale)),yaw,size,
      occupied:rotated.map(v=>v*scale),error})
  }
  candidates.sort((a,b)=>Number(a.partial)-Number(b.partial)||a.error-b.error||a.bytes-b.bytes||a.triangles-b.triangles)
  return {candidates,rejected,next:candidates.length?'单件预览后核对形状、碰撞和总预算':'换模型、重做部件或提交空间变更，不压缩单轴'}
}
