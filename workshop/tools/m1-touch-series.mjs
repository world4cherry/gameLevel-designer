// A stability check in addition to the normal suite. Never retry or discard a failed trial.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'

const read=path=>JSON.parse(readFileSync(path,'utf8'))
mkdirSync('evidence',{recursive:true})
const root=mkdtempSync('evidence/m1-touch-')
console.log(root)
const results=[]
let reference
function verify(path,seed,offset){
  const summary=read(path+'/summary.json')
  assert.deepEqual(summary.errors,[])
  assert.equal(summary.cases.length,1)
  const identity=[summary.commit,summary.dirty,summary.buildHash]
  reference??=identity
  assert.deepEqual(identity,reference)
  const r=read(summary.cases[0].path)
  assert.equal(r.result,'通过',r.failures.join(' '))
  assert.deepEqual([r.levelId,r.revision,r.seed,r.actual.observedSeed],['L03',6,seed,seed])
  assert.match(r.device,/390x844 touch$/)
  assert.equal(r.actual.settlements,1)
  const trace=read(r.evidence.find(p=>p.endsWith('.frames.json')))
  assert.deepEqual(trace.pauses,[])
  assert.deepEqual(trace.errors,[])
  assert.deepEqual(trace.input,r.actual.samples)
  assert.deepEqual(trace.input.map(e=>[e.pointerType,e.type,e.hitId]),
    ['fly-left','fly-right'].flatMap(id=>['pointerdown','pointerup'].map(type=>['touch',type,id])))
  assert.deepEqual([...new Set(trace.draws.map(d=>d.eliminated))],[0,1,2])
  assert.equal(trace.presentation.history.at(-1).pageShown,true)
  const first=trace.input[0]
  if(offset){
    assert(first.visible)
    assert.equal(Math.fround(first.x),Math.fround(first.center[0]+offset))
    assert.equal(Math.fround(first.y),Math.fround(first.center[1]))
  }
  return trace.input.map(e=>e.tick)
}

for(let round=1;round<=3;round++)for(const seed of [42,43,44])for(const offset of [0,4]){
  const args=['--import','tsx','tools/replay.ts','--levels','../production/levels',
    '--id','L03','--revision','6','--case','solution','--seed',String(seed),'--mode','touch']
  if(offset)args.push('--offset-x',String(offset))
  const job=spawnSync(process.execPath,args,{encoding:'utf8',timeout:90000})
  const path=job.stdout?.split(/\r?\n/)[0]
  const row={round,seed,offset,path,exit:job.status}
  try{
    if(job.error)throw job.error
    assert.match(path,/^evidence\/replay-[\w-]+$/)
    row.ticks=verify(path,seed,offset)
    assert.equal(job.status,0)
  }catch(error){
    row.error=String(error)
    process.exitCode=1
  }
  results.push(row)
  writeFileSync(root+'/'+results.length+'.log',String(job.stdout)+job.stderr)
  writeFileSync(root+'/index.json',JSON.stringify({identity:reference,results},null,2)+'\n')
  console.log(round,seed,offset,path,row.error??'OK')
}
