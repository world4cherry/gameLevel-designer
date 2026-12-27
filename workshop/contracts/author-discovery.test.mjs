import {expect,it,vi} from 'vitest'
import {assessDesign,findCapabilities,inspectCombination,searchCapabilities} from './author-guide.ts'
import {capabilities,capabilityReferences,validate} from './validate.ts'
import {permitted} from '../tools/author-channel.mjs'
import sample from './examples/level.json'
import registry from './registry.json'

const scenes=['studio@1','railway@1']
const controls=[...scenes,'orbit@1']
const refs=rows=>rows.map(row=>row.ref)
const search=(category,term)=>searchCapabilities(category,term)
it('maps single press terms to object clicks without claiming double taps or new versions',()=>{
  for(const term of ['轻触','单击','点一下','点按','用鼠标点击物体','手指轻点目标','tap']){
    expect(search('behavior',term).results.map(c=>c.ref)).toContain('click@1')
    expect(search('scene',term).results.map(c=>c.ref)).not.toContain('click@1')
  }
  expect(()=>search('behavior','点按@2')).toThrow('E_CAPABILITY')
  for(const term of ['双击','手指长按','double tap'])
    expect(search('behavior',term).results.map(c=>c.ref)).not.toContain('click@1')
})
const goal={id:'a',scope:'data',refs:['studio@1'],requirement:'观察目标',basis:'场景模板',positive:'可见',
  negative:'完全遮挡',measure:'可见范围',feedback:'确认提示'}
const design={task:'核对视野',key:'demo@1',catalog:'本地',budget:'within',permission:'verified',
  challenge:'辨认',controls:'固定视角',recovery:'重置',observation:'四屏边缘',questions:[],goals:[goal]}

it('preserves ordered lists, existing keyword filters and the original empty search semantics',()=>{
  expect(capabilities()).toEqual(registry)
  expect(registry).toHaveLength(29)
  for(const category of ['*',...new Set(registry.map(row=>row.category))]){
    const listed=registry.filter(row=>category==='*'||category===row.category)
    expect(findCapabilities(category)).toEqual(listed)
    for(const term of [undefined,'   ']){
      const report=search(category,term)
      expect(report.results).toMatchObject(listed)
      expect(report.results.every(r=>r.via.join()==='category')).toBe(true)
      expect(report.reason).toContain('未提供有效关键词')
      expect(report.next).toContain('author search scene 取景')
    }
    for(const row of listed){
      const ref=row.id+'@'+row.version
      const exact=search(category,ref)
      expect(exact.results).toMatchObject([{...row,ref,via:['id@version']}])
      expect(exact.related).toEqual([])
    }
  }
  expect(findCapabilities('scene','视角')).toEqual([])
  expect(findCapabilities('*','近大远小')).toEqual([])
  expect(findCapabilities('unknown')).toEqual([])
})

it.each([
  ...['取景','镜头','视角','相机','正交','透视','自然透视','弱透视','framing','camera',
    '平行','旋转视角','zoom','orbit'].map(term=>['scene',term,scenes]),
  ...['视角','旋转视角','相机旋转','转动视角','缩放','转镜'].map(term=>['*',term,controls]),
  ...['透视','相机','镜头','自然透视','近大远小','弱透视','弱透视镜头','正交','平行投影'].map(term=>['*',term,scenes])
])('uses installed entries and traceable sources for %s %s',(category,term,expected)=>{
  const {results,related,fieldHints,next}=search(category,term)
  expect(refs(results).sort()).toEqual([...expected].sort())
  expect(new Set(refs([...results,...related])).size).toBe(results.length+related.length)
  for(const row of [...results,...related]){
    expect(row.via.length).toBeGreaterThan(0)
    expect(registry.some(c=>c.id+'@'+c.version===row.ref&&c.category===row.category)).toBe(true)
    expect(permitted(row.inspect.split(' '))).toBe(true)
  }
  if(category==='scene'&&['视角','旋转视角','zoom','orbit'].includes(term))expect(refs(related)).toContain('orbit@1')
  expect(fieldHints.join()).toMatch(/scene\.camera.*scene\.framing\.profile.*parallel@1.*orthographic.*mild@1.*natural@1.*perspective/)
  expect(next).toContain('author inspect')
})

it('keeps ambiguity and symptom guidance separate from direct recommendations',()=>{
  const desktop=search('scene','桌面')
  expect(desktop.results).toMatchObject([{ref:'studio@1',via:['description']}])
  const turn=search('scene','旋转')
  expect(turn.reason).toMatch(/物体.*相机/)
  expect([...turn.related,...turn.results].map(c=>c.ref)).toContain('orbit@1')
  const physical=search('*','物体旋转')
  expect(physical.fieldHints.join()).toMatch(/physics\.rotations.*physics\.lockRotation/)
  expect(refs(physical.related)).toContain('angle@1')
  expect(refs([...physical.results,...physical.related])).not.toContain('orbit@1')
  for(const term of ['变形','桌面变形','广角','俯视']){
    const report=search('*',term)
    expect(report.results).toEqual([])
    expect(refs(report.related)).toEqual(expect.arrayContaining(scenes))
    expect(report.reason).toMatch(term==='广角'?/没有开放.*fov/:term==='俯视'?/5°–89°/:/模型.*三轴.*画布.*投影.*裁剪/)
  }
})

it('distinguishes empty hits, unknown or omitted category, category names, and other matches',()=>{
  expect(search('*','月面重力井')).toMatchObject({status:'缺失',results:[],related:[],
    reason:expect.stringContaining('未命中'),next:expect.stringMatching(/类别.*关键词.*反馈/)})
  expect(search('view','转镜')).toMatchObject({results:[],reason:expect.stringContaining('未知类别'),
    next:expect.stringContaining('author search "*" 转镜')})
  expect(search('视角').next).toContain('author search "*" 视角')
  expect(search('not-a-category','"; echo BAD').next).not.toContain('echo')
  expect(search('*','scene').next).toContain('author list scene')
  expect(search('rule','点击').next).toContain('author search behavior click@1')
  expect(search('rule','物品分拣').results.map(c=>c.ref)).toContain('countInZone@1')
})

it('suggests only supported commands in each author channel',()=>{
  for(const publicKit of [true,false]){
    vi.stubGlobal('__AUTHOR_KIT__',publicKit)
    try{
      const suggestions=[
        search('scene','视角').next,search('object','搬运').next,search('视角').next,
        search('*','物体旋转').next,search('*','变焦').next,search('*','月面重力井').next,
        inspectCombination(['natural@1','art@1','drag@2','unknown@1']).issues.join('。')
      ]
      for(const text of suggestions){
        const commands=[...text.matchAll(/(node tools\/level\.mjs )?(author (?:inspect|list|search)[^，。]*)/g)]
        expect(commands.length,text).toBeGreaterThan(0)
        for(const [,prefix,command] of commands){
          expect(Boolean(prefix)).toBe(publicKit)
          const args=command.replaceAll('"','').split(' ')
          expect(permitted(args)).toBe(true)
          if(args[1]==='inspect')expect(inspectCombination(args.slice(2)).issues).toEqual([])
          if(args[1]==='search')expect(search(...args.slice(2)).results.length).toBeGreaterThan(0)
        }
      }
    }finally{vi.unstubAllGlobals()}
  }
})

it.each([
  ['parallel@1','scene.framing.profile','orthographic'],['mild@1','scene.framing.profile','perspective'],
  ['natural@1','scene.framing.profile','perspective'],['art@1','scene.art','layout.json']
])('rejects %s as a reference and points to its installed parents, field and constraint',(ref,path,constraint)=>{
  let error
  try{search('scene',ref)}catch(e){error=e}
  const inspect=inspectCombination([ref])
  const plan={...design,goals:[goal,{...goal,id:'b',refs:['studio@1',ref]}]}
  const before=structuredClone(plan)
  const assessed=assessDesign(plan)
  expect(plan).toEqual(before)
  expect(inspect).toMatchObject({closure:[],status:'受限'})
  expect(assessed.proposal).toBe('待核定')
  expect(assessed.issues[0]).toMatch(/\/goals\/1\/refs\/1.*basis/)
  for(const message of [error.message,inspect.issues[0],assessed.issues[0]]){
    for(const part of ['E_CAPABILITY',ref,path,constraint,'字段值',...scenes,'author search scene'])expect(message).toContain(part)
  }
})

it.each(['natural@2','Natural@1','drag@1.0','Drag@1','undefined@1'])('does not fall back for %s',ref=>{
  expect(()=>search('*',ref)).toThrow('E_CAPABILITY')
  expect(inspectCombination([ref])).toMatchObject({closure:[],status:'受限'})
  expect(inspectCombination([ref]).issues.join()).not.toContain('字段值')
  expect(assessDesign({...design,goals:[{...goal,refs:[ref]}]}).proposal).toBe('待核定')
})

it('separates real references, field values and same-object conflicts',()=>{
  expect(()=>search('scene','orbit@1')).toThrow(/类别不匹配.*author search interaction orbit@1/)
  expect(()=>search('interaction','orbit@2')).toThrow(/主版本不匹配.*interaction orbit@1/)
  expect(inspectCombination(['orbit@1']).constraints.join()).toMatch(/scene\.orbit.*对象/)
  expect(inspectCombination(['impact@1']).constraints.join()).toMatch(/physics\.material.*不能填入 onWin/)
  expect(inspectCombination(['snap@1']).closure).toEqual(['snap@1','drag@1','pointer@1'])
  expect(inspectCombination(['click@1','drag@1']).issues.join()).toContain('E_CONFLICT')
  const level=structuredClone(sample)
  level.scene.orbit={}
  level.objects[0].physics.material='wood'
  level.objects.push({...structuredClone(level.objects[0]),id:'test',behaviors:[{type:'click',action:'toggle'}]})
  const actual=capabilityReferences(level)
  for(const [ref,path] of [['studio@1','/scene/template'],['railway@1','/scene/template'],['orbit@1','/scene/orbit'],
    ['impact@1','/objects/0/physics/material'],['click@1','/objects/1/behaviors/0/type']])
    expect(actual.find(r=>r.ref===ref).paths).toContain(path)
  for(const profile of ['parallel@1','mild@1','natural@1']){
    level.scene.camera=profile==='parallel@1'?'orthographic':'perspective'
    level.scene.framing={profile,min:[-2,-2,-2],max:[2,2,2]}
    validate('Level',level)
    expect(capabilityReferences(level)).toEqual(actual)
  }
  level.objects[0].behaviors.push(level.objects[1].behaviors[0])
  expect(()=>validate('Level',level)).toThrow('/objects/0/behaviors/1/type E_CONFLICT')
})

it('preserves proposal precedence, checks declarations and points to the invalid list item',()=>{
  expect(assessDesign({...design,goals:[{...goal,refs:['click@1','drag@1']}]})).toMatchObject({proposal:'A',issues:[]})
  const unresolved={...design,questions:['待确认'],budget:'unknown'}
  const extension={...goal,id:'b',scope:'extension'}
  const core={...goal,id:'c',scope:'core'}
  expect(assessDesign({...unresolved,goals:[extension]}).proposal).toBe('B')
  expect(assessDesign({...unresolved,goals:[core,extension]}).proposal).toBe('C')
  for(const patch of [{budget:undefined},{permission:undefined},{goals:[{...goal,refs:[]}]}])
    expect(assessDesign({...design,...patch}).proposal).toBe('待核定')
  expect(()=>assessDesign({...design,goals:[{...goal,refs:['studio@1',null]}]})).toThrow('/goals/0/refs/1 E_DESIGN')
  expect(()=>assessDesign({...design,questions:[false]})).toThrow('/questions/0 E_DESIGN')
  expect(()=>assessDesign({...design,permission:true})).toThrow('/permission E_DESIGN')
})
