import {assert,hash,sha,read,eq,json,tree,list} from './rt-base.mjs'
import {inflateSync} from 'node:zlib'
export function checkImage(bytes,width,height){
 eq(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 eq(bytes.readUInt32BE(16),width);eq(bytes.readUInt32BE(20),height)
 eq(bytes[24],8);assert([2,6].includes(bytes[25]));eq(bytes[28],0)
 let i=8,parts=[],ended=false
 while(i+12<=bytes.length){
  const tag=bytes.toString('ascii',i+4,i+8),sz=bytes.readUInt32BE(i)
  if(tag==='IDAT')parts.push(bytes.subarray(i+8,i+8+sz));i+=sz+12
  if(tag==='IEND'){eq(sz,0);ended=true;break}
 }
 assert(ended&&i===bytes.length&&parts.length)
 const size=(1+width*(bytes[25]===6?4:3))*height,raw=inflateSync(Buffer.concat(parts),{maxOutputLength:size});eq(raw.length,size)
}
export const failure=(row,why)=>{row.issues??=[];row.issues.push(why)}
export function mark(seen,raw){
 const sum=sha(JSON.stringify([raw.frames,raw.draws,raw.input]));assert(!seen.has(sum),'duplicate trajectory');seen.add(sum);return sum
}
export function checkContent(path,ref,code,seed){
 const prefix='levels/'+code.replace('@','/')+'/',names=list(path).filter(x=>x.startsWith('models/')||x.startsWith('levels/'))
 const required=new Set(),base=ref+'/'+prefix
 for(const f of ['level','acceptance','art','solution'])if(names.includes(prefix+f+'.json')){
  const name=prefix+f+'.json';required.add(name)
  const expected=json(ref+'/'+name),actual=json(path+'/'+name)
  if(f!=='art')expected.seed=seed
  eq(actual,expected)
  if(f==='art')for(const asset of expected.assets){const fn='models/'+asset.sha256+'.glb';required.add(fn);eq(hash(path+'/'+fn),asset.sha256);eq(hash(ref+'/'+fn),asset.sha256)}
 }
 assert(required.has(prefix+'level.json'))
 eq(names.sort(),[...required].sort());const content=sha(tree(path,names));eq(hash(path+'/content-0.tsv'),content)
 return content
}
export function offsetCheck(q,shift){
 assert(q.visible&&q.center?.every(Number.isFinite))
 eq(Math.fround(q.x),Math.fround(q.center[0]+shift),'exact horizontal offset')
 eq(Math.fround(q.y),Math.fround(q.center[1]),'exact vertical offset')
}
export function calcHit(raw,q){
 const p=q.ray.projection,m=p.matrix,target=raw.frames[q.tick].objects.find(o=>o.id===q.hitId)
 assert(target?.alive&&target.enabled&&target.present)
 const [x,y,z]=target.position,u=x*m[3]+y*m[7]+z*m[11]+m[15],a=x*m[0]+y*m[4]+z*m[8]+m[12],b=x*m[1]+y*m[5]+z*m[9]+m[13]
 const center=[p.left+(1+a/u)*p.width/2,p.top+(1-b/u)*p.height/2]
 assert(center.every((v,i)=>Math.abs(v-q.center[i])<1e-6),'reprojection')
 return [q.x-center[0],q.y-center[1]]
}
export function elapsed(raw,q){
 const t=raw.timing?.[0],p=t?.dispatchProbe,s=t?.sample
 if(!p||!s||!q)return undefined
 const result={route:p.route,sample:s.tick,received:q.tick,steps:q.tick-s.tick,selected:s.selectedMs,returned:p.returnedMs,driverGot:p.driverGotMs,invoke:p.invokeMs,enqueued:p.enqueuedMs,ack:p.ackMs,generated:q.time,receipt:q.receivedAt,selectedToReturn:p.returnedMs-s.selectedMs,driver:p.invokeMs-p.driverGotMs,invokeToEnqueued:p.enqueuedMs-p.invokeMs,inBrowser:q.receivedAt-q.time}
 const probes=raw.dispatchClock?.probes
 if(probes?.length===5&&probes.every(x=>[x.before,x.page,x.after].every(Number.isFinite)&&x.before<=x.after)){
 const lo=Math.max(...probes.map(x=>x.page-x.after))-.1,hi=Math.min(...probes.map(x=>x.page-x.before))+.1
 if(lo<=hi){
  eq(raw.dispatchClock.bounds,{low:lo,high:hi})
  result.returnToDriver=[p.driverGotMs+lo-p.returnedMs,p.driverGotMs+hi-p.returnedMs]
  result.invokeToEvent=[q.time-p.invokeMs-hi,q.time-p.invokeMs-lo]
 }}
 return result
}
import {oracle} from './rt-oracle.mjs'
export function inspect({d,n,sm,row,seen,imageSize,trial,window,content}){
 const c=sm.cases[n-1],p=d+'/case-'+n,doc=json(p+'.json'),a=doc.actual,raw=json(p+'.frames.json'),q=raw.input[0],pic=read(p+'.png')
 Object.assign(row,{trace:hash(p+'.frames.json'),image:sha(pic),report:hash(p+'.json'),actual:a.settlements,first:a.firstSettlementTick,received:raw.input.length,sent:doc.input.length,code:doc.errorCode,reported:doc.result})
 row.fingerprint=mark(seen,raw)
 if(window&&q?.hitId){row.delta=calcHit(raw,q);row.latency=elapsed(raw,q);row.ticks=raw.input.map(v=>v.tick);row.receivedAt=q.tick}
 if(doc.result==='失败'){
  failure(row,'recorded failure '+doc.errorCode)
  if(doc.evidence.some(x=>x.endsWith('.first-error.json')))row.firstError=hash(p+'.first-error.json')
 }
 eq(c.path,p+'.json');eq(raw.raw.id+'@'+raw.raw.revision,trial.key)
 eq(doc.seed,trial.seed);eq(raw.seed,trial.seed);eq(doc.levelId+'@'+doc.revision,trial.key)
 eq([c.id+'@'+c.revision,c.mode,c.seed,c.caseId,c.code,c.result],[trial.key,trial.mode,trial.seed,trial.caseId,doc.errorCode,doc.result])
 eq(sm.commit,doc.commit);eq(sm.buildHash,doc.buildHash);eq(content,a.contentHash)
 eq(doc.caseId,trial.caseId);eq(a.observedSeed,trial.seed);eq(doc.expected.settlements,trial.expectedSettlements)
 checkImage(pic,...imageSize)
 eq(raw.input,a.samples);eq(raw.dispatch,doc.input);eq(raw.pauses,[]);eq(raw.errors,[])
 assert(raw.input.every(e=>e.pointerType===trial.mode));eq(raw.raw.received,raw.input.length)
 if(trial.offset&&q)offsetCheck(q,trial.offset)
 if(doc.result==='失败')return
 eq(doc.result,'通过');eq(doc.errorCode,null);eq(doc.failures,[]);eq(row.actual,trial.expectedSettlements)
 eq(raw.frames.find(x=>x.events)?.tick??null,a.firstSettlementTick)
 assert(raw.frames.every((x,i)=>x.tick===i&&x.events===+(a.firstSettlementTick!==null&&i>=a.firstSettlementTick)))
 eq(raw.frames.at(-1).events,trial.expectedSettlements)
 assert(raw.frames.every(x=>!('units' in x))&&!raw.commands&&!raw.session,'CT as RT')
 assert(raw.draws.every((e,i)=>e.seq===i+1&&(!i||raw.draws[i-1].time<=e.time)))
 assert(raw.input.every((e,i)=>e.seq===i+1&&(!i||raw.input[i-1].receivedAt<=e.receivedAt)))
 if(['L01@6','L02@6','L03@6'].includes(trial.key)){
  row.oracle=oracle(trial.key,raw,trial.expectedSettlements)
  if(trial.key==='L03@6'&&trial.offset)row.transport=telemetry(raw)
 }
 if(window){
  eq(row.received,4);eq(row.sent,4);eq(raw.input.map(x=>[x.type,x.hitId]),['fly-left','fly-right'].flatMap(id=>['pointerdown','pointerup'].map(type=>[type,id])))
  for(const i of [0,2]){eq(raw.input[i].pointerId,raw.input[i+1].pointerId);eq(raw.input[i].hitId,raw.dispatch[i].target)}
  eq([...new Set(raw.draws.map(x=>x.eliminated))],[0,1,2]);eq(raw.presentation.history.at(-1).pageShown,true)
  if(trial.offset)eq(raw.timing[0].receivedTick,q.tick)
  eq(doc.expected.timeoutMs,45000)
 }
}



// Recompute the end-to-end budget against original dispatch clocks.
function verifyTiming(f){
 const t=f.timing[0],p=t.dispatchProbe,s=t.sample,b=t.transport
 assert(p&&s&&b&&p.route==='cdp','timing fields required')
 eq(b.probes.length,3)
 const low=Math.max(...b.probes.map(x=>x.page-x.after))-.1,high=Math.min(...b.probes.map(x=>x.page-x.before))+.1
 assert(low<=high);eq(b.bounds,{low,high})
 const periods=[...s.intervals].sort((x,y)=>x-y),cadence=periods.length>=4?periods[Math.floor(periods.length/2)]:1000/60
 const draw=f.draws.find(x=>x.seq===s.seq)
 eq([s.tick,s.drawMs],[draw.tick,draw.time]);assert(s.selectedMs<=p.returnedMs)
 assert(p.returnedMs-s.drawMs<6,'page draw age');if(s.frameMs)assert(p.returnedMs-s.frameMs<=cadence/2,'page half frame')
 const deadline=Math.min(s.drawMs+6,p.returnedMs+cadence/2)
 const stepEnd=f.timeline[1].start+3555
 assert(b.limitMs<=Math.min(45000,stepEnd,b.probes[0].before+1200)+1e-6,'shared sampling limit')
 const sendBefore=Math.min(b.limitMs,deadline-high)
 eq(b.driverGotMs,p.driverGotMs);eq(b.sendBefore,sendBefore)
 assert(p.driverGotMs<=p.invokeMs&&p.invokeMs<sendBefore)
 assert(p.invokeMs<=p.enqueuedMs&&p.enqueuedMs<=p.ackMs)
 const hit=f.input[0]
 eq(t.receivedTick,hit.tick);eq(t.eventMs,hit.time);eq(t.receivedMs,hit.receivedAt)
 return {cadence,deadline,driverRemaining:sendBefore-p.invokeMs,drawAge:p.returnedMs-s.drawMs,frameAge:p.returnedMs-s.frameMs,skipped:b.skipped.length}
}



export function telemetry(f,control=false){
 const t=f.timing[0],b=t.transport,p=t.dispatchProbe,s=t.sample
 eq([t.step,t.target,t.touch,t.offset],[1,'fly-left',true,4]);eq(b.probes.length,3)
 const low=Math.max(...b.probes.map(x=>x.page-x.after))-.1,high=Math.min(...b.probes.map(x=>x.page-x.before))+.1
 assert(low<=high);eq(b.bounds,{low,high})
 for(let [i,x] of b.probes.entries()){assert(x.before<=x.after);if(i)assert(x.before>=b.probes[i-1].after)}
 const periods=s.intervals.slice().sort((a,b)=>a-b)
 const interval=periods.length>=4?periods[Math.floor(periods.length/2)]:1000/60
 const last=s.costs.at(-1),median=s.costs.slice(0,-1).sort((a,b)=>a-b)[3]
 assert(!(s.costs.length===8&&last>interval/5&&last>1.5*median))
 assert(Number.isSafeInteger(s.renderSpikes)&&s.renderSpikes>=0)
 eq(b.pageCutoffMs,s.frameMs?s.frameMs+interval/2:undefined)
 assert(b.limitMs<=b.probes[0].before+1200+1e-6)
 for(const skip of b.skipped){assert(skip.driverGotMs>=skip.expiresMs-high&&skip.driverGotMs<b.limitMs)}
 eq(b.sendBefore,Math.min(b.limitMs,b.expiresMs-high))
 const draw=f.draws.find(x=>x.seq===s.seq);eq([draw.time,draw.tick],[s.drawMs,s.tick])
 let timing
 if(p){
   eq(p.route,'cdp');eq(p.driverGotMs,b.driverGotMs)
   assert(p.returnedMs-s.drawMs<6&&p.returnedMs-s.frameMs<=interval/2)
   eq(b.expiresMs,Math.min(s.drawMs+6,p.returnedMs+interval/2))
   assert(p.invokeMs<b.sendBefore&&p.driverGotMs<=p.invokeMs)
   if(!control)timing=verifyTiming(f)
 }else{
   assert(b.driverGotMs>=b.limitMs||t.expiredAtMs>=b.sendBefore||
     control&&b.skipped.length&&b.skipped.at(-1).driverGotMs===b.driverGotMs&&b.driverGotMs>=b.sendBefore)
   eq([f.dispatch.length,f.input.length],[0,0])
 }
 return {interval,skipped:b.skipped.length,spikes:s.renderSpikes,margin:p?b.sendBefore-p.invokeMs:null,cutoff:b.pageCutoffMs,expires:b.expiresMs,timing}
}
