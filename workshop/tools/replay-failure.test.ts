import {mkdtempDisposableSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {captureFailure} from './replay-failure'

let tmp:ReturnType<typeof mkdtempDisposableSync>,path:string
beforeEach(()=>{
  tmp=mkdtempDisposableSync(join(tmpdir(),'replay-failure-'))
  path=join(tmp.path,'case-1.first-error.json')
})
afterEach(()=>tmp.remove())

const error={errorCode:'E_OFFSET',firstFailure:'Error: E_OFFSET /steps/1',elapsedMs:560.5,
  observationError:'Error: E_TRACE /draws/received missing or inconsistent raw observation'}
const read=()=>JSON.parse(readFileSync(path,'utf8'))
// JD3Hp1 order: the last draw preceded both receipts. No score can be inferred.
function pending(){
  return {input:[{seq:1,receivedAt:1122.7},{seq:2,receivedAt:1123.9}],
    draws:[{seq:1,received:0,time:1121.5}],timing:[{sampleTick:27}]}
}

it('saves the first error before waiting, then identifies the first actual covering draw',async()=>{
  const trace=pending()
  const first=structuredClone(trace)
  const result=await captureFailure(path,trace,error,async(received,limitMs)=>{
    expect(read()).toEqual({...first,...error})
    expect([received,limitMs]).toEqual([2,250])
    trace.draws.push({seq:2,received:2,time:1140},{seq:3,received:2,time:1157})
    return trace
  })
  expect(result).toMatchObject({status:'appended',received:2,firstDrawSeq:2})
  expect(read()).toEqual({...first,...error})
  await expect(captureFailure(path,trace,error,vi.fn())).rejects.toThrow('EEXIST')
  expect(read()).toEqual({...first,...error})
})

it('does not wait if receipts were already covered at failure',async()=>{
  const trace=pending(),follow=vi.fn()
  trace.draws.push({seq:2,received:2,time:1140})
  expect(await captureFailure(path,trace,error,follow)).toMatchObject({status:'covered',firstDrawSeq:2})
  expect(follow).not.toHaveBeenCalled()
})

it('records a bounded wait timeout separately without altering the first error',async()=>{
  const trace=pending()
  const result=await captureFailure(path,trace,error,async()=>{
    throw Object.assign(Error('timed out'),{name:'TimeoutError'})
  })
  expect(result).toMatchObject({status:'missing',reason:'timeout'})
  expect(result).not.toHaveProperty('firstDrawSeq')
  expect(read()).toEqual({...pending(),...error})
})

it.each([{seq:2,received:1,time:1140},{seq:2,received:2,time:1122}])(
  'never credits a partial or premature draw %o',async draw=>{
    const trace=pending()
    const result=await captureFailure(path,trace,error,async()=>({...trace,draws:[...trace.draws,draw]}))
    expect(result).toMatchObject({status:'missing',reason:'no covering draw'})
    expect(read()).toEqual({...pending(),...error})
  })

it('retains a load error without claiming an input',async()=>{
  const follow=vi.fn()
  const load={errorCode:'E_LOAD',firstFailure:'E_LOAD',elapsedMs:30}
  expect(await captureFailure(path,{},load,follow)).toMatchObject({status:'no-input'})
  expect(follow).not.toHaveBeenCalled()
  expect(read()).toEqual(load)
})
