import {expect,it} from 'vitest'
import {RuleEngine} from '../capabilities/rules'
import type {Condition,Level,RuleObject} from '../engine/types'
import {blockers,diagnostics} from './diagnostics'

function scenario(winCondition:Condition){
  const level={id:'sample',revision:2,winCondition,
    objects:['box','book'].map(id=>({id,tags:['stuff']}))} as Level
  const state:RuleObject[]=level.objects.map(({id})=>({id,
    position:[0,0,0],rotation:[0,0,0],velocity:[0,0,0],angularVelocity:[0,0,0],
    enabled:true,alive:true,dragging:false,resetting:false,on:false,locked:false,zones:[]}))
  const rules=new RuleEngine(level)
  function inspect(){
    rules.step(state)
    return blockers(level,rules.detail,state)
  }
  return {level,state,inspect}
}
const on:Condition={type:'compare',target:'box',property:'on',op:'==',value:true}

it('A08 reports the relevant branch under HOLD, ALL, ANY and NOT',()=>{
  const {state,inspect}=scenario({type:'hold',seconds:.5,child:{type:'all',children:[
    {type:'any',children:[on,{type:'not',child:on}]},
    {type:'angle',target:'book',value:90,tolerance:10,axis:'y'}
  ]}})
  expect(inspect()).toMatchObject([{type:'angle',path:'/winCondition/child/children/1',
    ids:['book'],actual:90,expected:10,axis:'y',targetDegrees:90}])
  state[1].rotation=[0,90,0]
  expect(inspect()).toMatchObject([{type:'hold',actual:1,expected:30}])
  for(let i=0;i<28;i++)inspect()
  expect(inspect()).toEqual([])
})
it('A08 exposes a failed negation without accusing its successful child',()=>{
  const {state,inspect}=scenario({type:'not',child:on})
  state[0].on=true
  expect(inspect()).toMatchObject([{type:'not',path:'/winCondition',actual:true,expected:false,ids:['box'],negated:on}])
})
it('A08 preserves the original condition path under a release guard',()=>{
  const {state,inspect}=scenario({type:'countInZone',tag:'stuff',zone:'track',op:'==',value:0})
  state[0].zones=['track']
  state[1].dragging=true
  expect(inspect()).toMatchObject([{type:'release',ids:['book']},
    {type:'countInZone',path:'/winCondition',zone:'track',actual:1,countedIds:['box'],ids:['box','book']}])
  state[0].enabled=false
  expect(inspect()).toMatchObject([{type:'invalid',ids:['box']}])
})
it('A08 measures bounded rAF intervals, separating pause and physics clocks',()=>{
  const {level,state}=scenario(on)
  const d=diagnostics(level,500)
  expect(d.read(null,state)).toMatchObject({evaluated:false,performance:{p95Ms:null,readyMs:null,meanFps:null}})
  d.frame(600,0)
  d.frame(610,1)
  d.pause()
  d.frame(2610,0)
  d.frame(2640,2)
  expect(d.read(null,state,550).performance).toMatchObject({
    intervalsMs:[10,30],stepsPerFrame:[1,2],readyMs:50,p95Ms:30,meanFps:50})
  for(let i=1;i<=140;i++)d.frame(2640+i*20,1)
  const last=d.read(null,state).performance
  expect(last.intervalsMs).toHaveLength(120)
  expect(last.stepsPerFrame).toHaveLength(120)
  expect(last.p95Ms).toBe(20)
})
