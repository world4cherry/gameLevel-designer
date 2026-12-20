import {writeFileSync} from 'node:fs'

type Trace={
  input?:{seq:number,receivedAt:number}[]
  draws?:{seq:number,received:number,time:number}[]
}

// A checkpoint can share the recorder's append-only arrays. Write its bytes
// before awaiting a later observation. Neither snapshot can turn a failure
// into a pass or change its original elapsed time.
export async function captureFailure(path:string,trace:Trace,
  error:{errorCode:string,firstFailure:string,elapsedMs:number,observationError?:string},
  follow:(received:number,limitMs:number)=>Promise<Trace>){
  writeFileSync(path,JSON.stringify({...trace,...error}),{flag:'wx'})
  const limitMs=250
  const last=Array.isArray(trace.input)?trace.input.at(-1):undefined
  const base={path,limitMs,received:last?.seq}
  if(!last)return {...base,status:'no-input'}
  if(!Number.isSafeInteger(last.seq)||last.seq!==trace.input?.length||!Number.isFinite(last.receivedAt))
    return {...base,status:'missing',reason:'invalid receipt'}
  const find=(data:Trace)=>Array.isArray(data.draws)?data.draws.find(d=>d?.received>=last.seq):undefined
  const coverage=(data:Trace,status:'covered'|'appended')=>{
    const first=find(data)
    if(!first||!Number.isSafeInteger(first.seq)||!Number.isFinite(first.time)||first.time<last.receivedAt)
      return {...base,status:'missing',reason:'no covering draw'}
    return {...base,status,firstDrawSeq:first.seq}
  }
  if(find(trace))return coverage(trace,'covered')
  try{
    return coverage(await follow(last.seq,limitMs),'appended')
  }catch(e){
    return {...base,status:'missing',reason:e instanceof Error&&e.name==='TimeoutError'?'timeout':String(e)}
  }
}
