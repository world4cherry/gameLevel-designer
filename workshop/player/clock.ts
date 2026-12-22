/** Only simulation steps are clamped. Feedback runs on the foreground presentation clock. */
export class PlayClock {
  private debt=0
  private last:number
  paused=false
  presenting=false
  elapsed=0

  constructor(now:number,readonly step:number,readonly duration:number) {
    this.last=now
  }
  pause(){this.paused=true}
  resume(now:number){this.paused=false;this.last=now}

  single(simulate:()=>boolean){
    if(!this.presenting) this.presenting=simulate()
  }
  advance(now:number,simulate:()=>boolean){
    if(this.paused) return false
    const delta=Math.max(0,(now-this.last)/1000)
    this.last=Math.max(this.last,now)
    if(this.presenting){
      this.elapsed=Math.min(this.duration,this.elapsed+delta)
      return this.elapsed>=this.duration
    }
    const capped=Math.min(.15,delta)
    this.debt+=capped
    while(this.debt>=this.step&&!this.presenting){
      this.debt-=this.step
      this.single(simulate)
    }
    // At 60 Hz the cap is exactly nine steps. A stalled first draw can
    // leave the clock on a step boundary, so rounded rAF times alternate
    // between zero and two steps. Keep only discarded real time, up to a
    // half-step balance. Consecutive stalls cannot add another whole step.
    if(!this.presenting&&delta>capped&&this.debt<this.step/2){
      this.debt=Math.min(this.step/2,this.debt+(delta-capped))
    }
    return false
  }
}
