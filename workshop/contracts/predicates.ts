import type {Condition, RuleObject, XYZ} from '../engine/types'
import {ContractError} from './errors'

const fields = ['position','rotation','velocity','angularVelocity','alive','dragging','locked'] as const
type Field = typeof fields[number]
type Snapshot = {readonly [K in Field]?: Readonly<RuleObject[K]>}
type Parameter =
  | {type:'number', unit:string, min:number, max:number, default?:number}
  | {type:'boolean', default?:boolean}
type Values = Readonly<Record<string,number|boolean>>
export type PredicateNode = Extract<Condition,{type:'predicate'}>
export type PredicatePackage = {
  id:string, version:number, description:string, source:string, license:string
  requires:readonly string[], conflicts:readonly string[]
  states:readonly Field[]
  parameters:Readonly<Record<string,Parameter>>
  evaluate:(state:Snapshot, params:Values)=>boolean
}

function checkValue(protocol:string,path:string,p:Parameter,value:unknown) {
  if(typeof value!==p.type || (p.type==='number'&&!Number.isFinite(value)))
    throw new ContractError(protocol,path,'E_TYPE',`expected ${p.type}, got ${value}`)
  if(p.type==='number' && typeof value==='number' && (value<p.min || value>p.max))
    throw new ContractError(protocol,path,'E_RANGE',`${value} outside [${p.min},${p.max}]`)
}

/** Derive the public Capability record from the same bounds used by the interpreter. */
export function descriptor(pkg:PredicatePackage,index:number) {
  const path='/predicates/'+index
  if(typeof pkg.evaluate!=='function') throw new ContractError('Capability',path,'E_REQUIRED','missing evaluate')
  if(!pkg.states.length || pkg.states.some(field=>!fields.includes(field)))
    throw new ContractError('Capability',path+'/states','E_STATE','expected observable target fields')
  const parameters=Object.fromEntries(Object.entries(pkg.parameters).map(([name,p])=>{
    const at=path+'/parameters/'+name
    if(p.type==='number'){
      if(!Number.isFinite(p.min)||!Number.isFinite(p.max)||p.min>p.max)
        throw new ContractError('Capability',at,'E_RANGE','expected finite ordered bounds')
    }else if(p.type!=='boolean') throw new ContractError('Capability',at,'E_TYPE','expected number or boolean')
    if(p.default!==undefined)checkValue('Capability',at+'/default',p,p.default)
    const range=(p.default===undefined?'required ':'optional ')+(p.type==='number'?`[${p.min},${p.max}]`:'true|false')
    return [name,{type:p.type,unit:p.type==='number'?p.unit:'',default:p.default??null,range}]
  }))
  const {id,version,description,source,license,requires,conflicts,states}=pkg
  return {schemaVersion:1,id,version,category:'rule',description,source,license,parameters,
    requires:[...requires],conflicts:[...conflicts],states:[...states],events:[]}
}

export function bindPredicate(pkg:PredicatePackage,node:PredicateNode,path:string){
  const ref=pkg.id+'@'+pkg.version
  const base=path+'/params/'
  for(const name of Object.keys(node.params)){
    if(!Object.hasOwn(pkg.parameters,name))throw new ContractError('Level',base+name,'E_ADDITIONALPROPERTIES',ref)
  }
  const params:Values=Object.freeze(Object.fromEntries(Object.entries(pkg.parameters).map(([name,p])=>{
    const value=Object.hasOwn(node.params,name)?node.params[name]:p.default
    if(value===undefined)throw new ContractError('Level',base+name,'E_REQUIRED',ref)
    checkValue('Level',base+name,p,value)
    return [name,value]
  })))
  const {evaluate,states}=pkg
  return (o:RuleObject)=>{
    // Only copy declared measurements. No reference to the world, IDs or other level data escapes.
    const actual:Snapshot=Object.freeze(Object.fromEntries(states.map(name=>{
      const value:boolean|XYZ=o[name]
      if(Array.isArray(value))return [name,Object.freeze([...value])]
      if(typeof value!=='boolean')throw new Error(ref+' missing state '+name)
      return [name,value]
    })))
    const ok=evaluate(actual,params)
    if(typeof ok!=='boolean')throw new Error(ref+' must return a boolean')
    return {ok,actual,expected:{ref,params}}
  }
}
