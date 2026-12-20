import {expect,it} from 'vitest'
import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
import {capabilityReferences,findCapabilities} from './author'
import {validate} from './validate'
import {RuleEngine} from '../capabilities/rules'
import type {Level} from '../engine/types'
import sample from './examples/level.json'
import registry from './registry.json'
import schema from './Level.schema.json'

const fixture=()=>structuredClone(sample) as Level

it('E02 checks every production record against the seven installed families and protocol inputs',()=>{
  const {scene,objects,onWin}=schema.properties
  const {behavior,condition}=schema.definitions
  const builtin={
    scene:scene.properties.template.enum,
    object:objects.items.properties.prefab.enum,
    material:['solid@1'],
    behavior:behavior.properties.type.enum.map(id=>id+'@1'),
    interaction:['pointer@1','orbit@1'],
    rule:condition.properties.type.enum.filter(id=>id!=='predicate').map(id=>id+'@1'),
    feedback:[onWin.items.properties.type.const+'@1','impact@1']
  }
  expect(findCapabilities()).toEqual(registry)
  for(const [category,refs] of Object.entries(builtin)){
    expect(findCapabilities(category).map(c=>c.id+'@'+c.version).sort()).toEqual([...refs].sort())
    for(const ref of refs){
      const matches=findCapabilities(category,ref)
      expect(matches).toHaveLength(1)
      validate('Capability',matches[0])
      expect(()=>findCapabilities(category,ref+'0')).toThrow('E_CAPABILITY')
    }
  }
  const queried=findCapabilities()
  queried[0].requires=['ghost@1']
  expect(findCapabilities()[0].requires).toEqual([])
})

it('E02 checks each exposed parameter name and all explicit schema defaults against the protocol',()=>{
  const {scene,objects,onWin}=schema.properties
  const {behavior,condition}=schema.definitions
  const object=objects.items.properties
  function fields(id:string,properties:object,omit:string[]=[]){
    const [entry]=findCapabilities('*',id+'@1')
    const documented=new Map(Object.entries(entry.parameters))
    const expected=Object.entries(properties).filter(([field])=>!omit.includes(field))
    expect([...documented.keys()].sort(),id).toEqual(expected.map(([name])=>name).sort())
    for(const [name,def] of expected){
      if('default' in def)expect(documented.get(name)?.default,id+'.'+name).toEqual(def.default)
    }
  }
  for(const row of [...behavior.allOf,...condition.allOf]){
    const id=row.if.properties.type.const
    if(id!=='predicate')fields(id,row.then.properties,['type','version'])
  }
  for(const entry of registry){
    if(entry.category==='scene')fields(entry.id,scene.properties,['template'])
    if(entry.category==='object'){
      fields(entry.id,{...object,...object.physics.properties},['id','prefab','tags','behaviors','color','physics','type'])
      expect(entry.parameters.size?.default).toEqual(entry.geometry?.size)
    }
  }
  fields('solid',{color:object.color})
  fields('orbit',scene.properties.orbit.properties)
  fields('pointer',{})
  fields('impact',{material:object.physics.properties.material})
  fields('showSuccess',onWin.items.properties,['type','version'])
})

it('E02 traces explicit and default versions, scoped conflicts and shared dependencies',()=>{
  const level=fixture()
  const before=capabilityReferences(level)
  level.winCondition.version=1
  level.objects[0].behaviors![0].version=1
  level.onWin[0].version=1
  expect(capabilityReferences(level)).toEqual(before)
  expect(new Set(before.map(c=>c.category)).size).toBe(7)
  expect(before).toContainEqual({ref:'solid@1',category:'material',paths:['/objects/0/prefab']})
  level.objects.push({...structuredClone(level.objects[0]),id:'other',behaviors:[{type:'click',action:'eliminate'}]})
  level.scene.orbit={}
  level.objects[1].physics.material='wood'
  const traced=capabilityReferences(level)
  expect(traced).toContainEqual({ref:'pointer@1',category:'interaction',paths:[
    '/scene/orbit','/objects/0/behaviors/0/type','/objects/1/behaviors/0/type']})
  expect(traced).toContainEqual({ref:'impact@1',category:'feedback',paths:['/objects/1/physics/material']})
  level.objects[1].behaviors!.push({type:'drag',plane:'XZ'})
  expect(()=>capabilityReferences(level)).toThrow('/objects/1/behaviors/1/type E_CONFLICT')
  level.objects.pop()
  level.winCondition.version=2
  expect(()=>capabilityReferences(level)).toThrow('/version E_CONST')
  expect(()=>new RuleEngine(level)).toThrow('hold@2')
})

it('E02 rejects duplicate IDs across majors, unresolved dependencies, cycles and transitive conflicts',()=>{
  const row=registry[0]
  expect(()=>validate('Capability',[row,{...row,version:2}])).toThrow('/1/id E_DUPLICATE')
  expect(()=>validate('Capability',[{...row,requires:['unknown@1']}])).toThrow('/0/requires/0 E_REF')
  expect(()=>validate('Capability',[{...row,requires:['railway@1']},registry[1]])).toThrow('E_CYCLE')
  expect(()=>validate('Capability',[...registry,{...row,id:'other',requires:['snap@1','click@1']}])).toThrow('E_CONFLICT')
})

it('E02 production cannot execute test packages, descriptors, built-ins via the envelope or supplied scripts',()=>{
  for(const id of ['E02TestPredicate','still','missing']){
    const level=fixture()
    level.winCondition={type:'predicate',id,version:id==='still'?1:2,target:'rock1',params:{limit:1}}
    expect(()=>validate('Level',level)).toThrow('/winCondition/id E_CAPABILITY')
    expect(()=>new RuleEngine(level)).toThrow('E_CAPABILITY')
    Object.assign(level.winCondition,{script:'return true'})
    expect(()=>validate('Level',level)).toThrow('/script E_ADDITIONALPROPERTIES')
  }
})

it('E02 in-memory production and test rule bundles differ only by the static assembly input',async()=>{
  const here=(relative:string)=>fileURLToPath(new URL(relative,import.meta.url))
  const bundle=(test:boolean)=>build({
    entryPoints:[here('../capabilities/rules.ts')],bundle:true,metafile:true,write:false,platform:'browser',format:'esm',
    plugins:test?[{name:'test-assembly',setup(ctx){
      ctx.onResolve({filter:/^\.\/assembly$/},()=>({path:here('./testing/e02.fixture.ts')}))
    }}]:[]
  })
  const [production,test]=await Promise.all([bundle(false),bundle(true)])
  const inputs=Object.keys(production.metafile.inputs)
  const testInputs=Object.keys(test.metafile.inputs)
  expect(inputs.filter(f=>!testInputs.includes(f))).toEqual([expect.stringMatching(/contracts\/assembly\.ts$/)])
  expect(testInputs.filter(f=>!inputs.includes(f))).toEqual([expect.stringMatching(/contracts\/testing\/e02\.fixture\.ts$/)])
  expect(production.outputFiles[0].text).not.toContain('E02TestPredicate')
  expect(test.outputFiles[0].text).toContain('E02TestPredicate')
})
