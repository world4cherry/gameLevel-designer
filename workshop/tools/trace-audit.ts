import {isDeepStrictEqual} from 'node:util'
import {createHash} from 'node:crypto'
import {inflateSync} from 'node:zlib'
import {verifyObservation} from './observe-r10'
import {checkInput} from './input-proof'
import {assess,requireInteraction,type Trial} from './replay-core'
import type {Level} from '../engine/types'

// Playwright emits 8-bit RGB/RGBA non-interlaced PNGs. A signature alone is
// insufficient: require the complete pixel rows and a terminal IEND chunk.
export function checkCapture(bytes:Buffer){
  const fail=()=>{throw Error('核验失败，截图残缺')}
  if(!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||
    bytes.length<45||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR')fail()
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20)
  if(!width||!height||width*height>16000000||bytes[24]!==8||![2,6].includes(bytes[25])||bytes[28])fail()
  const parts:Buffer[]=[]
  for(let i=33;i+12<=bytes.length;){
    const n=bytes.readUInt32BE(i),tag=bytes.toString('ascii',i+4,i+8)
    if(tag==='IDAT')parts.push(bytes.subarray(i+8,i+8+n))
    i+=n+12
    if(tag==='IEND'&&!n&&i===bytes.length&&parts.length){
      const size=height*(1+width*(bytes[25]===6?4:3))
      if(inflateSync(Buffer.concat(parts),{maxOutputLength:size}).length===size)return
    }
  }
  fail()
}
export function checkPress(state:any,mode:string,offset:number,steps:{type:string,target?:string}[]){
  const expected=steps.flatMap((s,i)=>s.type==='down'||s.type==='click'?[{i,target:s.target}]:[])
  const down=state.input.filter((e:any)=>e.type==='pointerdown')
  const sent=state.dispatch.filter((e:any)=>e.type==='down')
  if(down.length!==expected.length||sent.length!==down.length||offset&&!down.length)
    throw Error('核验失败，按下次数不符')
  for(const [idx,{target,i}] of expected.entries()){
    const e=down[idx],s=sent[idx]
    if(e.pointerType!==mode||s.step!==i||target!==s.target||target&&(!e.visible||e.hitId!==target))
      throw Error('核验失败，实收输入不符')
    if(idx===0&&offset&&(!target||!e.center||Math.fround(e.center[0]+offset)!==Math.fround(e.x)||
      Math.fround(e.center[1])!==Math.fround(e.y)))throw Error('核验失败，实收偏移不符')
  }
}
export function checkObservation(state:any,level:Level,mode:string,offset:number,
  steps:{type:string,target?:string}[],png:Buffer,passed:boolean,
  proof?:{report:any,trial:Trial,viewport:string,legacy?:boolean,seen?:Set<string>}){
  checkCapture(png)
  // Preserve genuine interrupted runs as failures. Only complete observations
  // can contribute a pass, even when summary and index both claim success.
  if(!passed)return
  if(!Array.isArray(state.dispatch))throw Error('核验失败，缺少派发记录')
  try{verifyObservation(state,level)}catch{throw Error('核验失败，缺少原始观测量或时序不符')}
  if(!proof||!isDeepStrictEqual(steps,proof.trial.steps))throw Error('核验失败，缺少用例或逐局报告')
  const {report,trial,viewport,legacy,seen}=proof
  if(!isDeepStrictEqual(state.dispatch,report.input)||!isDeepStrictEqual(state.input,report.actual.samples))
    throw Error('核验失败，逐局报告与派发、实收轨迹不符')
  checkPress(state,mode,offset,steps)
  const [width,height]=viewport.split('x').map(Number)
  if(!report.device.endsWith(' '+viewport+' '+mode)||png.readUInt32BE(16)!==width||png.readUInt32BE(20)!==height||
    report.levelId!==level.id||report.revision!==level.revision||report.seed!==level.seed||
    report.actual.observedSeed!==level.seed||report.caseId!==trial.id||report.actual.kind!==trial.kind||
    report.result!=='通过'||report.errorCode!==null||!isDeepStrictEqual(report.failures,[])||
    !isDeepStrictEqual(state.errors,[])||state.failureCapture||!Number.isFinite(report.elapsedMs)||report.actual.actionMs>report.elapsedMs||
    !isDeepStrictEqual(report.expected,{...trial.expected,observeMs:trial.observeMs,timeoutMs:trial.timeoutMs}))
    throw Error('核验失败，设备、身份、窗口或用例预期不符')
  try{
    checkInput(state,mode,offset,trial,report.actual.actionMs,{width,height},legacy)
    const {actual,failures}=assess(state.frames,trial.expected)
    if(failures.length||Object.entries({...actual,raw:{...actual.raw}}).some(([k,v])=>!isDeepStrictEqual(v,report.actual[k])))
      throw Error('原始量或结算次数不符')
    if(trial.kind==='solution')requireInteraction(state.frames,state.input,actual.firstSettlementTick)
    if(seen){
      const hash=createHash('sha256').update(JSON.stringify([state.frames,state.draws,state.input])).digest('hex')
      if(seen.has(hash))throw Error('重复轨迹')
      seen.add(hash)
    }
  }catch(error){throw Error('核验失败，'+String(error))}
}
