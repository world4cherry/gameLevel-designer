import Ajv from 'ajv'
const key={type:'string',pattern:'^[a-z0-9-]+/[a-z0-9-]+@[1-9][0-9]*$'},text={type:'string',minLength:1,maxLength:80,pattern:'^[^<>\\u0000-\\u001F]+$'},color={type:'string',pattern:'^#[a-fA-F0-9]{6}$'}
const vec={type:'array',minItems:3,maxItems:3,items:{type:'number',minimum:-30,maximum:30}}
const record=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required})
const array=(items:object,maxItems=80,minItems=1)=>({type:'array',minItems,maxItems,items})
const id={type:'string',pattern:'^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$'}
const part=record({
 shape:{enum:['box','ball','cylinder','cone','ring','torus','capsule']},
 at:vec,size:{...vec,items:{type:'number',minimum:.001,maximum:24}},
 color,rotation:{...vec,items:{type:'number',minimum:-720,maximum:720}},
 radius:{type:'number',minimum:0,maximum:4},tube:{type:'number',exclusiveMinimum:0,maximum:4},
 flutter:{type:'number',minimum:-90,maximum:90}
},['shape','at','size','color'])
export const schema=record({schemaVersion:{const:1},title:text,task:text,credit:text,palette:record({sky:color,base:color,accent:color}),
 navigation:array(record({id,label:text,revision:{type:'integer',minimum:1}},['label','revision']),12,0),
 assets:array(record({id:key,sha256:{type:'string',pattern:'^[a-f0-9]{64}$'},bytes:{type:'integer',minimum:1,maximum:12000000},license:{const:'CC0-1.0'}}),80,0),
 placements:array(record({asset:key,position:vec,bind:id,extent:{type:'number',minimum:.01,maximum:20},yaw:{type:'number',minimum:-360,maximum:360},pivot:{enum:['base','top','center']},stretch:{...vec,items:{type:'number',minimum:.01,maximum:20}}},['asset','position','extent','yaw','pivot']),80,0),
 models:array(record({bind:id,parts:array(part,600)},['parts']),100)
},['schemaVersion','title','task','credit','palette','navigation','assets','placements'])
const check=new Ajv().compile(schema)
export function validateArt(data:any,level:{objects:{id:string,behaviors?:unknown[]}[],onWin?:{motion?:{target:string}}[]}){
 if(!check(data))throw Error('Art '+check.errors?.[0].instancePath+' E_SCHEMA '+check.errors?.[0].message)
 const a:any=data, assets=new Set(a.assets.map((r:any)=>r.id)),used=new Set(),bound=new Set()
 if(!a.models && (!a.assets.length||!a.navigation.length||!a.placements.length))throw Error('Art /placements E_MISSING')
 let count=0
 a.models?.forEach((m:any,i:number)=>{
  count+=m.parts.length
  if(count>600)throw Error('Art /models E_LIMIT')
  if(!m.bind)return
  if(!level.objects.some(o=>o.id===m.bind)||bound.has(m.bind))throw Error('Art /models/'+i+'/bind E_REF')
  bound.add(m.bind)
 })
 if(assets.size!==a.assets.length)throw Error('Art /assets E_DUPLICATE')
 a.placements.forEach((p:any,i:number)=>{
  if(!assets.has(p.asset)||p.bind&&(!level.objects.some(o=>o.id===p.bind)||bound.has(p.bind)))throw Error(`Art /placements/${i} E_REF`)
  if(p.bind)bound.add(p.bind);used.add(p.asset)
 })
 if(assets.size!==used.size||level.objects.some(o=>o.behaviors?.length&&!bound.has(o.id)))throw Error('Art /placements E_MISSING')
 const target=level.onWin?.[0]?.motion?.target
 if(target&&!bound.has(target))throw Error('Art /placements E_MISSING onWin motion target '+target)
}
