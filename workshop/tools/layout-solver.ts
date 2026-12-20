import Ajv from 'ajv'
import {validate} from '../contracts/validate'
import type {Axis,Level,XYZ} from '../engine/types'
import {bodyGeometry,centered,zero,type Bounds} from './layout-geometry'

type Constraint=
  |{type:'ground',id:string,height:number}
  |{type:'rest',id:string,ref:string,part?:number}
  |{type:'align',id:string,ref:string,axis:Axis,edge:'min'|'center'|'max'}
  |{type:'relative',id:string,ref:string,axis:Axis,side:-1|1,gap:number}
  |{type:'distribute',ids:string[],ref:string,axis:Axis,padding?:number}
  |{type:'inside',id:string,zone:string,padding?:number,offset?:XYZ}
export type LayoutPlan={constraints:Constraint[],contacts?:[string,string][],tolerance?:number}
const id={type:'string',minLength:1},axis={enum:['x','y','z']},num={type:'number'}
const padding={...num,minimum:0}
const object=(properties:object,optional:string[]=[])=>({type:'object',properties,additionalProperties:false,
  required:Object.keys(properties).filter(k=>!optional.includes(k))})
const rule=(type:string,fields:object,optional:string[]=[])=>object({type:{const:type},...fields},optional)
const check=new Ajv({ownProperties:true}).compile<LayoutPlan>(object({
  constraints:{type:'array',maxItems:1024,items:{oneOf:[
    rule('ground',{id,height:num}),
    rule('rest',{id,ref:id,part:{type:'integer',minimum:0}},['part']),
    rule('align',{id,ref:id,axis,edge:{enum:['min','center','max']}}),
    rule('relative',{id,ref:id,axis,side:{enum:[-1,1]},gap:padding}),
    rule('distribute',{ids:{type:'array',items:id,uniqueItems:true,minItems:2,maxItems:512},ref:id,axis,padding},['padding']),
    rule('inside',{id,zone:id,padding,offset:{type:'array',items:num,minItems:3,maxItems:3}},['padding','offset'])
  ]}},
  contacts:{type:'array',maxItems:1024,items:{type:'array',items:id,minItems:2,maxItems:2,uniqueItems:true}},
  tolerance:{...num,minimum:0,maximum:.01}
},['contacts','tolerance']))
const axes:Axis[]=['x','y','z']
const span=(b:Bounds,i:number)=>b.max[i]-b.min[i]
const center=(b:Bounds,i:number)=>(b.max[i]+b.min[i])/2
const pose=({position,rotation}:{position:XYZ,rotation?:XYZ})=>({position:[...position],rotation:[...rotation??zero]})

export function solveLayout(input:Level,plan:unknown){
  validate('Level',input)
  if(!check(plan))throw Error('E_PLAN '+check.errors!.map(e=>e.instancePath+' '+e.message+' '+JSON.stringify(e.params)).join(', '))
  const level=structuredClone(input),tolerance=plan.tolerance??.00001
  const byId=new Map(level.objects.map(o=>[o.id,o]))
  const rules=new Map<string,number[]>()
  function get(id:string,path:string){
    const o=byId.get(id)
    if(!o)throw Error('E_REF '+path+' '+id)
    return o
  }
  plan.contacts?.forEach((pair,i)=>pair.forEach(id=>get(id,'/contacts/'+i)))
  plan.constraints.forEach((c,i)=>{
    const path='/constraints/'+i
    if('ref' in c)get(c.ref,path+'/ref')
    if(c.type==='inside'&&!level.zones.some(z=>z.id===c.zone))throw Error('E_REF '+path+'/zone '+c.zone)
    for(const id of 'ids' in c?c.ids:[c.id]){
      get(id,path)
      if(!rules.has(id))rules.set(id,[])
      rules.get(id)!.push(i)
    }
  })
  const order:string[]=[],done=new Set<string>(),stack:string[]=[],constraints=plan.constraints
  function visit(id:string){
    if(done.has(id))return
    if(stack.includes(id))throw Error('E_CYCLE /constraints '+[...stack,id].join(' -> '))
    stack.push(id)
    for(const i of rules.get(id)??[]){
      const c=constraints[i]
      if('ref' in c)visit(c.ref)
    }
    stack.pop()
    done.add(id)
    order.push(id)
  }
  for(const id of rules.keys())visit(id)

  const steps=[]
  for(const id of order){
    const o=byId.get(id)!,before=pose(o),b=bodyGeometry(o).world
    const claimed=new Map<number,number>()
    for(const index of rules.get(id)??[]){
      const c=plan.constraints[index],path='/constraints/'+index+' '+id
      const ref='ref' in c?bodyGeometry(byId.get(c.ref)!):null
      const j='axis' in c?axes.indexOf(c.axis):1
      function move(i:number,delta:number){
        const target=before.position[i]+delta
        if(!Number.isFinite(target))throw Error('E_NUMBER '+path+' '+axes[i])
        if(claimed.has(i)){
          if(Math.abs(o.position[i]-target)>tolerance+1e-12)
            throw Error('E_CONFLICT '+path+' '+axes[i]+' with /constraints/'+claimed.get(i)+' '+target+' vs '+o.position[i])
        }else{
          o.position[i]=target
          claimed.set(i,index)
        }
      }
      const gaps:number[]=[]
      const shifted=(i:number)=>o.position[i]-before.position[i]
      const margins=(r:Bounds,i:number)=>gaps.push(b.min[i]+shifted(i)-r.min[i],r.max[i]-b.max[i]-shifted(i))
      switch(c.type){
        case 'ground':case 'rest':{
          const surface=c.type==='ground'?c.height:(c.part===undefined?ref!.world:ref!.colliders[c.part]?.world)?.max[1]
          if(surface===undefined)throw Error('E_REF '+path+'/part')
          move(1,surface-b.min[1])
          gaps.push(b.min[1]+shifted(1)-surface)
          break
        }
        case 'align':{
          const edge=(a:Bounds)=>c.edge==='center'?center(a,j):a[c.edge][j]
          move(j,edge(ref!.world)-edge(b))
          gaps.push(edge(b)+shifted(j)-edge(ref!.world))
          break
        }
        case 'relative':{
          const distance=c.side===1?b.min[j]-ref!.world.max[j]:ref!.world.min[j]-b.max[j]
          move(j,c.side*(c.gap-distance))
          gaps.push(distance+c.side*shifted(j))
          break
        }
        case 'inside':{
          const z=level.zones.find(z=>z.id===c.zone)!,r=centered(z.center,z.size)
          for(let i=0;i<3;i++){
            move(i,z.center[i]+(c.offset?.[i]??0)-center(b,i))
            margins(r,i)
            if(Math.min(...gaps)<(c.padding??0)-1e-12)throw Error('E_SPACE '+path+' '+z.id+' '+axes[i]+' margins='+gaps)
          }
          break
        }
        case 'distribute':{
          const widths=c.ids.map(k=>span(bodyGeometry(byId.get(k)!).world,j))
          const pad=c.padding??0,gap=(span(ref!.world,j)-pad*2-widths.reduce((a,v)=>a+v,0))/(widths.length-1)
          if(gap< -1e-12)throw Error('E_SPACE '+path+' '+c.ref+' '+c.axis+' gap='+gap)
          const n=c.ids.indexOf(id)
          move(j,ref!.world.min[j]+pad+gap*n+widths.slice(0,n).reduce((a,v)=>a+v,0)-b.min[j])
          margins(ref!.world,j)
          break
        }
      }
      steps.push({id,index,constraint:c,before,after:pose(o),gaps})
    }
  }
  // Verify the footprint only after the X/Z rules, even when rest came first.
  plan.constraints.forEach((c,index)=>{
    if(c.type!=='rest')return
    const subject=bodyGeometry(byId.get(c.id)!),surface=bodyGeometry(byId.get(c.ref)!)
    const top=c.part===undefined?surface.world.max[1]:surface.colliders[c.part].world.max[1]
    const reachable=surface.colliders.some(y=>(c.part===undefined||c.part===y.index)&&
      Math.abs(y.world.max[1]-top)<=tolerance+1e-12&&subject.colliders.some(x=>
        Math.abs(x.world.min[1]-top)<=tolerance+1e-12&&[0,2].every(i=>
          Math.min(x.world.max[i],y.world.max[i])>Math.max(x.world.min[i],y.world.min[i]))))
    if(!reachable)throw Error('E_SPACE /constraints/'+index+' '+c.id+' 无法接触 '+c.ref+' 顶面，检查 XZ 或 part')
  })
  // Measure neighbours after all compatible constraints, including rounding or tolerance offsets.
  const spacing=plan.constraints.flatMap((c,index)=>{
    if(c.type!=='distribute')return []
    const j=axes.indexOf(c.axis),boxes=c.ids.map(k=>bodyGeometry(byId.get(k)!).world)
    const gaps=boxes.slice(1).map((b,i)=>b.min[j]-boxes[i].max[j])
    const ref=bodyGeometry(byId.get(c.ref)!).world,padding=c.padding??0
    if(boxes[0].min[j]<ref.min[j]+padding-1e-12||boxes.at(-1)!.max[j]>ref.max[j]-padding+1e-12||
       Math.min(...gaps)<-1e-12||Math.max(...gaps)-Math.min(...gaps)>tolerance+1e-12)
      throw Error('E_CONFLICT /constraints/'+index+' '+c.ids+' gaps='+gaps)
    return [{index,ids:c.ids,gaps}]
  })
  validate('Level',level)
  return {level,order,steps,spacing,tolerance,toleranceSource:plan.tolerance===undefined?'layout default (m)':'/tolerance',
    contacts:plan.contacts??[]}
}

