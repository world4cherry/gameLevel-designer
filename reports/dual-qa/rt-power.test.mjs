import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {guard,windowFrom} from './rt-power.mjs'
import {powerProof} from './power-proof.mjs'
import {readFileSync} from 'node:fs'

const time=s=>new Date(Date.UTC(2026,11,23,4,0,s)).toISOString()
const event=(record,t)=>({provider:'example',id:5,record,time:time(t)})
const snapshot=(t,...records)=>({machine:'A'.repeat(64),channel:'System',enabled:true,
  started:time(t),ended:time(t+1),readStart:t*1000,readEnd:t*1000+1000,records})
const anchor=event(11,1),head=snapshot(2,anchor),normal=snapshot(90,event(13,78),event(12,30),anchor)
const window={start:time(10),end:time(80)}
test('covers first, last and idle periods with initial and retrospective anchors',()=>{
  assert.equal(guard(window,normal,head).records,3)
  assert.equal(guard(window,normal).anchor,11)
  assert.equal(guard(window,snapshot(90,anchor),head).records,1)
})
for(const [provider,id] of [['Kernel-Power',42],['Kernel-Power',107],['Kernel-Power',506],['Kernel-Power',507],
  ['Power-Troubleshooter',1],['Kernel-Power',41],['Kernel-General',12],['Eventlog',104]]){
  test('rejects interruption in a gap '+provider+' '+id,()=>{
    const data=structuredClone(normal)
    Object.assign(data.records[1],{provider:'Microsoft-Windows-'+provider,id})
    assert.throws(()=>guard(window,data,head),/interrupted/)
    assert.throws(()=>guard(window,data),/interrupted/)
  })
}
test('detects a clock rollback within one millisecond and missing clock details',()=>{
  const data=structuredClone(normal)
  const row=Object.assign(data.records[1],{provider:'Microsoft-Windows-Kernel-General',id:1,
    OldTime:'2026-12-23T04:00:30.0000002Z',NewTime:'2026-12-23T04:00:30.0000001Z'})
  assert.throws(()=>guard(window,data),/time reversed/)
  row.NewTime='2026-12-23T04:00:30.000000200Z'
  assert.equal(guard(window,data).latest,13)
  delete row.OldTime
  assert.throws(()=>guard(window,data),/invalid time/)
})
for(const [name,changes] of Object.entries({
  disabled:{enabled:false},empty:{records:[]},truncated:{records:normal.records.slice(0,2)},
  gap:{records:[normal.records[0],anchor]},duplicate:{records:[anchor,anchor]},
  altered:{records:[event(11,0)]},wrongHost:{machine:'B'.repeat(64)},
  backward:{ended:time(89)},incomplete:{started:time(79)},restart:{readStart:100}
}))test('blocks '+name,()=>assert.throws(()=>guard(window,{...normal,...changes},head)))

function fixture(){
  const json=JSON.stringify
  const files={}
  const add=(name,items)=>{files[name]=items.map(x=>json(x)).join('\n')}
  const root='r3',logs='logs'
  const timer=(name,start,end)=>add(join(logs,name+'-timer.log'),['before','requested','released'].map(
    (phase,i)=>({date:time(i===2?end:start+i),phase,ac:1,pid:42})))
  timer('delay',0,4)
  timer('suites',5,23)
  timer('pressure',7,11)
  timer('probe',24,30)
  timer('independent',31,160)
  const steps=['delay','current','history','lab','gallery','parallel18','independent41']
  add(join(logs,'steps.jsonl'),steps.map((step,i)=>{
    const s=[2,7,10,14,18,9,33][i]
    return {step,start:time(s),end:time(s+1),status:0}
  }))
  files[join(root,'candidate.json')]='{}'
  const pin=createHash('sha256').update('{}').digest('hex')
  for(const probeOnly of [true,false]){
    const dir=join(root,probeOnly?'touch-check-env':'touch-independent')
    files[join(dir,'session.json')]=json({profile:'engineering',pin,probeOnly,timerLog:(probeOnly?'probe':'independent')+'-timer.log'})
    const phases=[]
    const mark=(phase,t)=>phases.push({phase,date:time(t),ac:1})
    const ledger=[]
    const initial=probeOnly?26:35
    mark('before',initial)
    mark('requested',initial+1)
    mark('checked',initial+2)
    if(!probeOnly)for(let group=1;group<=5;group++){
      const start=20+20*group
      mark('start-'+group,start)
      mark('end-'+group,start+4)
      ledger.push({group,start:time(start+1),finish:time(start+3),status:0})
    }
    if(!probeOnly)add(join(dir,'run-history.jsonl'),ledger)
    mark('restored',probeOnly?29:130)
    add(join(dir,'host.jsonl'),phases)
  }
  const read=path=>Buffer.from(files[path])
  const names=()=>Object.keys(files).filter(p=>p.startsWith(logs)).map(p=>p.slice(logs.length+1))
  return {files,read,names,run:()=>windowFrom(root,logs,{},read,names)}
}
test('requires intact head, tail and host receipts before projecting a green environment',()=>{
  const {files,read,names}=fixture()
  const sha=b=>createHash('sha256').update(b).digest('hex')
  const ledger=join('logs','steps.jsonl')
  files[ledger]+='\n'
  const hashes={},span=windowFrom('r3','logs',hashes,read,names)
  const start={...snapshot(-4,event(11,-6)),readStart:1000,readEnd:2000}
  const end=snapshot(190,event(12,90),start.records[0])
  const common={pin:span.pin,script:sha(readFileSync(new URL('./rt-power.mjs',import.meta.url))),
    collector:sha(readFileSync(new URL('./rt-power-events.ps1',import.meta.url)))}
  function save(mode,status,data,extra){
    const prefix=join('qa','power-'+mode)
    const text=files[join(prefix,'system.json')]=JSON.stringify(data)
    const receipt={...common,mode,status,capture:sha(text),...extra}
    files[join(prefix,'result.json')]=JSON.stringify(receipt)
    return receipt.capture
  }
  const before=save('before','armed',start)
  save('after','passed',end,{before,files:hashes,window:span,stepsBytes:read(ledger).length,coverage:guard(span,end,start)})
  const run=()=>powerProof('r3','logs','qa',span.pin,read,names)
  files[ledger]+='{"step":"rtReview","status":0}\n'
  assert.equal(run().length,2)
  for(const [path,change] of [
    [join('qa','power-after','system.json'),x=>x+' '],
    [join('qa','power-before','result.json'),x=>x.replace('armed','blocked')],
    [join('qa','power-after','result.json'),x=>x.replace('passed','blocked')],
    [join('qa','power-after','result.json'),x=>x.replace(span.pin,'wrong candidate')],
    [join('logs','delay-timer.log'),x=>x.replace('"ac":1','"ac":0')],
    [ledger,x=>' '+x],
    [ledger,x=>x+'{"step":"delay","status":0}\n']
  ]){
    const old=files[path]
    files[path]=change(old)
    assert.throws(run)
    files[path]=old
    assert.equal(run().length,2)
  }
})
test('builds a single interval including inter-group waits and guard bands',()=>{
  const result=fixture().run()
  assert.deepEqual([result.start,result.end,result.groups],[time(0),time(160),5])
})
for(const [fault,path,change] of [
  ['missing timer',join('logs','probe-timer.log'),()=>undefined],
  ['missing release',join('logs','independent-timer.log'),x=>x.split('\n').slice(0,-1).join('\n')],
  ['host clock rollback',join('r3','touch-independent','host.jsonl'),x=>x.replace(time(44),time(39))],
  ['failed group',join('r3','touch-independent','run-history.jsonl'),x=>x.replace('"status":0','"status":1')],
  ['missing group',join('r3','touch-independent','run-history.jsonl'),x=>x.split('\n').slice(1).join('\n')]
])test('rejects '+fault,()=>{
  const {files,run}=fixture()
  files[path]=change(files[path])
  assert.throws(run)
})
