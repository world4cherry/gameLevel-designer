import type {PlayClock} from './clock'

// Internal QA build only. Keep wall time and raw browser timestamps intact.
// 50 units per 60 Hz step; 3 per millisecond. Commands use absolute time.
const step=50
type Alarm={at:number,run:()=>void}
export class ControlledTime {
  private cursor=0
  private alarms=new Set<Alarm>()
  private winAt:number|undefined
  private disposed=false
  finished=false
  get units(){return this.cursor}
  now(){return this.cursor/3}
  elapsed(start:number){return (this.cursor-Math.round(start*3))/3}
  defer(ms:number,run:()=>void){
    const gap=Math.round(ms*3)
    if(this.disposed||gap<=0||!Number.isSafeInteger(gap))throw Error('CT_TIMER')
    const alarm={at:this.cursor+gap,run}
    this.alarms.add(alarm)
    return ()=>this.alarms.delete(alarm)
  }
  dispose(){
    this.disposed=true
    this.alarms.clear()
  }
  checkAdvance(units:number,clock:PlayClock){
    if(this.disposed||this.finished||clock.paused||!Number.isSafeInteger(units)||units<=this.cursor||
       units>10800000||units-this.cursor>180000)throw Error('CT_TIME')
  }
  advance(units:number,clock:PlayClock,simulate:()=>boolean,paint:(done:boolean)=>void){
    this.checkAdvance(units,clock)
    while(this.cursor<units&&!this.finished){
      const boundary=(Math.floor(this.cursor/step)+1)*step
      const end=this.winAt===undefined?Infinity:this.winAt+Math.ceil(clock.duration*3000)
      let next=Math.min(boundary,units,end)
      for(const alarm of this.alarms)next=Math.min(next,alarm.at)
      this.cursor=next
      // Same deadline preserves order of registration; one alarm can cancel another.
      for(const alarm of this.alarms)if(alarm.at===next){
        this.alarms.delete(alarm)
        alarm.run()
      }
      if(this.winAt===undefined&&next===boundary){
        clock.single(simulate)
        if(clock.presenting)this.winAt=next
      }
      if(this.winAt!==undefined){
        clock.elapsed=Math.min(clock.duration,(next-this.winAt)/3000)
        this.finished=next>=end
      }
      paint(this.finished)
    }
  }
}

interface Host {
  read:()=>{tick:number,received:number,draw:number}
  clock:PlayClock
  simulate:()=>boolean
  paint:(done:boolean)=>void
  cancel:()=>void
}
interface Command {
  op:'advance'|'barrier'|'dispose'
  epoch:string
  seq:number
  tick:number
  units:number
  received:number
}

export function controlledSession(time:ControlledTime,host:Host){
  const epoch=crypto.randomUUID()
  let seq=0,ack=0,closed=false
  function state(){
    if(closed)throw Error('CT_CLOSED')
    return {epoch,seq,units:time.units,finished:time.finished,...host.read()}
  }
  function close(){
    if(!closed){
      closed=true
      time.dispose()
      host.cancel()
    }
  }
  function send(cmd:Command){
    const from=state()
    if(!cmd||Object.keys(cmd).length!==6||!['advance','barrier','dispose'].includes(cmd.op)||
       cmd.epoch!==epoch||cmd.seq!==seq+1||cmd.tick!==from.tick||cmd.received!==from.received)
      throw Error('CT_COMMAND')
    if(cmd.op==='advance'){
      if(from.received!==ack)throw Error('CT_UNCONFIRMED')
      time.checkAdvance(cmd.units,host.clock)
    }else if(cmd.units!==from.units)throw Error('CT_TIME')
    seq++
    if(cmd.op==='dispose'){
      const last=state()
      close()
      return last
    }
    try{
      if(cmd.op==='barrier'){
        if(!time.finished)host.paint(false)
        ack=from.received
      }else time.advance(cmd.units,host.clock,host.simulate,host.paint)
      return state()
    }catch(error){
      // A partial execution cannot be replayed on top of this world.
      close()
      throw error
    }
  }
  return {api:Object.freeze({state,send}),close}
}
