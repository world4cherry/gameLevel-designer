import {expect,it,vi} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {simulate} from '../engine/world'
import type {Level,RuleObject} from '../engine/types'
import type {PredicateNode,PredicatePackage} from './predicates'
import {bindPredicate,descriptor} from './predicates'
import {trustedPredicates} from './testing/e02.fixture'
import {capabilityReferences,findCapabilities} from './author'
import {validate} from './validate'
import {RuleEngine} from '../capabilities/rules'
import sample from './examples/level.json'
import registry from './registry.json'

vi.mock('./assembly',()=>import('./testing/e02.fixture'))
const pkg=trustedPredicates[0]
const node:PredicateNode={type:'predicate',id:pkg.id,version:2,target:'rock1',params:{limit:0.5}}
const level=(rule:Level['winCondition']=node):Level=>({...structuredClone(sample) as Level,winCondition:rule})
const object=(speed:number):RuleObject=>({
  id:'rock1',position:[0,0,0],rotation:[0,0,0],velocity:[speed,0,0],angularVelocity:[0,0,0],
  enabled:true,dragging:false,resetting:false,alive:true,on:false,locked:false,zones:[]
})

it('E02 lists exactly one additional version and preserves the original descriptors and semantics',()=>{
  expect(findCapabilities().slice(0,-1)).toEqual(registry)
  expect(findCapabilities()).toHaveLength(registry.length+1)
  expect(()=>findCapabilities('rule',pkg.id+'@1')).toThrow('E_CAPABILITY')
  expect(findCapabilities('rule',pkg.id+'@2')).toMatchObject([{
    states:['velocity','alive'],parameters:{
      limit:{type:'number',unit:'m/s',range:'required [0,1]',default:null},
      requireAlive:{type:'boolean',default:true}
    }
  }])
  expect(capabilityReferences(level())).toContainEqual({ref:'still@1',category:'rule',paths:['/winCondition/id']})
  validate('Level',sample)
  const old=new RuleEngine(sample as Level)
  for(let i=1;i<=31;i++)expect(old.step([object(0)])).toBe(Number(i===30))
})

it('E02 observes the declared fields and effective parameters, without exposing any live state',()=>{
  const input=level(),before=structuredClone(input)
  validate('Level',input)
  const engine=new RuleEngine(input)
  const body=object(.501)
  expect(engine.step([body])).toBe(0)
  expect(engine.detail).toMatchObject({type:'predicate',ok:false,target:'rock1',
    expected:{ref:'E02TestPredicate@2',params:{limit:.5,requireAlive:true}}})
  const snapshot=engine.detail!.actual
  expect(snapshot).toEqual({velocity:[.501,0,0],alive:true})
  body.velocity[0]=.5
  expect(snapshot).toEqual({velocity:[.501,0,0],alive:true})
  expect(engine.step([body])).toBe(1)
  expect(engine.detail?.ok).toBe(true)
  expect(engine.step([body])).toBe(0)
  expect(input).toEqual(before)
  const verify=bindPredicate({...pkg,evaluate(state,params){
    expect(Object.isFrozen(params)&&Object.isFrozen(state)&&Object.isFrozen(state.velocity)).toBe(true)
    expect(Object.keys(state)).toEqual(['velocity','alive'])
    expect(state.velocity).not.toBe(body.velocity)
    return true
  }},node,'/winCondition')
  verify(body)
  const bad=bindPredicate({...pkg,evaluate:()=>1 as unknown as boolean},node,'/winCondition')
  expect(()=>bad(body)).toThrow('must return a boolean')
})

it('E02 matches measurements from the physical step for true and false outcomes',async()=>{
  await R.init()
  for(const limit of [0,1]){
    const input=level({...node,params:{limit}})
    // Legacy drag constrains the Y axis. Exercise a free horizontal component instead.
    input.scene.gravity=[1,0,0]
    validate('Level',input)
    const sim=simulate(input)
    try{
      sim.step()
      const {velocity,alive}=sim.snapshot().objects[0]
      expect(sim.hold.detail?.actual).toEqual({velocity,alive})
      expect(sim.hold.events).toBe(Number(alive&&Math.hypot(...velocity)<=limit))
      expect(sim.hold.events).toBe(limit)
    }finally{sim.dispose()}
  }
})

it('E02 keeps hold, interruption, release and invalid target protection in the interpreter',()=>{
  const input=level({type:'hold',seconds:.5,child:node})
  validate('Level',input)
  const engine=new RuleEngine(input)
  for(let i=0;i<29;i++)expect(engine.step([object(.5)])).toBe(0)
  expect(engine.step([{...object(.5),dragging:true}])).toBe(0)
  expect(engine.elapsed).toBe(0)
  for(let i=1;i<=30;i++)expect(engine.step([object(.5)])).toBe(Number(i===30))
  const negated=new RuleEngine(level({type:'not',child:node}))
  expect(negated.step([])).toBe(0)
  expect(negated.detail?.type).toBe('invalid')
})

it.each([
  [{version:undefined},'/version E_REQUIRED'],[{version:1},'/id E_CAPABILITY'],
  [{id:'unknown'},'/id E_CAPABILITY'],[{target:'ghost'},'/target E_REF'],
  [{params:{}},'/params/limit E_REQUIRED'],[{params:{limit:false}},'/params/limit E_TYPE'],
  [{params:{limit:-.001}},'/params/limit E_RANGE'],[{params:{limit:1.001}},'/params/limit E_RANGE'],
  [{params:{limit:.5,extra:1}},'/params/extra E_ADDITIONALPROPERTIES'],
  [{params:{limit:.5,requireAlive:1}},'/params/requireAlive E_TYPE']
] as const)('E02 rejects invalid nested package arguments %j',(patch,message)=>{
  const input=level({type:'not',child:{...node,...patch} as PredicateNode})
  expect(()=>validate('Level',input)).toThrow('/winCondition/child'+message)
})

it('E02 rejects conflicting references, non-observable fields and invalid bounds at assembly',()=>{
  const input=level()
  input.scene.orbit={}
  expect(()=>validate('Level',input)).toThrow('E_CONFLICT')
  for(const limit of [0,1])validate('Level',level({...node,params:{limit}}))
  expect(()=>descriptor({...pkg,states:['id']} as unknown as PredicatePackage,0)).toThrow('E_STATE')
  for(const limits of [{min:1,max:0},{min:0,max:1,default:2},{min:0,max:Infinity}]){
    expect(()=>descriptor({...pkg,parameters:{n:{type:'number',unit:'',...limits}}},0)).toThrow('E_RANGE')
  }
})

it('E02 refuses installation of a replacement major or missing dependency before querying',async()=>{
  for(const [patch,code] of [[{id:'hold'},'E_DUPLICATE'],[{requires:['missing@1']},'E_REF']] as const){
    vi.resetModules()
    vi.doMock('./assembly',()=>({trustedPredicates:[{...pkg,...patch}]}))
    try{await expect(import('./validate')).rejects.toThrow(code)}
    finally{vi.doUnmock('./assembly')}
  }
})
