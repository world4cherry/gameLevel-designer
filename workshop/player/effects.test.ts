import {afterEach,it,expect,vi} from 'vitest'
import {buildEffects,impactTone} from './effects'

afterEach(()=>vi.unstubAllGlobals())

it('filters quiet or unconfigured hits and uses material pairs and bounded speed',()=>{
  expect(impactTone(undefined,undefined,2)).toBeUndefined()
  expect(impactTone('ceramic','paper',.11)).toBeUndefined()
  expect(impactTone('ceramic','wood',1)).toEqual(impactTone('wood','ceramic',1))
  expect(impactTone('ceramic','wood',1)?.hz).not.toBe(impactTone('paper','wood',1)?.hz)
  expect(impactTone('metal','stone',2)?.volume).toBeGreaterThan(impactTone('metal','stone',.3)!.volume)
  expect(impactTone('metal','stone',1e6)?.volume).toBeLessThanOrEqual(.115)
})

it('caps simultaneous impacts and stops all voices on pause, mute and level reset',async()=>{
  const voices:{stop:ReturnType<typeof vi.fn>}[]=[]
  const param={setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()}
  vi.stubGlobal('AudioContext',class{
    currentTime=10
    state='running'
    resume(){return Promise.resolve()}
    createOscillator(){
      const voice={stop:vi.fn(),start:vi.fn(),frequency:param,connect:(g:GainNode)=>g}
      voices.push(voice)
      return voice
    }
    createGain(){return {gain:param,connect:vi.fn()}}
  })
  const button={setAttribute:vi.fn()} as unknown as HTMLButtonElement
  const fx=buildEffects(button,{classList:{add:vi.fn(),remove:vi.fn()},replaceChildren:vi.fn()} as unknown as HTMLElement)
  const hit=()=>fx.impact('wood','ceramic',3)
  const toggle=async()=>{button.onclick!(new Event('click') as PointerEvent);await Promise.resolve()}
  expect(hit()).toBe(false)
  await toggle()
  for(let i=0;i<4;i++)expect(hit()).toBe(true)
  expect(hit()).toBe(false)
  fx.pause()
  expect(hit()).toBe(false)
  expect(voices.every(v=>v.stop.mock.calls.length===2)).toBe(true)
  fx.resume()
  expect(hit()).toBe(true)
  await toggle()
  expect(hit()).toBe(false)
  await toggle()
  expect(hit()).toBe(true)
  fx.reset()
  expect(voices.every(v=>v.stop.mock.calls.length===2)).toBe(true)
})
