import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import type {Framing,Level} from '../engine/types'
import fixture from './examples/level.json'
import {capabilityReferences,validate} from './validate'
import {searchCapabilities} from './author-guide'

const profiles:Framing['profile'][]=['parallel@1','mild@1','natural@1']
function withFrame(level:Level,profile:Framing['profile']='natural@1'){
  level.scene.camera=profile==='parallel@1'?'orthographic':'perspective'
  level.scene.framing={profile,min:[-4,-.5,-3.5],max:[4,3.5,3.5]}
  return level
}

it('CA01 accepts 26 untouched legacy revisions and both previously supported perspective paths without injecting defaults',()=>{
  const old=[1,2,3,4,6]
  const revisions={L01:old,L02:old,L03:old,gallery:[...old,5],interaction:[1,2,3],lab:[1,2]}
  const cameras:{[key:string]:number}={implicit:0,orthographic:0}
  for(const [id,versions] of Object.entries(revisions))for(const v of versions){
    const data:Level=JSON.parse(readFileSync('../production/levels/'+id+'/'+v+'/level.json','utf8'))
    const before=structuredClone(data)
    validate('Level',data)
    expect(data).toEqual(before)
    expect(data.scene).not.toHaveProperty('framing')
    cameras[data.scene.camera??'implicit']++
    if(v===6&&/^L0[1-3]$/.test(id)){
      const refs=capabilityReferences(data)
      for(const profile of profiles){
        const candidate=withFrame(structuredClone(data),profile)
        validate('Level',candidate)
        expect(capabilityReferences(candidate)).toEqual(refs)
        expect(candidate.scene.orbit).toEqual(before.scene.orbit)
      }
    }
  }
  expect(cameras).toEqual({implicit:8,orthographic:18})
  for(const orbit of [undefined,{minZoom:1.5,maxZoom:2}]){
    const data=structuredClone(fixture) as Level
    data.scene.camera='perspective'
    if(orbit)data.scene.orbit=orbit
    const before=structuredClone(data)
    validate('Level',data)
    expect(data).toEqual(before)
  }
})

it('CA02 accepts explicit orbit and default fixed centres on the closed boundary',()=>{
  const level=withFrame(structuredClone(fixture) as Level)
  level.scene.framing!.max[1]=.6
  validate('Level',level)
  level.scene.art='art@1'
  level.scene.framing!.max[1]=.4
  validate('Level',level)
  level.scene.orbit={center:[-4,.15,3.5],minZoom:1,maxZoom:1}
  validate('Level',level)
})

it.each<[string,(scene:any)=>void,string]>([
  ['missing camera',s=>delete s.camera,'/camera E_'],
  ['unknown camera',s=>s.camera='panorama','/camera E_ENUM'],
  ['orthographic lens with natural perspective',s=>s.camera='orthographic','/camera E_CONFLICT'],
  ['orthographic lens with mild perspective',s=>{s.camera='orthographic';s.framing.profile='mild@1'},'/camera E_CONFLICT'],
  ['perspective lens with parallel projection',s=>s.framing.profile='parallel@1','/camera E_CONFLICT'],
  ['unknown profile version',s=>s.framing.profile='natural@2','/framing/profile E_ENUM'],
  ['missing profile',s=>delete s.framing.profile,'/framing/profile E_REQUIRED'],
  ['unknown field',s=>s.framing.fov=35,'/framing/fov E_ADDITIONALPROPERTIES'],
  ['null framing',s=>s.framing=null,'/framing E_TYPE'],
  ['missing lower bound',s=>delete s.framing.min,'/framing/min E_REQUIRED'],
  ['missing upper bound',s=>delete s.framing.max,'/framing/max E_REQUIRED'],
  ['missing component',s=>s.framing.min.pop(),'/framing/min E_MINITEMS'],
  ['non-finite',s=>s.framing.min[1]=Number.NEGATIVE_INFINITY,'/framing/min/1 E_'],
  ['NaN',s=>s.framing.max[0]=Number.NaN,'/framing/max/0 E_'],
  ['unsupported magnitude',s=>s.framing.max[2]=10001,'/framing/max/2 E_MAXIMUM'],
  ['reversed',s=>s.framing.max[0]=-5,'/framing/max/0 E_RANGE'],
  ['zero height',s=>s.framing.max[1]=-.5,'/framing/max/1 E_RANGE'],
  ['missing fixed centre',s=>s.framing.max[1]=.5,'/framing/max/1 E_RANGE'],
  ['missing art centre',s=>{s.art='art@1';s.framing.min[1]=.5},'/framing/min/1 E_RANGE'],
  ['missing custom centre',s=>{s.orbit={center:[0,0,2]};s.framing.max[2]=1},'/framing/max/2 E_RANGE'],
  ['minimum above one',s=>s.orbit={minZoom:1.2},'/orbit/minZoom E_RANGE'],
  ['maximum below one',s=>s.orbit={maxZoom:.9},'/orbit/maxZoom E_RANGE']
])('CA02 rejects %s in both author validation and capability lookup',(_,edit,error)=>{
  const data=withFrame(structuredClone(fixture) as Level)
  edit(data.scene)
  expect(()=>validate('Level',data)).toThrow('/scene'+error)
  expect(()=>capabilityReferences(data)).toThrow('/scene'+error)
})

it('CA02 exposes framing on both scene templates without requiring orbit or a new capability family',()=>{
  for(const word of ['自然透视','弱透视','正交','framing']){
    const rows=searchCapabilities('scene',word).results
    expect(rows.map(c=>c.ref).sort()).toEqual(['railway@1','studio@1'])
    for(const entry of rows){
      expect(entry.parameters.framing).toMatchObject({type:'framing',default:null})
      for(const profile of profiles)expect(entry.parameters.framing?.range).toContain(profile)
    }
  }
})
