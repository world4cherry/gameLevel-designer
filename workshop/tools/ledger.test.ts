import {describe,it,expect} from 'vitest'
import {summarize,type Task} from './ledger'

const base:Task={id:'lab',task:'demo',author:'exercise',received:'2026-12-20T09:00:00+08:00',
  category:'A',reused:['studio@1'],added:[],events:[]}
function fixture():Task[]{
  return [{...base,events:[
    {attempt:'d',type:'draft',at:'2026-12-20T09:01:00+08:00',exit:0},
    {attempt:'f1',type:'full',at:'2026-12-20T09:02:00+08:00',exit:1},
    {attempt:'p',type:'partial',at:'2026-12-20T09:03:00+08:00',exit:0},
    {attempt:'f2',type:'full',at:'2026-12-20T09:04:00+08:00',exit:0},
    {attempt:'s',type:'submit',at:'2026-12-20T01:06:00Z'},
    {attempt:'r',type:'return',reason:'封面不清晰',at:'2026-12-20T01:07:00Z'},
    {attempt:'i',type:'intervention',reason:'人工改参数',rescue:true,at:'2026-12-20T01:08:00Z'},
    {attempt:'f3',type:'full',at:'2026-12-20T01:09:00Z',exit:0},
    {attempt:'s2',type:'submit',at:'2026-12-20T01:10:00Z'},
    {attempt:'a',type:'accept',at:'2026-12-20T01:11:00Z'}]},
    {...base,id:'gallery',category:'B',events:[
      {attempt:'f',type:'full',at:'2026-12-20T01:05:00Z',exit:0},
      {attempt:'s',type:'submit',at:'2026-12-20T01:10:00Z'}]},
    {...base,id:'interaction',category:undefined}]
}
describe('E09 按关时间线',()=>{
  it('保留首败与退回，成本未知和未评项不算零',()=>{
    const result=summarize(fixture())
    expect(result).toMatchObject({firstCheck:{assigned:3,evaluated:2,pending:1,rate:.5},
      pureData:{evaluated:2,rate:.5},firstReview:{evaluated:1,pending:2,rate:0},rescues:['lab'],
      elapsed:{submitted:2,pending:1,medianMs:480000},interventions:1})
    expect(result.rows[0]).toMatchObject({rounds:1,model:'未知',assets:'未知',tokens:'未知',firstReview:false})
    expect(summarize([base]).firstCheck.rate).toBeNull()
  })
  it('局部通过不能替代完整复测',()=>{
    const items=fixture()
    items[0].events.splice(3,1)
    expect(()=>summarize(items)).toThrow(/E_FULL/)
  })
  it.each(['2026-02-30T09:00:00+08:00','2100-02-29T01:00:00Z','2026-04-31T00:00:00-04:00',
    '2026-12-20T24:00:00Z','2026-12-20Z'])('拒绝无效日期或时间 %s',received=>{
    expect(()=>summarize([{...base,received}])).toThrow(/E_TIME/)
    expect(()=>summarize([{...base,events:[{type:'draft',at:received,attempt:'d',exit:0}]}])).toThrow(/E_TIME/)
  })
  it.each([1.25,-1,Number.MAX_SAFE_INTEGER+1])('拒绝无效 token 计数 %s',tokens=>{
    expect(()=>summarize([{...base,costs:{tokens}}])).toThrow(/E_COST/)
  })
  it('保留跨时区闰日、毫秒、零 token 和小数费用',()=>{
    const costs={tokens:0,model:0.1,assets:0.25,currency:'CNY'}
    const result=summarize([{...base,costs,received:'2028-02-29T23:59:59.999-04:00',events:[
      {attempt:'f',type:'full',at:'2028-03-01T04:00:00Z',exit:0},
      {attempt:'s',type:'submit',at:'2028-03-01T12:00:00+08:00'}]}])
    expect(result.rows[0]).toMatchObject({...costs,wallMs:1})
  })
  it('拒绝重复、缺时区、倒序、缺费用依据',()=>{
    expect(()=>summarize([base,base])).toThrow(/E_DUPLICATE/)
    expect(()=>summarize([{...base,received:'2026-12-20'}])).toThrow(/E_TIME/)
    const items=fixture()
    items[0].events.reverse()
    expect(()=>summarize(items)).toThrow()
    expect(()=>summarize([{...base,costs:{model:1}}])).toThrow(/E_COST/)
  })
})
