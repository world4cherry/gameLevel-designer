import {describe, expect, it} from 'vitest'
import type {Condition, Level, RuleObject, Comparison} from '../engine/types'
import {RuleEngine, matches} from './rules'
import sample from '../contracts/examples/level.json'

const level = sample as Level
const engine = (winCondition:Condition) => new RuleEngine({...level, winCondition})
const object = (updates:Partial<RuleObject> = {}):RuleObject => ({
  id:'rock1',position:[0,0,0],rotation:[0,0,0],velocity:[0,0,0],angularVelocity:[0,0,0],
  enabled:true,dragging:false,resetting:false,alive:true,on:false,locked:false,zones:[],...updates
})
const still:Condition = {type:'still',tag:'obstacle'}
const switched:Condition = {type:'compare',target:'rock1',property:'on',op:'==',value:true}
const hold:Condition = {type:'hold',seconds:0.5,child:still}

describe('A06 numeric and state predicates',()=>{
  const cases:[Comparison,number|boolean,boolean][] = [
    [{op:'==',value:false},false,true], [{op:'!=',value:true},false,true],
    [{op:'<',value:3},3,false], [{op:'<=',value:3},3,true],
    [{op:'>',value:3},4,true], [{op:'>=',value:3},3,true],
    [{op:'between',value:[2,4]},2,true], [{op:'between',value:[2,4]},4,true],
    [{op:'between',value:[2,4]},4.01,false],
    [{op:'approx',value:1,tolerance:.125},1.125,true], [{op:'approx',value:1,tolerance:.125},.87,false]
  ]
  it.each(cases)('evaluates %j for %j', (rule,actual,expected) => expect(matches(actual,rule)).toBe(expected))
  it('handles inclusive decimal differences without weakening exact or tiny tolerances',()=>{
    expect(matches(2.56,{op:'approx',value:2.5,tolerance:.06})).toBe(true)
    expect(matches(2.56+1e-10,{op:'approx',value:2.5,tolerance:.06})).toBe(false)
    expect(matches(Number.EPSILON,{op:'approx',value:0,tolerance:0})).toBe(false)
    expect(matches(2e-18,{op:'approx',value:0,tolerance:1e-18})).toBe(false)
  })
  it('counts all 30 steps at both velocity limits and rejects either excess',()=>{
    const edge=object({velocity:[.02688,0,.04216],angularVelocity:[.05376,0,.08432]})
    for(const key of ['velocity','angularVelocity'] as const){
      const high=structuredClone(edge)
      high[key][0]+=1e-10
      const e=engine(hold)
      for(let i=0;i<29;i++)expect(e.step([edge])).toBe(0)
      expect(e.elapsed).toBe(29)
      expect(e.step([high])).toBe(0)
      expect(e.elapsed).toBe(0)
      for(let i=1;i<=31;i++)expect(e.step([edge])).toBe(Number(i===30))
    }
    expect(engine({...still,linear:0}).step([object({velocity:[1e-18,0,0]})])).toBe(0)
  })
  it('measures shortest angle including wrap, exact boundary and near miss',()=>{
    const rule:Condition={type:'angle',target:'rock1',axis:'y',value:1,tolerance:10}
    const e=engine(rule)
    expect(e.step([object({rotation:[0,11.1,0]})])).toBe(0)
    expect(e.detail).toMatchObject({ok:false,expected:10,reason:expect.any(String)})
    expect(e.step([object({rotation:[0,11,0]})])).toBe(1)
    const wrap=engine(rule)
    wrap.step([object({rotation:[0,359,0]})])
    expect(wrap.detail?.actual).toBe(2)
  })
  it('uses anchor distance and both velocity thresholds, not overlap',()=>{
    const e=engine({type:'all',children:[still,{type:'at',target:'rock1',position:[0,0,0],tolerance:.5}]})
    expect(e.step([object({position:[.4,.4,0]})])).toBe(0)
    expect(e.step([object({angularVelocity:[.101,0,0]})])).toBe(0)
    expect(e.step([object({velocity:[.051,0,0]})])).toBe(0)
    expect(e.step([object({velocity:[.05,0,0],angularVelocity:[.1,0,0],position:[.5,0,0]})])).toBe(1)
  })
  it('counts repeated hits on a zone once per original object',()=>{
    const e=engine({type:'countInZone',tag:'obstacle',zone:'track',op:'==',value:1})
    expect(e.step([object({zones:['track','track']})])).toBe(1)
  })
  it('never counts a disabled live target as eliminated',()=>{
    const e=engine({type:'eliminated',tag:'obstacle',op:'==',value:1})
    expect(e.step([object({enabled:false})])).toBe(0)
    expect(e.step([object({enabled:false,alive:false})])).toBe(1)
    expect(e.step([object({enabled:false,alive:false})])).toBe(0)
  })
})

describe('A06 fixed-step clocks',()=>{
  it.each<[string,RuleObject[]]>([
    ['missing',[]],['invalid',[object({enabled:false})]],['non-finite',[object({rotation:[0,NaN,0]})]],
    ['outside fixed target',[object({position:[100,1,0]})]],
    ['resetting',[object({resetting:true})]],['held',[object({dragging:true})]],['inside',[object({zones:['track']})]]
  ])('clears the complete hold on %s',(_,bad)=>{
    const e=new RuleEngine(level)
    for(let i=1;i<=29;i++) expect(e.step([object()])).toBe(0)
    expect(e.elapsed).toBe(29)
    expect(e.step(bad)).toBe(0)
    expect(e.elapsed).toBe(0)
    for(let i=1;i<=29;i++) expect(e.step([object()])).toBe(0)
    expect(e.step([object()])).toBe(1)
    expect(e.step([object()])).toBe(0)
    expect(e.events).toBe(1)
  })
  it('counts siblings independently, including branches after a failed ALL child',()=>{
    const e=engine({type:'all',children:[{type:'any',children:[switched,{type:'not',child:still}]},hold]})
    for(let i=1;i<=29;i++) expect(e.step([object()])).toBe(0)
    expect(e.detail?.children?.[1]).toMatchObject({actual:29,expected:30})
    expect(e.step([object({on:true})])).toBe(1)
  })
  it('does not charge an anchor hold while dragging or skip a fractional tick',()=>{
    const e=engine({type:'hold',seconds:.501,child:still})
    for(let i=0;i<60;i++) e.step([object({dragging:true})])
    expect(e.elapsed).toBe(0)
    for(let i=0;i<30;i++) expect(e.step([object()])).toBe(0)
    expect(e.step([object()])).toBe(1)
  })
  it('does not allow NOT to mask a missing body',()=>{
    const e=engine({type:'not',child:switched})
    expect(e.step([])).toBe(0)
    expect(e.detail?.type).toBe('invalid')
  })
  it('resets only affected timers when a switch is flipped twice between physics ticks',()=>{
    const e=engine({type:'all',children:[hold,{type:'hold',seconds:.5,child:switched}]})
    for(let i=0;i<29;i++) e.step([object({on:true})])
    e.recheck([object()])
    e.recheck([object({on:true})])
    expect(e.detail?.children?.map(c=>c.actual)).toEqual([29,0])
    expect(e.step([object({on:true})])).toBe(0)
    expect(e.detail?.children?.map(c=>c.actual)).toEqual([30,1])
  })
})

describe('nested predicates and invalid states',()=>{
  it('rejects an empty group or missing target before any branch can win',()=>{
    expect(()=>engine({type:'all',children:[]})).toThrow(/条件组/)
    expect(()=>engine({type:'not',child:{type:'still',tag:'absent'}})).toThrow(/absent/)
    expect(()=>engine({type:'any',children:[still,{type:'angle',axis:'x',target:'lost',value:0,tolerance:1}]})).toThrow(/lost/)
  })

  it.each<[string,RuleObject[]]>([
    ['outside',[object({position:[4.01,0,0]})]],
    ['invalid vector',[object({velocity:[NaN,0,0]})]],
    ['duplicate',[object(),object()]],
    ['reset',[object({resetting:true})]],
    ['disabled',[object({enabled:false})]]
  ])('blocks NOT and ANY on %s even if a sibling is true',(_,bad)=>{
    const e=engine({type:'hold',seconds:.05,child:{type:'any',children:[{type:'not',child:switched},still]}})
    e.step([object()])
    e.step([object()])
    expect(e.step(bad)).toBe(0)
    expect(e.detail?.type).toBe('invalid')
    expect(e.elapsed).toBe(0)
    for(let i=1;i<=3;i++) expect(e.step([object()])).toBe(Number(i===3))
  })

  it('resets a nested hold after the inner predicate breaks and emits once after 5 valid steps',()=>{
    const e=engine({type:'hold',seconds:.05,child:{type:'all',children:[
      {type:'not',child:{type:'not',child:switched}},{type:'hold',seconds:.05,child:still}
    ]}})
    const good=[object({on:true})]
    for(let i=0;i<4;i++) expect(e.step(good)).toBe(0)
    expect(e.elapsed).toBe(2)
    e.step([object({on:true,velocity:[0,.1,0]})])
    expect(e.elapsed).toBe(0)
    for(let i=1;i<=5;i++) expect(e.step(good)).toBe(Number(i===5))
    e.recheck([object({on:false})])
    e.interrupt()
    expect(e.step(good)).toBe(0)
    expect(e.events).toBe(1)
    expect(e.elapsed).toBe(3)
  })

  it('uses simulation time, including 4.15 s exactly and its fractional successor',()=>{
    for(const [seconds,ticks] of [[4.15,249],[4.150001,250]]) {
      const e=engine({type:'hold',seconds,child:still})
      for(let i=0;i<ticks-1;i++) expect(e.step([object()])).toBe(0)
      for(let i=0;i<120;i++) e.recheck([object()])
      expect(e.elapsed).toBe(ticks-1)
      expect(e.events).toBe(0)
      expect(e.step([object()])).toBe(1)
    }
  })
})
