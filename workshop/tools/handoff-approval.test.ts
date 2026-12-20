import {describe,expect,it} from 'vitest'
import {checkDecision,type Decision} from './handoff-approval'

const request=():Decision=>({
  label:'edition-2',actor:'集成',source:'批准范围示例',base:'a'.repeat(64),previous:null,
  collection:100,defaultKey:'lab@101',members:[{key:'lab@101',proof:'b'.repeat(64),
    classification:'A',reason:'冻结包',negative:['edge'],random:false,limits:{level:100}}]
})
describe('H10 explicit review scope',()=>{
  it('requires independent scope, policy and a non-empty evidence reference',()=>{
    expect(()=>checkDecision(request())).not.toThrow()
    for(const change of [
      {members:[]},{label:'../escape'},{label:'a/b'},{source:' '},{actor:''},{previous:'latest'},
      {defaultKey:'lab@102'},{collection:-1},{collection:NaN},{collection:1.1},{scope:'all'}
    ])expect(()=>checkDecision({...request(),...change})).toThrow(/E_REVIEW/)
  })
  it('does not turn a different class or a partial plan into A',()=>{
    for(const change of [
      {classification:'B'},{classification:'C'},{classification:''},{proof:'b'.repeat(63)},
      {negative:[]},{negative:['edge','edge']},{random:0},{reason:''},{limits:{collection:5}},
      {limits:{installation:-1}},{limits:{extra:1}}
    ]){
      const d=request()
      Object.assign(d.members[0],change)
      expect(()=>checkDecision(d)).toThrow(/E_REVIEW|E_BUDGET/)
    }
  })
  it.each(['lab@101','lab@102','LaB@101'])('refuses two revisions of the same ID (%s)',key=>{
    const d=request()
    d.members.push({...d.members[0],key})
    expect(()=>checkDecision(d)).toThrow(/duplicate/)
  })
})
