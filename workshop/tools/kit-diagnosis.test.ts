import {expect,it} from 'vitest'
import {alignPresses,classify} from './kit-diagnosis'

it('separates failures and owner handoffs without overriding the original error',()=>{
  expect(classify('E_REF /assets')).toBe('config')
  expect(classify('E_HIT /steps/1')).toBe('physics')
  expect(classify('E_TIMEOUT /timeoutMs','solution')).toBe('solution')
  expect(classify('E_ASSERT','author')).toBe('gameplay')
  expect(classify('E_OFFSET /steps/0','solution')).toBe('replay')
  expect(classify('E_TRACE /steps/0/offset')).toBe('replay')
  expect(classify('E_ENGINE')).toBe('engine')
  expect(classify('E_BUDGET')).toBe('budget')
  expect(classify('browserType.launch failed')).toBe('environment')
})

it('retains a correct hit with a wrong event-time offset as a failure, including missing draws',()=>{
  const trace={timing:[{step:0,sample:{seq:3,tick:10,center:[100,200]},offset:4}],
    dispatch:[{type:'down',step:0,target:'orb',x:104,y:200}],
    input:[{seq:1,type:'pointerdown',hitId:'orb',x:104,y:200,center:[101,200],tick:11}],
    draws:[{seq:3,tick:10,received:0},{seq:4,tick:11,received:0},{seq:5,tick:13,received:1}],
    frames:[{tick:11},{tick:12},{tick:13}]}
  expect(alignPresses(trace)).toEqual([{sample:trace.timing[0].sample,sent:trace.dispatch[0],
    received:trace.input[0],physicsTick:12,drawSeq:5,drawTick:13,offset:'偏移失败'}])
  expect(alignPresses({...trace,draws:[]})[0]).toMatchObject({offset:'偏移失败',drawSeq:null})
  expect(alignPresses({...trace,input:[]})[0]).toMatchObject({received:null,offset:'未知',drawSeq:null,physicsTick:null})
})
