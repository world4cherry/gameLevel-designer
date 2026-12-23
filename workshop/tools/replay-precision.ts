import type {AimRequest} from './replay-ordinary'

// Runs in the browser. Use only rendered, visible screen samples. In particular,
// a turn may make the previous direction invalid before a touch arrives.
export async function samplePrecise({id,shift,touch,tap,budget}:AimRequest){
  const start=performance.now()
  if(shift||tap) await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
  // Older observation builds treat unknown negative cursors as a full
  // export. Opt in only when the published reader advertises drawWindow.
  const reader=touch&&tap&&shift&&(window as any).observe.drawWindow===true?-3:-1
  let data=(window as any).observe(reader,-24)
  let moving=false,turnedAt:number|undefined,lastRun:number|undefined
  let turnPadding=0,beforePair:[number,number]|undefined
  const stepMs=1000/60
  let previousSeq:number|undefined,debtUpper:number|undefined,reserve:number|undefined
  let corroborated=false,missingCosts=0
  let expiredPoints=0
  let lastExpired:{tick:number,readAtMs:number,selectedMs:number,returnedMs:number,drawMs:number}|undefined
  const costs:number[]=[]
  const intervals:number[]=[]
  const startLags:number[]=[]
  const readLags:number[]=[]
  let readSeq:number|undefined,readBaselineMs:number|undefined
  let delayedStarts=0,delayedReads=0,renderSpikes=0
  let lastSpikeSeq:number|undefined,recoverySteps=0,shortRepeats=0,heavyBursts=0
  let lastFrame:number|undefined,phaseAge:number|undefined,phaseSupport:number|undefined
  let reason='direct'
  let windowSkips=0,costSkips=0,lateSkips=0,otherSkips=0
  let stable=0,last:[number,number]|undefined,lastTick:number|undefined
  while(data.visible[id]&&(shift||tap)){
    const [x,y]=data.screen[id]
    const latest=data.draws?.at(-1)
    const frame=data.frames?.at(-1)
    // A zero-step redraw shares the physics snapshot with a previous draw.
    // Only a per-draw start can measure CPU rendering. Do not infer it from
    // physics time or report a stale eight-sample window after a gap.
    const cost=latest?.time-latest?.startedAt
    if(Number.isFinite(cost)&&Number.isFinite(latest.startedAt)&&cost>=0&&latest.tick===data.tick){
      costs.push(cost)
      if(costs.length>8)costs.shift()
    }else{
      missingCosts++
      costs.length=0
    }
    const priorFrame=lastFrame
    if(typeof document!=='undefined'){
      const now=Number(document.timeline?.currentTime)
      if(lastFrame!==undefined&&now>lastFrame)intervals.push(now-lastFrame)
      if(intervals.length>8)intervals.shift()
      lastFrame=now
    }
    const previous=data.draws?.findLast((d:any)=>d.tick<data.tick&&d.visible[id])
    if(!previous)break
    const gap=data.tick-previous.tick
    const [px,py]=previous.screen[id]
    const dx=(x-px)/gap,dy=(y-py)/gap
    moving=Math.hypot(dx,dy)>.01
    if(!moving){
      // A resting object can still settle by a fraction of a pixel on load.
      const earlier=data.draws.findLast((d:any)=>d.tick<=data.tick-5&&d.visible[id])
      if(!earlier||x===earlier.screen[id][0]&&y===earlier.screen[id][1])break
      last=undefined
      stable=0
      previousSeq=debtUpper=undefined
      readLags.length=0
      readSeq=readBaselineMs=undefined
    }else if(touch){
      // A fresh turn gives a new line of travel. Otherwise take a longer
      // sample of uninterrupted motion. Never wait through occlusion.
      if(last&&Math.hypot(last[0]-dx,last[1]-dy)>.001){
        // A turn can include a shortened step followed by a new direction.
        // Count only a completed straight run, not the transition itself.
        if(turnedAt!==undefined&&stable>=4)lastRun=data.tick-gap-turnedAt
        // A double can show two steps on the new line, or hide the first
        // one inside the preceding transition. In the latter case, removing
        // one new step leaves a displacement parallel to the old line.
        const mixed=beforePair&&stable===1&&lastTick===previous.tick&&
          Math.abs(beforePair[0]*(2*last[1]-dy)-beforePair[1]*(2*last[0]-dx))<=
            .001*Math.hypot(...beforePair)
        turnPadding=(gap===2?1:0)+(mixed?1:0)
        beforePair=gap===2?last:undefined
        stable=0
        turnedAt=data.tick
      }
      // PlayClock enters a draw with strictly less than one step due.
      // After an observed two-step draw the remainder is therefore below
      // elapsed - stepMs. Carry that bound only over distinct, consecutive
      // single-step draws measured on the same animation-frame clock.
      const elapsed=lastFrame!==undefined&&priorFrame!==undefined?lastFrame-priorFrame:NaN
      const sampledPrevious=previousSeq!==undefined&&latest?.seq===previousSeq+1
      if(sampledPrevious&&latest.tick===data.tick&&
        lastTick===previous.tick&&elapsed>=stepMs*.8&&elapsed<=stepMs*1.2){
        if(gap===2&&elapsed>stepMs)debtUpper=elapsed-stepMs
        else if(gap===1&&debtUpper!==undefined){
          debtUpper+=elapsed-stepMs
          if(debtUpper<=0||debtUpper>=stepMs)debtUpper=undefined
        }else debtUpper=undefined
      }else debtUpper=undefined
      previousSeq=latest?.seq
      // dx and dy are already normalized per tick. A two-tick draw
      // with unchanged velocity is still a sample on the same line.
      if(data.tick!==lastTick)stable=gap===1||gap===2?stable+1:0
      lastTick=data.tick
      last=[dx,dy]
      // The display and fixed physics clocks drift relative to each other.
      // After a double step, sample early in the new sequence of single
      // steps. Near the end of that sequence a two-draw touch can advance
      // three ticks. Keep the ordinary path on displays with no such drift.
      const recent=data.draws.slice(-22).filter((d:any,i:number,rows:any[])=>!i||rows[i-1].tick!==d.tick)
      const correction=recent.findLastIndex((d:any,i:number)=>i>0&&d.tick-recent[i-1].tick>1)
      const age=recent.length-1-correction
      // Usually project from two single-step draws. A double step is
      // itself a complete measurement over the projection interval, but
      // only trust it after three measured intervals on a fresh line.
      const sinceTurn=turnedAt===undefined?Infinity:data.tick-turnedAt
      const oldest=sinceTurn+turnPadding
      const freshTicks=10
      const measuredPair=gap===2&&sinceTurn>=6&&oldest<=freshTicks
      const singles=recent.at(-2)?.tick===data.tick-1&&recent.at(-3)?.tick===data.tick-2
      // A long stall is capped by the physics clock and does not establish
      // the phase of the next step. Only use measured two-step corrections.
      const corrected=correction>0&&recent[correction].tick-recent[correction-1].tick===2
      const cadence=intervals.length>=4?[...intervals].sort((a,b)=>a-b)[Math.floor(intervals.length/2)]:undefined
      const drifting=cadence!==undefined&&cadence>stepMs+.25
      const anchored=corrected&&age<=8
      // A later slot needs two more single draws. Reserve at least a
      // quarter-step and cover twice the largest recent measured overrun.
      // Do not extend short runs near a previously measured turn.
      const later=drifting&&corrected&&age>8&&debtUpper!==undefined&&turnedAt!==undefined&&
        (lastRun===undefined?oldest<=freshTicks:sinceTurn>lastRun+2)
      reserve=later?Math.max(stepMs/4,2*(Math.max(...intervals)-stepMs)):undefined
      const headroom=reserve!==undefined&&debtUpper!==undefined&&debtUpper+reserve<stepMs
      phaseAge=corrected?age:undefined
      // A duplicate draw can cancel a double step on a near-60 Hz display.
      // Deduplicating first would hide that oscillation. Compare the current
      // physics tick minus draw index to the preceding raw render sequence.
      const raw=data.draws.slice(-10)
      const oscillates=!drifting&&cadence!==undefined&&raw.some((d:any,i:number)=>
        i>0&&d.tick===raw[i-1].tick)&&raw.some((d:any,i:number)=>i>0&&d.tick-raw[i-1].tick===2)
      phaseSupport=oscillates?raw.filter((d:any,i:number)=>
        data.tick-d.tick===raw.length-1-i).length:undefined
      const aligned=phaseSupport===undefined||phaseSupport>raw.length/2&&raw.at(-2)?.tick===data.tick-1
      // A correction can outlive the disturbance in the 22-draw history.
      // Require a full raw window of consecutive single steps and a measured
      // near-60 Hz clock. A duplicate, missed draw or drifting clock still
      // needs the usual correction and phase checks.
      const nearStep=cadence!==undefined&&Math.abs(cadence-stepMs)<=.25
      const settled=nearStep&&raw.length===10&&intervals.every(ms=>Math.abs(ms-stepMs)<=.5)&&
        raw.every((d:any,i:number)=>d.visible[id]&&(!i||
          d.seq===raw[i-1].seq+1&&d.tick===raw[i-1].tick+1))
      // Keep a two-tick safety margin before the end of the last
      // measured run. On a short zigzag a perfect two-frame delivery can
      // otherwise straddle the next turn. No waypoint or seed is consulted.
      // The first observed turn gives a direction but no measured period.
      // A single-step render has the same prediction horizon as a double.
      // On a steady display, wait for a fresh line or sustained uniform
      // motion. Even on a drifting display, avoid spanning the two steps
      // immediately beyond a fresh line of unknown duration.
      // After the first turn, a fixed fraction of the budget can expire
      // just before another turn. On a measured 60 Hz display, accept a
      // sustained straight after a second full window of single draws.
      const sustained=nearStep?settled&&sinceTurn>=freshTicks+raw.length:
        sinceTurn>=Math.ceil(.75*Math.min(1200,budget)/(1000/60))
      const early=lastRun===undefined?
        turnedAt===undefined||(drifting?oldest:sinceTurn)<=freshTicks||
          drifting&&anchored&&sinceTurn>freshTicks+2||sustained:
        oldest+2<=lastRun-2||sinceTurn>lastRun+2
      const inWindow=early&&aligned&&(measuredPair||singles&&(anchored&&age>=2||headroom||settled||!drifting&&correction<0))
      // Measure recent render cost rather than relying on one fast outlier.
      const typical=costs.length>=5?[...costs].sort((a,b)=>a-b)[Math.floor(costs.length/2)]:0
      const interval=cadence??1000/60
      const costly=typical>interval/3&&costs.at(-1)!>interval/4
      // A regular animation timeline does not imply that JS ran on time.
      // A late start can move the next draw past touch delivery. Keep the
      // same eight observations as the render cost window. A repeated draw
      // reuses an old physics timestamp, so it supplies no new start time.
      const frameMs=lastFrame??0
      if(frameMs>0&&frame?.tick===data.tick&&Number.isFinite(frame.time)&&
        data.draws.at(-2)?.tick!==data.tick){
        startLags.push(frame.time-frameMs)
        if(startLags.length>8)startLags.shift()
      }
      const delayedStart=startLags.some(ms=>ms>interval/2)
      const now=performance.now()
      // Distinguish a spike from sustained snapshot cost. Require eight
      // consecutive prior reads, with a strict majority over the threshold.
      // Never let the current read raise its own baseline. Retain the
      // absolute half-frame and six-millisecond guards in either case.
      const readMs=now-latest.time
      const validRead=frameMs>0&&Number.isSafeInteger(latest.seq)&&latest.tick===data.tick&&
        Number.isFinite(readMs)&&readMs>=0
      if(!validRead||readSeq===undefined||latest.seq!==readSeq+1)readLags.length=0
      readSeq=validRead?latest.seq:undefined
      readBaselineMs=readLags.length===8?[...readLags].sort((a,b)=>a-b)[3]:undefined
      const delayedRead=frameMs>0&&readMs>interval/6&&
        (readBaselineMs===undefined||readBaselineMs<=interval/6||readMs>1.5*readBaselineMs)
      if(validRead){
        readLags.push(readMs)
        if(readLags.length>8)readLags.shift()
      }
      // A single expensive draw can precede a missed presentation even
      // when the median cost is low. Require a complete baseline and do
      // not penalize a steady renderer for a small absolute fluctuation.
      const renderSpike=costs.length===8&&costs.at(-1)!>interval/5&&
        costs.at(-1)!>1.5*costs.slice(0,-1).sort((a,b)=>a-b)[3]
      // A short extra redraw can consume one of the two expected frames
      // without advancing the target. Do not deduplicate it away, even
      // when the median display period is longer than the physics step.
      const prior=raw.at(-2)
      const consecutive=prior&&latest.seq===prior.seq+1&&prior.visible[id]
      const shortRepeat=consecutive&&latest.tick===prior.tick&&elapsed>=0&&elapsed<stepMs*.8
      // A rising baseline can hide the tail of a spike. Only extend an
      // actual spike rejection over the two-draw prediction horizon, and
      // only with a strict majority of expensive draws in a full window.
      const heavyBurst=lastSpikeSeq!==undefined&&latest.seq>lastSpikeSeq&&latest.seq-lastSpikeSeq<=2&&
        costs.length===8&&costs.filter(ms=>ms>interval/5).length>4
      if(shortRepeat||heavyBurst){
        if(shortRepeat)shortRepeats++
        if(heavyBurst)heavyBursts++
        recoverySteps=2
      }else if(recoverySteps){
        const single=sampledPrevious&&consecutive&&latest.tick===prior.tick+1&&elapsed>=stepMs*.8&&elapsed<=stepMs*1.2
        recoverySteps=single?recoverySteps-1:2
      }
      const congested=costly||renderSpike||recoverySteps>0||delayedStart||delayedRead||frameMs>0&&now-frameMs>interval/2
      // Prefer a measured turn. Extrapolating a long initial segment just
      // before a waypoint can miss the exact offset even on a valid hit.
      // Keep a quarter of the observation window for uniform motion.
      const fallback=.75*Math.min(1200,budget)
      if(inWindow&&!congested&&stable>=4&&(turnedAt!==undefined||performance.now()-start>=fallback)&&performance.now()-data.draws.at(-1).time<6){
        // Browser touch takes about two rendering intervals. Use displacement
        // over that exact interval to avoid amplifying per-step rounding.
        const prev=data.draws.findLast((d:any)=>d.tick===data.tick-2)
        if(prev?.visible[id]){
          const [u,v]=prev.screen[id],tx=2*x-u,ty=2*y-v
          // Avoid extrapolation near the edge of a float rounding interval.
          // The event-time equality check remains authoritative.
          const safe=[tx+shift,ty].every(c=>{
            const ulp=2**(Math.floor(Math.log2(Math.abs(c)))-23)
            return Math.abs(c-Math.fround(c))<ulp*.33
          })
          // Only on the early part of a newly observed straight, check a
          // borderline two-tick projection against four distinct prior
          // positions. Keep the same coordinate, never snap to a bin.
          if(!safe&&turnedAt!==undefined&&sinceTurn>=6&&oldest<=freshTicks&&
            (lastRun===undefined||oldest+2<=lastRun-2)){
            const history:{tick:number,screen:Record<string,number[]>}[]=[]
            let tick=data.tick
            for(let i=data.draws.length-2;i>=0&&history.length<4;i--){
              const row=data.draws[i]
              if(!row.visible[id]||row.seq+1!==data.draws[i+1].seq||row.tick<turnedAt||
                row.tick>tick||tick-row.tick>2||data.tick-row.tick>5)break
              if(row.tick!==tick)history.push(row)
              tick=row.tick
            }
            corroborated=history.length===4&&[tx+shift,ty].every((c,axis)=>{
              const rounded=Math.fround(c)
              const ulp=2**(Math.floor(Math.log2(Math.abs(c)))-23)
              if(!Number.isFinite(rounded)||!ulp)return false
              const gap=Math.abs(c-rounded)
              const origin=axis?y:x
              let low=c,high=c
              for(const row of history){
                const estimate=origin+2*(origin-row.screen[id][axis])/(data.tick-row.tick)+(axis?0:shift)
                if(Math.fround(estimate)!==rounded)return false
                low=Math.min(low,estimate)
                high=Math.max(high,estimate)
              }
              // Leave 1/16 ULP to either rounding boundary. On the axis
              // outside the usual band, require near-identical projections.
              return Math.max(high-rounded,rounded-low)<=ulp*7/16&&
                high-low<=ulp/(gap>=ulp*.33?1024:16)
            })
          }
          if(safe||corroborated){
            // Projection can be interrupted after the initial freshness check.
            // Assemble the response before the final clock read. Never retry
            // an input: while still sampling only, skip a stale candidate.
            const selectedMs=performance.now()
            const packet={
              xy:[tx,ty],visible:data.visible[id],moving,startedMs:start,
              lastDown:data.input.filter((e:any)=>e.type==='pointerdown').at(-1)?.time,
              sample:{tick:data.tick,seq:latest.seq,drawMs:latest.time,readAtMs:now,selectedMs,
                frameMs:lastFrame,lead:2,reason:measuredPair?'measured-pair':anchored||headroom?'post-correction':'steady',
                phaseAge,phaseSupport,costs,intervals,expiredPoints,lastExpired,renderSpikes,missingCosts,skips:undefined,
                ...(shortRepeats||heavyBursts?{shortRepeats,heavyBursts,recoverySteps}:{}),
                ...(reader===-3?{reader:'draw-window'}:{}),
                ...(corroborated?{rounding:'four-sample'}:{}),
                ...(startLags.length?{startLags,delayedStarts,delayedReads,readLags,readBaselineMs}:{}),
                ...(reserve!==undefined?{debtUpperMs:debtUpper,reserveMs:reserve}:{}),
                center:data.screen[id].slice(),viewport:typeof innerWidth==='number'?[innerWidth,innerHeight]:undefined},
              // Page work and CDP transport have different starting times.
              // Both must still finish within six ms of the same draw.
              pageCutoffMs:frameMs?frameMs+interval/2:undefined,
              expiresMs:latest.time+6,
              returnedMs:0}
            const ready=performance.now()
            if(ready-latest.time<6&&(!frameMs||ready-frameMs<=interval/2)&&ready-start<Math.min(1200,budget)){
              packet.returnedMs=ready
              packet.expiresMs=Math.min(packet.expiresMs,ready+interval/2)
              return packet
            }
            lastExpired={tick:data.tick,readAtMs:now,selectedMs,returnedMs:ready,drawMs:latest.time}
            expiredPoints++
            corroborated=false
          }
        }
      }
      // First failed gate per moving sample. No extra clock reads or
      // per-frame trace objects on the input dispatch path.
      if(!inWindow)windowSkips++
      else if(costly)costSkips++
      else if(congested){
        lateSkips++
        if(renderSpike){renderSpikes++;lastSpikeSeq=latest.seq}
        if(delayedStart)delayedStarts++
        if(delayedRead)delayedReads++
      }
      else otherSkips++
    }else break
    if(performance.now()-start>=Math.min(moving?1200:600,budget))break
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
    // A draw sequence advances even on a repeated physics tick. Preserve
    // all raw draws, including multiple renders since the preceding poll.
    // A missing cursor, gap, reset or stale tail requires a complete read.
    const cursor=latest?.seq
    if(shift&&touch&&moving&&Number.isSafeInteger(cursor)&&cursor>0&&cursor===data.rendered){
      const next=(window as any).observe(reader,cursor)
      const delta=next.draws
      if(Array.isArray(delta)&&delta.length&&next.rendered===cursor+delta.length&&
        delta.every((d:any,i:number)=>d?.seq===cursor+i+1)&&delta.at(-1).tick===next.tick){
        next.draws=data.draws.concat(delta).slice(-24)
        data=next
        continue
      }
    }
    data=(window as any).observe(reader,-24)
  }
  // No suitable render interval was observed. Sending the unprojected
  // center would test a stale coordinate and can even miss the target.
  if(shift&&touch&&moving&&data.visible[id])reason='no-window'
  const lastDown=data.input.filter((e:any)=>e.type==='pointerdown').at(-1)?.time
  const sample={tick:data.tick,seq:data.draws?.at(-1)?.seq,drawMs:data.draws?.at(-1)?.time,
    selectedMs:performance.now(),frameMs:lastFrame,lead:0,reason,phaseAge,phaseSupport,costs,intervals,
    ...(reader===-3?{reader:'draw-window'}:{}),
    ...(expiredPoints?{expiredPoints,lastExpired}:{}),renderSpikes,missingCosts,
    ...(shortRepeats||heavyBursts?{shortRepeats,heavyBursts,recoverySteps}:{}),
    ...(startLags.length?{startLags,delayedStarts,delayedReads,readLags,readBaselineMs}:{}),
    ...(reserve!==undefined?{debtUpperMs:debtUpper,reserveMs:reserve}:{}),
    center:data.screen[id]?.slice(),viewport:typeof innerWidth==='number'?[innerWidth,innerHeight]:undefined,
    ...(reason==='no-window'?{skips:{window:windowSkips,cost:costSkips,late:lateSkips,other:otherSkips}}:{})}
  return {xy:data.screen[id]?.slice(),visible:data.visible[id],lastDown,moving,sample,startedMs:start,
    ...(touch&&tap&&shift?{returnedMs:performance.now()}:{})}
}
