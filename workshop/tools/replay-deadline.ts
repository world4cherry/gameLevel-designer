// Deadlines use the driver's monotonic clock. Once abandoned, a command
// may settle but its continuation never receives a value or issues input.
export function bounded<T>(operation:Promise<T>,end:number,message:string,quarantine?:()=>void,
  lateDiagnostic?:(value:T)=>void){
  return new Promise<T>((resolve,reject)=>{
    let expired=false
    const stop=()=>{
      const remaining=end-performance.now()
      if(remaining>0){
        timer=setTimeout(stop,Math.ceil(remaining))
        return
      }
      expired=true
      reject(Error(message))
      try{quarantine?.()}catch{/* preserve the first failure */}
    }
    let timer=setTimeout(stop,Math.max(0,Math.ceil(end-performance.now())))
    operation.then(value=>{
      if(expired)return
      clearTimeout(timer)
      if(performance.now()>=end){
        // The microtask can win the race to an overdue timer. Preserve the
        // observed cutoff, but never hand the reply back to the input driver.
        try{lateDiagnostic?.(value)}catch{/* diagnostics cannot replace the deadline */}
        stop()
        return
      }
      resolve(value)
    },error=>{
      if(expired)return
      clearTimeout(timer)
      if(performance.now()>=end){stop();return}
      reject(error)
    })
  })
}

export const diagnosticsMs=12000
export const cleanupMs=2000

// Include page creation, navigation, diagnostics and teardown, separately
// from the authored action/observation deadlines.
export function workerBudget(solution:{timeoutMs:number},acceptance:{cases:{
  steps:{timeoutMs:number}[],observeMs:number
}[]}){
  const trials=[solution.timeoutMs,...acceptance.cases.map(c=>
    c.steps.reduce((ms,s)=>ms+s.timeoutMs,c.observeMs+1000))]
  return Math.min(2147483647,60000+2*trials.reduce((ms,t)=>ms+t+240000,0))
}
