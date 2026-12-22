// Read-only recheck. Run with node --import tsx from the tested workshop.
// Arguments: evidence/suite-... <touch window directory> <pinned plan SHA-256>.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {options,plan} from '../tools/replay-core.ts'
import {checkObservation} from '../tools/trace-audit.ts'

const [current,windowDir,pin]=process.argv.slice(2)
assert.match(current,/^evidence\/suite-[a-zA-Z0-9-]+$/)
const read=p=>readFileSync(p,'utf8').replace(/^\uFEFF/,'')
const json=p=>JSON.parse(read(p))
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
assert.equal(hash(current+'/plan.json'),pin)
const manifest=json(current+'/plan.json'),index=json(current+'/index.json')
assert.equal(manifest.scope,'current')
assert.equal(index.length,manifest.jobs.length)
assert.equal(json(current+'/report.json').result,'通过')
const makeStats=()=>({cases:0,offset:0,sent:0,received:0,settlements:0})
const desk=makeStats(),touch=makeStats(),seen=new Set(),paths=new Set(),windows={}
function checkContent(root,sel,suite){
  const prefix='levels/'+sel.id+'/'+sel.revision+'/'
  const art=json('../production/'+prefix+'art.json')
  const seeded=suite.level.seed!==json('../production/'+prefix+'level.json').seed
  const required=new Set([...['art',...Object.keys(suite.documents)].map(n=>prefix+n+'.json'),
    ...art.assets.map(a=>'models/'+a.sha256+'.glb')])
  const names=new Set()
  for(const line of read(root+'/content-0.tsv').trimEnd().split(/\r?\n/)){
    const [digest,bytes,name,...extra]=line.split('\t')
    assert.equal(extra.length,0)
    assert(!names.has(name))
    names.add(name)
    assert(required.delete(name))
    assert.match(name,/^(?:levels\/L0[123]\/6\/[a-z]+\.json|models\/[a-f0-9]{64}\.glb)$/)
    const doc=suite.documents[name.slice(prefix.length,-5)]
    const data=seeded&&doc?Buffer.from(JSON.stringify(doc,null,2)+'\n'):readFileSync('../production/'+name)
    assert.equal(bytes,String(data.length))
    assert.equal(digest,createHash('sha256').update(data).digest('hex'))
    assert.equal(digest,hash(root+'/'+name))
  }
  assert.equal(required.size,0)
}
let identity
function audit(root,args,stats){
  assert.match(root,/^evidence\/replay-[\w-]+$/)
  assert(!paths.has(root))
  paths.add(root)
  const summary=json(root+'/summary.json')
  const who=[summary.commit,summary.dirty,summary.buildHash]
  identity??=who
  assert.deepEqual(who,identity)
  assert.deepEqual(summary.command,args)
  assert.deepEqual(summary.errors,[])
  assert.equal(hash(root+'/build.tsv'),summary.buildHash)
  const o=options(args),sel=o.selections[0]
  const base='../production/levels/'+sel.id+'/'+sel.revision+'/'
  const suite=plan(sel,o,json(base+'level.json'),o.kind==='author'?undefined:json(base+'solution.json'),
    o.kind==='solution'?undefined:json(base+'acceptance.json'))
  checkContent(root,sel,suite)
  const trials=o.modes.flatMap(mode=>suite.trials.map(trial=>({mode,trial})))
  assert.equal(summary.cases.length,trials.length)
  for(const [i,{mode,trial}] of trials.entries()){
    const row=summary.cases[i],stem=root+'/case-'+(i+1)
    assert.equal(row.path,stem+'.json')
    assert.equal(row.result,'通过')
    assert.equal(row.mode,mode)
    assert.equal(row.caseId,trial.id)
    const report=json(row.path),trace=json(stem+'.frames.json')
    const expected=[sel.id,Number(sel.revision),suite.level.seed,trial.id]
    assert.deepEqual([row.id,row.revision,row.seed,row.caseId],expected)
    assert.deepEqual([report.levelId,report.revision,report.seed,report.caseId],expected)
    assert.equal(report.actual.observedSeed,report.seed)
    assert.equal(report.commit,summary.commit)
    assert.equal(report.result,row.result)
    assert.equal(report.buildHash,summary.buildHash)
    assert.equal(report.actual.contentHash,hash(root+'/content-0.tsv'))
    assert.deepEqual(trace.pauses,[])
    assert.deepEqual(trace.input,report.actual.samples)
    checkObservation(trace,suite.level,mode,o.offset,trial.steps,readFileSync(stem+'.png'),true,
      {report,trial,viewport:mode==='touch'?'390x844':'1280x720',seen})
    stats.cases++
    stats.sent+=report.input.length
    stats.received+=trace.input.length
    stats.settlements+=report.actual.settlements
    if(o.offset)stats.offset++
    if(stats===touch){
      assert.equal(report.actual.settlements,1)
      assert.equal(report.input.length,4)
      assert.deepEqual(trace.input.map(e=>[e.pointerType,e.type,e.hitId]),['fly-left','fly-right'].flatMap(
        id=>['pointerdown','pointerup'].map(type=>['touch',type,id])))
      assert.deepEqual([...new Set(trace.draws.map(d=>d.eliminated))],[0,1,2])
      assert.equal(trace.presentation.history.at(-1).pageShown,true)
      if(o.offset){
        const t=trace.timing[0],hit=trace.input[0]
        assert.equal(t.receivedTick,hit.tick)
        assert.equal(Math.fround(hit.x),Math.fround(hit.center[0]+4))
        assert.equal(Math.fround(hit.y),Math.fround(hit.center[1]))
        const key=t.sample.reason+' / '+(hit.tick-t.sample.tick)
        windows[key]=(windows[key]??0)+1
      }
    }
  }
}
for(const [i,g] of index.entries()){
  assert.equal(g.exit,0)
  assert.deepEqual(g.errors,[])
  assert.deepEqual(g.failed,[])
  audit(g.path,manifest.jobs[i].args,desk)
}
assert.equal(desk.cases,41)
assert.equal(desk.offset,3)
const probe=json(join(windowDir,'preflight.json'))
assert.equal(probe.pass,true)
assert.equal(probe.rows.length,3)
for(const r of probe.rows){
  assert(r.visibility==='visible'&&r.inputs===0&&r.lag<r.interval/3&&r.interval>14&&r.interval<19)
  assert.equal(r.renderer,probe.rows[0].renderer)
  assert.equal(r.browser,probe.rows[0].browser)
}
const runs=read(join(windowDir,'run-history.jsonl')).trim().split(/\r?\n/).map(s=>JSON.parse(s))
assert.equal(runs.length,5)
for(const [i,group] of runs.entries()){
  assert.equal(group.group,i+1)
  assert.equal(group.status,0)
  if(i)assert(Date.parse(group.start)-Date.parse(runs[i-1].finish)>=15000)
  const [path,...lines]=read(join(windowDir,'reg-touch-'+group.group+'.log')).trimEnd().split(/\r?\n/)
  assert.equal(lines.length,18)
  let previous=Date.parse(group.start)
  assert.match(path,/^evidence\/m1-touch-[\w-]+$/)
  const data=json(path+'/index.json')
  assert.equal(data.results.length,18)
  assert.deepEqual(data.identity,identity)
  for(const [j,record] of data.results.entries()){
    const seed=42+Math.floor(j%6/2),offset=j%2*4
    assert.deepEqual([record.round,record.seed,record.offset,record.exit,record.error],
      [1+Math.floor(j/6),seed,offset,0,undefined])
    assert.match(record.path,/^evidence\/replay-\d+-[\w-]+$/)
    const time=Number(record.path.split('-')[1])
    assert(time>previous&&time<Date.parse(group.finish))
    previous=time
    assert.equal(lines[j],[record.round,seed,offset,record.path,'OK'].join(' '))
    const log=read(path+'/'+(j+1)+'.log').trimEnd().split(/\r?\n/)
    assert.deepEqual(log,[record.path,'L03 6 '+seed+' touch solution solve 通过  '+record.path+'/case-1.json'])
    assert.deepEqual(record.ticks,json(record.path+'/case-1.frames.json').input.map(e=>e.tick))
    audit(record.path,['--levels','../production/levels','--id','L03','--revision','6',
      '--case','solution','--seed',String(seed),'--mode','touch',...(offset?['--offset-x','4']:[])],touch)
  }
}
assert.equal(seen.size,131)
assert.deepEqual(touch,{cases:90,offset:45,sent:360,received:360,settlements:90})
console.log(JSON.stringify({identity,plan:pin,current:desk,touch,windows,unique:seen.size},null,2))
