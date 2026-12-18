// Only the validated HOLD(ALL(valid, released, count == 0)) profile is registered in v1.
export class Clearance {
  elapsed=0
  events=0
  constructor(readonly ticks:number){}
  step(valid:boolean,released:boolean,count:number){
    if(this.events) return 0
    this.elapsed=valid && released && count===0 ? this.elapsed+1 : 0
    if(this.elapsed<this.ticks) return 0
    this.events++
    return 1
  }
}
