// AT09 production clocks & worlds, CPU only. node clock-compare.mjs OLD_WORKSHOP NEW_WORKSHOP NEW_FILE.json
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {compileFunction} from 'node:vm'
import {createHash} from 'node:crypto'
const [before,after,out]=process.argv.slice(2)
assert(before&&after&&out&&resolve(before)!==resolve(after))
const sha=b=>createHash('sha256').update(b).digest('hex')
const digest=v=>sha(JSON.stringify(v))
const inputs={ticks:[12,45],seeds:[42,43,44],hz:[30,60,120],patterns:['uniform','startup','intermittent'],pauseAt:8,pauseMs:2000}
async function load(dir){
  const root=resolve(dir),req=createRequire(resolve(root,'package.json'))
  const level=readFileSync(resolve(root,'../production/levels/L03/6/level.json'))
  const compiled=req('esbuild').buildSync({
    absWorkingDir:root,platform:'node',format:'cjs',bundle:true,write:false,
    define:{'import.meta.env.MODE':'"production"','import.meta.env.CT_INTERNAL':'false'},
    stdin:{resolveDir:root,sourcefile:'clock-compare.js',contents:`
      export {default as R} from '@dimforge/rapier3d-compat'
      export {simulate,dt} from './engine/world'
      export {PlayClock} from './player/clock'
    `}
  }).outputFiles[0].text
  const mod={exports:{}}
  compileFunction(compiled,['module','exports','require'])(mod,mod.exports,req)
  await mod.exports.R.init()
  return {...mod.exports,level:JSON.parse(level),metadata:{root,compiled:sha(compiled),level:sha(level),
    lock:sha(readFileSync(resolve(root,'package-lock.json'))),clock:sha(readFileSync(resolve(root,'player/clock.ts')))}}
}
function run({simulate,dt,level,PlayClock},hz,pattern,seed){
  const sim=simulate({...structuredClone(level),seed})
  const duration=Math.max(.35,level.onWin[0].motion?.seconds??0)
  const clock=new PlayClock(0,dt,duration)
  const targets=sim.items.filter(x=>x.click?.action==='eliminate')
  assert.equal(targets.length,2)
  const ticks=[],draws=[]
  let first=null,shown=null,now=0,stalls=0,dropped=0,paused=false
  function step(){
    const k=inputs.ticks.indexOf(sim.tick)
    if(k>=0)assert.equal(sim.click(targets[k]),true)
    sim.step()
    const {time:_,...state}=sim.snapshot(sim.hold.events)
    ticks.push(digest([state,sim.hold.detail,sim.items.map(x=>x.waypoint)]))
    if(sim.hold.events&&first===null)first=now
    return !!sim.hold.events
  }
  try{
    for(let i=0;i<250;i++){
      if(!paused&&sim.tick>=inputs.pauseAt){
        const old=sim.tick
        clock.pause()
        now+=inputs.pauseMs
        assert.equal(clock.advance(now,step),false)
        assert.equal(sim.tick,old)
        clock.resume(now)
        paused=true
      }
      const stall=pattern==='startup'&&i===0||pattern==='intermittent'&&[1,5,9].includes(i)
      const delta=stall?450:1000/hz
      if(stall){stalls++;dropped+=delta-150}
      now+=delta
      const last=sim.tick,done=clock.advance(now,step)
      draws.push([now,sim.tick,sim.tick-last,clock.presenting,clock.elapsed,done])
      if(done){shown=now;break}
    }
    assert(paused&&shown!==null&&first!==null)
    assert.equal(ticks.length,46)
    assert.equal(sim.hold.events,1)
    assert(shown-first>=duration*1000-1e-6&&shown-first<=duration*1000+1000/hz+1e-6)
    return {ticks,draws,first,shown,stalls,dropped}
  }finally{sim.dispose()}
}
const a=await load(before),b=await load(after)
assert.equal(a.metadata.level,b.metadata.level)
assert.equal(a.metadata.lock,b.metadata.lock)
const rows=[]
for(const hz of inputs.hz)for(const pattern of inputs.patterns)for(const seed of inputs.seeds){
  const x=run(a,hz,pattern,seed),y=run(b,hz,pattern,seed)
  assert.deepEqual(y,x,JSON.stringify({hz,pattern,seed,firstTick:x.ticks.findIndex((v,i)=>v!==y.ticks[i]),
    firstDraw:x.draws.findIndex((v,i)=>digest(v)!==digest(y.draws[i]))}))
  rows.push({hz,pattern,seed,ticks:x.ticks.length,draws:x.draws.length,zero:x.draws.filter(d=>!d[2]&&!d[3]).length,
    double:x.draws.filter(d=>d[2]===2).length,long:x.stalls,clampedMs:x.dropped,settledMs:x.first,shownMs:x.shown,
    stepDelta:y.ticks.length-x.ticks.length,presentationDeltaMs:y.shown-x.shown,before:digest(x),after:digest(y)})
}
assert(rows.some(x=>x.zero)&&rows.some(x=>x.double)&&rows.some(x=>x.long===3))
const proof={script:sha(readFileSync(new URL(import.meta.url))),inputs,plan:digest(inputs),before:a.metadata,after:b.metadata,rows}
writeFileSync(out,JSON.stringify(proof,null,2)+'\n',{flag:'wx'})
console.log(rows.length,rows.reduce((sum,v)=>sum+v.ticks,0),digest(proof))
