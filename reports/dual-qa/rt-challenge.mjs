import {json,read,eq,assert,save,hash,sha,expected,fs,root,tree} from './rt-base.mjs'
import {inspect,calcHit,mark,offsetCheck,checkImage} from './rt-observe.mjs'
import {dir,o,protocol} from './rt-base.mjs'
import {telemetry} from './rt-observe.mjs'
const seal=json(dir+'/seal.json')
process.chdir(o.work)
const report=json(dir+'/review.json'),win=report.shots.filter(k=>k.scope==='window')
const row=win.find(k=>k.offset===4),d=row.d,trace=json(d+'/case-1.frames.json'),q=trace.input[0],image=read(d+'/case-1.png')
const sm=json(d+'/summary.json'),trial=expected.find(k=>k.scope==='window'&&k.group===row.group&&k.round===row.round&&k.seed===row.seed&&k.offset===4)
const doc=json(d+'/case-1.json'),opts={d,n:1,sm,row:{},seen:new Set(),imageSize:[390,844],trial,window:true,content:doc.actual.contentHash}
inspect(opts);eq(opts.row.fingerprint,row.fingerprint);telemetry(trace)
const checks=[]
function reject(name,fn){let message
 try{fn()}catch(e){eq(e.code,'ERR_ASSERTION');message=e.message.split('\n')[0]}
 assert(message,name)
 // Recompute each positive control after rejection, never borrowing the failed clone.
 inspect({...opts,row:{},seen:new Set()})
 telemetry(trace)
 checks.push({name,message,control:'passed'})
}
reject('x ULP',()=>offsetCheck({...q,x:q.x+2**(Math.floor(Math.log2(q.x))-23)},4))
reject('y drift',()=>offsetCheck({...q,y:q.y+.1},4))
reject('duplicate',()=>mark(opts.seen,{...trace,debug:true}))
reject('damaged screenshot',()=>checkImage(image.subarray(0,80),390,844))
reject('changed viewport',()=>checkImage(image,430,932))
reject('false projected center',()=>calcHit(trace,{...q,center:[q.center[0]+1,q.center[1]]}))
reject('hidden target',()=>offsetCheck({...q,visible:false},4))
const mutate=(name,props)=>reject(name,()=>inspect({...opts,row:{},seen:new Set(),...props}))
mutate('seed',{trial:{...trial,seed:99}})
mutate('build',{sm:{...sm,buildHash:'x'}})
mutate('content',{content:'x'})
mutate('pointer mode',{trial:{...trial,mode:'mouse'}})
mutate('offset',{trial:{...trial,offset:6}})
for(const [name,modify] of [
 ['invoked at cutoff',t=>t.dispatchProbe.invokeMs=t.transport.sendBefore],
 ['changed page cutoff',t=>t.transport.pageCutoffMs+=1],
 ['changed transport cutoff',t=>t.transport.expiresMs+=1],
 ['forged driver bound',t=>t.transport.bounds.high-=.5],
 ['invalid sample limit',t=>t.transport.limitMs+=1],
 ['half frame overdue',t=>t.sample.frameMs-=30],
 ['render spike',t=>t.sample.costs[7]=20],
 ['wrong received step',t=>t.receivedTick++]
]){const copy=structuredClone(trace);modify(copy.timing[0]);reject(name,()=>telemetry(copy))}
const validate=arr=>{eq(arr.length,90);eq(arr.map(x=>[x.group,x.round,x.seed,x.offset]),expected.filter(x=>x.scope==='window').map(x=>[x.group,x.round,x.seed,x.offset]));eq(new Set(arr.map(x=>x.fingerprint)).size,90)}
validate(win)
reject('order',()=>validate([win[1],win[0],...win.slice(2)]))
reject('missing last trial',()=>validate(win.slice(0,-1)))
reject('copy across groups',()=>validate([...win.slice(0,-1),{...win.at(-1),fingerprint:win.at(-19).fingerprint}]))
const gaps=groups=>{for(let i=1;i<groups.length;i++)assert(Date.parse(groups[i].start)-Date.parse(groups[i-1].finish)>=15000)}
gaps(report.groups)
const early=structuredClone(report.groups);early[1].start=new Date(Date.parse(early[0].finish)+14999).toISOString()
reject('short gap',()=>gaps(early))
const mismatches=[]
for(const x of report.shots.filter(k=>k.sent!==k.received)){
 eq([x.scope,x.caseId,x.sent,x.received,x.actual],['history','outside-reset',36,35,0])
 const f=json(x.d+'/case-'+x.n+'.frames.json')
 eq(f.diagnosis.events.filter(x=>x.status!=='received').map(k=>[k.index,k.type,k.step,k.status]),[[34,'move',7,'unmatched-move']])
 eq([f.diagnosis.issues,f.diagnosis.pending],[[],[]])
 const a=f.dispatch.at(-2),b=f.input.at(-1)
 eq(b.type,'pointerup');assert(Math.abs(a.x-b.x)<1e-4&&Math.abs(a.y-b.y)<1e-4)
 mismatches.push([x.key,x.mode])
}
assert(mismatches.every(([key])=>/^L02@[1-3]$/.test(key)))
const x26=json(o.log+'/x26.log')
eq(x26.identity,[seal.commit,seal.dirty,seal.identities['dist-test']]);eq(x26.plan,report.reports.independent41.plan)
eq(x26.unique,131);eq(x26.touch,{cases:90,offset:45,sent:360,received:360,settlements:90})
eq(x26.current,{cases:41,offset:3,sent:2536,received:2536,settlements:21})
eq(Object.values(x26.windows).reduce((x,y)=>x+y,0),45)
eq(checks.map(x=>x.name),protocol.negative.slice(0,24))
const guards={at:new Date().toISOString(),script:hash(root+'/rt-challenge.mjs'),checks,mismatches,x26:hash(o.log+'/x26.log')}
save(dir+'/challenge.json',guards);console.log(checks.length,hash(dir+'/challenge.json'))
