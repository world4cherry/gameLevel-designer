import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {capabilityReferences,findCapabilities,inspectCombination,searchAssets,searchCapabilities} from './author'
import {assessDesign} from './author-guide'

const query=(term:string)=>searchCapabilities('*',term).results
const hit=(term:string,ref:string)=>query(term).find(c=>c.ref===ref)!

it.each([
  ['书本','book@1'],['点击','click@1'],['拖拽','drag@1'],['支撑','stack@1'],['搬运','drag@1'],
  ['积木','box@1'],['堆叠','stack@1'],['对齐','row@1'],['升空飞船',''],['归类','countInZone@1']
])('explains the evidence for %s', (term,ref)=>{
  if(!ref){expect(query(term)).toEqual([]);return}
  expect(hit(term,ref).via.length).toBeGreaterThan(0)
  expect(hit(term,ref)).toMatchObject({installation:'已装配',status:'需验证'})
})

it('covers each installed entry including aliases and exact majors without granting new ones',()=>{
  const assembled=findCapabilities()
  expect(new Set(assembled.map(c=>c.category)).size).toBe(7)
  for(const row of assembled){
    const ref=row.id+'@'+row.version
    const result=searchCapabilities(row.category,ref)
    expect(result.results).toHaveLength(1)
    expect(result.results[0]).toMatchObject({...row,via:['id@version']})
  }
  expect(()=>findCapabilities('behavior','drag@2')).toThrow('behavior drag@1')
  expect(()=>findCapabilities('*','drag@1.0')).toThrow('E_CAPABILITY')
  expect(()=>findCapabilities('rule','click@1')).toThrow('E_CAPABILITY')
  expect(searchCapabilities('object','搬运')).toMatchObject({status:'缺失',results:[],next:expect.stringContaining('类别')})
})

it('looks up parameters and the constraints behind composition terms',()=>{
  for(const term of ['开关','关灯','toggle']){
    const row=hit(term,'click@1')
    expect(row.states).toContain('on')
    expect(row.constraints).toMatch(/action=toggle.*on.*画面/)
  }
  expect(hit('toggle','click@1').via).toContain('parameters.action.range')
  expect(hit('lastSpeed','wander@1')).toMatchObject({
    via:['parameters.lastSpeed'],parameters:{lastSpeed:{type:'number',unit:'m/s',range:expect.stringContaining('[0.001,100]')}},
    constraints:expect.stringContaining('eliminate')
  })
  expect(hit('搬运','drag@1').constraints).toContain('gesture=pushLift')
  expect(hit('积木','box@1').constraints).toContain('stack@1')
  expect(hit('对齐','row@1').constraints).toContain('世界 X')
  expect(hit('垃圾分类','countInZone@1').constraints).toMatch(/相交.*标签.*归属/)
  expect(hit('垃圾分类','allReleased@1').constraints).toContain('松手')
})

it('reports uninstalled, descriptor-only and conflicting combinations',()=>{
  expect(inspectCombination(['snap@1']).closure).toEqual(['snap@1','drag@1','pointer@1'])
  expect(inspectCombination(['snap@1','click@1']).issues.join()).toContain('E_CONFLICT')
  expect(inspectCombination(['custom@1'],['custom@1']).issues.join()).toContain('仅登记')
  expect(inspectCombination(['click@3']).issues.join()).toContain('click@1')
  expect(inspectCombination(['missing@1']).status).toBe('受限')
})

it('keeps assets separate and excludes missing license and proof',()=>{
  const rows=JSON.parse(readFileSync('../art-review/catalog/assets.json','utf8')).assets
  const first=rows[0]
  const report=searchAssets([first,{...first,license:''},{...first,proof:''}],first.id)
  expect(report.restricted).toBe(2)
  expect(report.results).toHaveLength(1)
  expect(report.results[0]).toMatchObject({source:first.source,license:first.license,center:first.center,size:first.size})
  expect(query(first.id.split('@')[0])).toHaveLength(0)
})

const design={
  task:'历史指令复盘',key:'L01@6',catalog:'当前装配表',budget:'within',permission:'verified',
  challenge:'区分推动和拿起，横排容差越宽越容易误判',controls:'鼠标和单指按住，短移推动，长按拿起',
  recovery:'重新摆放，保持中断清零，可重置',observation:'无人提示时能否理解书本横排不限定顺序',questions:[],
  goals:[
    ['横排','三本书横排对齐，顺序不限',['drag','row'],'换序整齐','错行','X 顺序、Z 差及姿态','移开回退'],
    ['笔','蜡笔按色入筒',['drag','snap','at','angle'],'两支入筒','倾斜在筒外','位置和角度','重新拿起'],
    ['杯','杯放垫',['drag','snap','at','angle'],'直立到位','杯未放下','中心和倾角','重新放置'],
    ['释放','长按拿起',['hold','all','targetsValid','allReleased','still'],'释放后稳定','手托','速度与保持时长','计时重启']
  ].map(([id,requirement,refs,positive,negative,measure,feedback])=>({
    id,requirement,refs:(refs as string[]).map(s=>s+'@1'),scope:'data',basis:'复核第六修订的原始引用',positive,negative,measure,feedback
  }))
}
it('traces every historical goal to the actual task and capability references',()=>{
  const level=JSON.parse(readFileSync('../production/levels/L01/6/level.json','utf8'))
  const actual=capabilityReferences(level).map(r=>r.ref)
  for(const goal of design.goals){
    expect(level.scene.task).toContain(goal.requirement)
    expect(actual).toEqual(expect.arrayContaining(goal.refs))
  }
  expect(assessDesign(design)).toMatchObject({proposal:'A',issues:[]})
})
it('distinguishes extension review, core work and unresolved issues without approving production',()=>{
  const goal=design.goals[0]
  const plan=(scope:string)=>({...design,goals:[{...goal,scope}]})
  expect(assessDesign(plan('extension')).proposal).toBe('B')
  expect(assessDesign(plan('core')).proposal).toBe('C')
  for(const patch of [{questions:['目标冲突']},{permission:'missing'},{budget:'over'},{goals:[{...goal,refs:['missing@1']}]}]){
    expect(assessDesign({...design,...patch}).proposal).toBe('待核定')
  }
  expect(()=>assessDesign({...design,goals:[{...goal,negative:''}]})).toThrow('/negative')
  expect(()=>assessDesign({...design,goals:[goal,goal]})).toThrow('/id')
})
