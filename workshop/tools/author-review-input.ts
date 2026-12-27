import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import type {Doc} from './author-capture'
import type {settings} from './author-quality'
import type {Finding} from './author-review-evidence'
import {diagnoseInput,readIntents} from './input-diagnosis'
import {checkInput} from './input-proof'
import {verifyObservation} from './observe-r10'
import {assess,options,plan,requireInteraction} from './replay-core'
import {visualPicks} from './visual-picks'

const parse=(bytes:Buffer)=>JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''))
const read=(path:string)=>parse(readFileSync(path))
type Diagnosis=ReturnType<typeof diagnoseInput>

// Measurements use the received gesture, including coalesced moves. They do
// not use preflight interpolation or grant a second, weaker input verdict.
export function gestureEvidence(diagnosis:Diagnosis,input:any[]){
  return diagnosis.gestures.map((gesture,i)=>{
    const next=diagnosis.gestures[i+1]
    const start=input.findIndex(e=>e.seq===gesture.receipt)
    const end=next?input.findIndex(e=>e.seq===next.receipt):input.length
    const samples=input.slice(start,end),down=samples[0],last=samples.at(-1)
    if(start<0||down?.type!=='pointerdown'||!last)throw Error('E_TRACE /diagnosis/gestures/'+i)
    const event=diagnosis.events.find(e=>e.receipt===gesture.receipt)
    const point=(e:any)=>JSON.stringify([e.x,e.y])
    const moves=samples.filter(e=>e.type==='pointermove')
    const interior=moves.filter(m=>point(m)!==point(down)&&point(m)!==point(last))
    const drag=moves.length||point(down)!==point(last)?{
      differentIntermediate:new Set(interior.map(point)).size,
      receiptMs:last.receivedAt-down.receivedAt,eventMs:last.time-down.time,
      released:last.type==='pointerup',lastReceipt:last.seq}:null
    return {...gesture,event,ray:down.ray?.hits??null,drag,
      cameraChanged:gesture.changed,
      nextPress:next?{step:next.step,receipt:next.receipt,expected:next.expected,hit:next.hit}:null}
  })
}

// The caller first runs verified() on this revision. Recheck each linked
// trace against its original test and the same acceptance functions as check.
export function reviewReplay(doc:Doc,proposal:any,kitHash:string,players:Record<string,string>,
  binding:ReturnType<typeof settings>['binding']){
  const picks=visualPicks('.',doc,proposal,kitHash,players,binding)
  const path=proposal.selfcheck.path as string
  const prefix=path.slice(0,-'summary.json'.length)
  const summary=read(path),{id,revision}=doc.info
  const args=['--id',id,'--revision',String(revision),'--levels','data/levels','--mode','both','--case','all']
  if(!same(summary.command,args))throw Error('E_STALE /check/command')
  const {trials}=plan({id,revision},options(args),doc.level,parse(doc.data.get('solution.json')!),
    parse(doc.data.get('acceptance.json')!))
  const intents=readIntents(doc.level,trials,binding.input?read(prefix+'input.json'):undefined)
  const findings:Finding[]=[]
  const cases=summary.cases.map((row:any,i:number)=>{
    const test=trials[i%trials.length]
    const base=prefix+'case-'+(i+1),tracePath=base+'.frames.json'
    const report=read(base+'.json'),trace=read(tracePath)
    const {mode,caseId,kind}=row
    const view=mode==='touch'?{width:390,height:844}:{width:1280,height:720}
    const viewport=view.width+'x'+view.height
    verifyObservation(trace,doc.level,trace.dispatch)
    const result=assess(trace.frames,test.expected)
    if(test.kind==='solution')requireInteraction(trace.frames,trace.input,result.actual.firstSettlementTick)
    checkInput(trace,mode,0,test,report.actual.actionMs,view)
    const diagnosis=diagnoseInput(trace,test,view,undefined,intents)
    if(result.failures.length||diagnosis.firstError||!same(JSON.parse(JSON.stringify(diagnosis)),trace.diagnosis)||
      !same(report.input,trace.dispatch)||!same(report.actual.samples,trace.input)||
      !same(report.expected,{...test.expected,timeoutMs:test.timeoutMs,observeMs:test.observeMs})||
      result.actual.settlements!==report.actual.settlements||report.commit!==summary.commit)
      throw Error('E_STALE /check/case-'+(i+1))
    for(const group of ['risks','pending'] as const)for(const [j,f] of diagnosis[group].entries()){
      findings.push({section:'input',source:'check',status:'review',mode,viewport,kind,caseId,
        stage:group,code:f.reason,step:f.step,receipt:f.receipt,path:tracePath+'#/diagnosis/'+group+'/'+j,
        next:['no-hit','camera-owned'].includes(f.reason)?
          '对照同次按下的意图、相机变化与后续命中，空白转镜可以是预期操作':
          '对照实收、命中、首个绘制和物理响应，保留原始步骤及观察窗口'})
    }
    const {firstError,risks,pending,window}=diagnosis
    const history=trace.presentation?.history
    return {mode,viewport,kind,caseId,report:base+'.json',trace:tracePath,
      seed:row.seed,actionMs:report.actual.actionMs,expectedSettlements:test.expected.settlements,
      firstError,risks,pending,window,gestures:gestureEvidence(diagnosis,trace.input),
      presentation:Array.isArray(history)&&history.length?{
        frames:history.length,settlementTick:result.actual.firstSettlementTick,
        pageShown:history.at(-1).pageShown,path:tracePath+'#/presentation/history'}:null}
  })
  return {picks,findings,details:{path,sha256:proposal.selfcheck.sha256,cases}}
}
