// Each sampler crosses the browser boundary by value. Keep its body
// self-contained: no Node imports or callbacks captured in generated JS.
export type AimRequest={
  id:string,shift:number,touch:boolean,tap:boolean,budget:number
}

export async function sampleOrdinary({id,shift,touch,tap,budget}:AimRequest){
  const startedMs=performance.now()
  if(shift||tap)await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
  let data=(window as any).observe(-1,-24)
  let aim:number[]|undefined,lead=0,reason='direct',moving=false
  let waitingForLine=false,turnWaits=0
  while(data.visible[id]){
    const [x,y]=data.screen[id]
    const previous=data.draws?.findLast((d:any)=>d.tick<data.tick&&d.visible[id])
    if(!previous)break
    const gap=data.tick-previous.tick
    const [px,py]=previous.screen[id]
    const dx=(x-px)/gap,dy=(y-py)/gap
    moving=Math.hypot(dx,dy)>.01
    if(touch&&tap&&moving){
      // A shortened step can be the last movement before a reversal.
      // Compare two visible displacements in pixels per physics tick.
      // Repeated renders are not new evidence of a stable direction.
      let before
      for(let i=data.draws.length-1;i>=0;i--){
        const row=data.draws[i],next=data.draws[i+1]
        if(!row.visible[id]||next&&(row.seq+1!==next.seq||next.tick<row.tick||next.tick-row.tick>2))break
        if(row.tick<previous.tick){before=row;break}
      }
      if(before){
        const count=previous.tick-before.tick
        const vx=(px-before.screen[id][0])/count,vy=(py-before.screen[id][1])/count
        const speed=Math.hypot(dx,dy),priorSpeed=Math.hypot(vx,vy)
        if(priorSpeed>.01&&(speed<priorSpeed/2||vx*dx+vy*dy<priorSpeed*speed/2))waitingForLine=true
        else if(Math.hypot(dx-vx,dy-vy)<=Math.max(.001,Math.min(speed,priorSpeed)/8))waitingForLine=false
      }else if(waitingForLine)break
    }else waitingForLine=false
    if(!waitingForLine){
      // Keep the original one-tick, four-pixel cap even after a turn.
      if(tap&&moving){
        const scale=Math.min(1,4/Math.hypot(dx,dy))
        aim=[x+dx*scale,y+dy*scale]
        lead=scale
        reason='ordinary'
      }
      break
    }
    turnWaits++
    if(performance.now()-startedMs>=Math.min(1200,budget))break
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
    data=(window as any).observe(-1,-24)
  }
  if(waitingForLine)reason='unstable-turn'
  const latest=data.draws?.at(-1)
  const sample={tick:data.tick,seq:latest?.seq,drawMs:latest?.time,
    selectedMs:performance.now(),lead,reason,...(turnWaits?{turnWaits}:{}),
    center:data.screen[id]?.slice(),viewport:typeof innerWidth==='number'?[innerWidth,innerHeight]:undefined}
  const lastDown=data.input.filter((e:any)=>e.type==='pointerdown').at(-1)?.time
  return {xy:aim??data.screen[id]?.slice(),visible:data.visible[id],lastDown,moving,sample,startedMs}
}
