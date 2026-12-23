import {isDeepStrictEqual as same} from 'node:util'
import {diagnoseInput} from '../../tools/input-diagnosis'
import {assess,type Trial} from '../../tools/replay-core'
import type {Report} from '../shared/types'
import {json} from './manifest'

// Ephemeral, keyed by the exact case object from readRun. Nothing is added to
// the v1 report, decision digest or export. A JSON/QA import cannot set this.
type Case=NonNullable<Report['cases']>[number]
const short=new WeakSet<Case>()
export const shortWindow=(row:Case)=>short.has(row)

export function recordShortWindow(row:Case,trial:Trial,data:any,bytes:Buffer){
  try{
    if(row.result!=='失败'||data.result!=='失败'||data.errorCode!=='E_TIMEOUT'||
      trial.kind!=='author'||trial.observeMs<=0||trial.expected.settlements!==0||
      data.actual.kind!=='author'||data.actual.settlements!==0||data.caseId!==trial.id||
      !same(data.expected,{...trial.expected,observeMs:trial.observeMs,timeoutMs:trial.timeoutMs}))return
    const trace=json(bytes)
    if(trace.raw.id!==data.levelId||trace.raw.revision!==data.revision||trace.seed!==row.seed||
      trace.seed!==data.actual.observedSeed||trace.tick!==data.actual.tick||
      !Array.isArray(trace.input)||trace.raw.received!==trace.input.length||
      !same(trace.input,data.actual.samples)||!Array.isArray(trace.dispatch)||!same(trace.dispatch,data.input)||
      !trace.frames.every((f:any)=>f.objects?.length>0)||trace.frames.at(-1).tick!==trace.tick||
      !/^Error: E_TIMEOUT \/(observeMs|steps\/\d+|timeoutMs)\b/.test(data.failures[0]))return
    if(assess(trace.frames,trial.expected).actual.settlements!==0)return
    const [width,height]=row.viewport!.split('x').map(Number)
    const result=diagnoseInput(trace,trial,{width,height},data.failures[0])
    const allowed=(reason:string)=>['timeout','incomplete-window'].includes(reason)
    if(result.window.complete||!same(result.window,trace.diagnosis.window)||
      result.issues.some(issue=>!allowed(issue.reason))||
      data.actual.firstInputError&&!allowed(data.actual.firstInputError.reason))return
    const tail=trace.timeline[trial.steps.length]
    const shortMs=(ms:number|null)=>ms!==null&&ms>=0&&ms<trial.observeMs
    const interrupted=tail&&Number.isFinite(tail.start)&&tail.start>=0&&tail.end===undefined&&
      tail.pageEnd===undefined&&data.failures[0].includes('/observeMs')
    if(shortMs(result.window.durationMs)||shortMs(result.window.receiptMs)||interrupted)short.add(row)
  }catch{
    // Missing or malformed supporting evidence cannot downgrade a failure.
  }
}
