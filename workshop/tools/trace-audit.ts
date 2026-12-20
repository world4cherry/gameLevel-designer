import {isDeepStrictEqual} from 'node:util'
import {inflateSync} from 'node:zlib'
import {verifyObservation} from './observe-r10'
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
  steps:{type:string,target?:string}[],png:Buffer,passed:boolean,report?:any){
  checkCapture(png)
  // Preserve genuine interrupted runs as failures. Only complete observations
  // can contribute a pass, even when summary and index both claim success.
  if(!passed)return
  if(!Array.isArray(state.dispatch))throw Error('核验失败，缺少派发记录')
  try{verifyObservation(state,level)}catch{throw Error('核验失败，缺少原始观测量或时序不符')}
  if(report&&(!isDeepStrictEqual(state.dispatch,report.input)||!isDeepStrictEqual(state.input,report.actual.samples)))
    throw Error('核验失败，逐局报告与派发、实收轨迹不符')
  checkPress(state,mode,offset,steps)
}
