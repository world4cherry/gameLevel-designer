// Re-read an entire camera play run without a browser. Never amend the source
// traces. The proof challenges below act only on private in-memory copies.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {firstWinProof,movementProof} from './play-proof.mjs'

const [dir,output]=process.argv.slice(2)
assert(dir&&output,'play-audit.mjs <full play folder> <new json>')
const digest=b=>createHash('sha256').update(b).digest('hex')
const input=name=>readFileSync(join(dir,name))
const read=name=>JSON.parse(input(name))
const sample=(id,name)=>JSON.parse(readFileSync(new URL('../../production/levels/'+id+'/6/'+name+'.json',import.meta.url)))
const profiles={A:'parallel@1',B:'mild@1',C:'natural@1'}
const expected=new Set(),sizes=new Map([[1280,720],[390,844],[360,800],[430,932]])
for(const id of ['L01','L02','L03']){
  for(const w of sizes.keys())expected.add(id+'-C-own-'+w+'-0-solve')
  for(const code of Object.keys(profiles))for(const w of [1280,390]){
    for(const yaw of id==='L03'?[0]:[0,45])expected.add([id,code,'same',w,yaw,'solve'].join('-'))
    for(const item of sample(id,'acceptance').cases)expected.add([id,code,'own',w,0,item.id].join('-'))
  }
}
assert.equal(expected.size,102)
const plan=read('matrix.json'),summary=read('results.json')
assert.deepEqual(summary.errors,[])
assert.deepEqual(plan.map(t=>t.key),summary.cases.map(t=>t.key))
const results=[],challenges=[]
function refuse(key,fault,probe){
  assert.throws(probe,assert.AssertionError,key+' accepted '+fault)
  challenges.push({key,fault})
}
for(const [i,c] of plan.entries()){
  const {key,id,code,test,width,height,trial,touch,yaw}=c
  assert(expected.delete(key),key)
  const log=read(key+'.json'),bytes=input(key+'.json.gz'),trace=JSON.parse(gunzipSync(bytes))
  assert(summary.cases[i].pass&&log.pass)
  assert.deepEqual(summary.cases[i].errors,[])
  for(const [k,v] of Object.entries(c))assert.deepEqual(log[k],v,key+' '+k)
  assert.equal(key,[id,code,trial?'same':'own',width,Math.abs(yaw),test].join('-'))
  assert.deepEqual([height,touch,yaw<=0],[sizes.get(width),width!==1280,true])
  assert.deepEqual([log.start.framing.profile,log.start.framing.uniform,log.start.orbit?.yaw??0],
    [profiles[code],trial,yaw])
  assert.deepEqual(log.end.orbit,log.start.orbit)
  const solver=test==='solve'
  const ref=solver?sample(id,'solution'):sample(id,'acceptance').cases.find(item=>item.id===test)
  assert.deepEqual(c.steps,ref.steps)
  if(!solver)assert.deepEqual([c.expected,c.observeMs],[ref.expected,ref.observeMs])
  const {input:events,frames,raw}=trace
  assert.deepEqual([raw.id,raw.revision,raw.received],[id,6,log.receipt.received])
  assert.deepEqual(log.receipt.edges,events.filter(e=>e.type==='pointerdown'||e.type==='pointerup'))
  const proof=events=>movementProof(log,events.length,events)
  const moves=movementProof(log,raw.received,events)
  assert.deepEqual(moves,log.receipt.moves)
  assert.equal(moves.length,c.steps.filter(s=>s.type==='move').length)
  assert.equal(frames.reduce((sum,f)=>sum+f[3],0),solver?1:0,key)
  const first=frames.findIndex(f=>f[3])
  if(solver){
    const win=window=>firstWinProof(id,events,window,frames[first][1])
    const window=log.windowFrames
    assert.deepEqual(win(window),log.firstWin)
    for(const [j,v] of window.entries()){
      const compact=frames[first-window.length+1+j]
      const rows=v.objects.map(o=>[o.id,o.position,o.rotation,o.alive,o.dragging,o.locked])
      assert.deepEqual([v.tick,rows,v.events,v.inZone],compact.slice(1))
    }
    const changed=structuredClone(window)
    const goal=changed[0].objects.find(o=>o.id===({L01:'book-red',L02:'log',L03:'fly-left'})[id])
    if(id==='L03')goal.alive=true
    else goal.position[2]=id==='L02'?0:5
    refuse(key,'wrong physical goal',()=>win(changed))
    refuse(key,'incomplete first settlement',()=>win(window.slice(1)))
    assert.deepEqual(win(window),log.firstWin)
  }else{
    assert.deepEqual(log.windowFrames,[])
    assert.equal(log.firstWin,undefined)
    assert.deepEqual(log.assessment.failures,[])
  }
  if(test==='blocked-car'){
    assert.equal(moves.length,1)
    const missing=events.filter(e=>e.type!=='pointermove').map((e,j)=>({...e,seq:j+1}))
    refuse(key,'no motion with continuous receipt ids',()=>proof(missing))
    const index=events.findLastIndex(e=>e.type==='pointermove')
    assert(index>0)
    for(const [name,patch] of [['cancel',{type:'pointercancel'}],['capture',{capturedId:'wrong'}],
      ['endpoint',{x:events[index].x+10}],['ownership',{pointerId:-1}]]){
      const changed=events.with(index,{...events[index],...patch})
      refuse(key,name,()=>proof(changed))
    }
    const coalesced=events.filter((e,j)=>e.type!=='pointermove'||j===index).map((e,j)=>({...e,seq:j+1}))
    assert.equal(proof(coalesced)[0].received,1)
    assert.deepEqual(proof(events),moves)
  }
  results.push({key,settlements:+solver,inputs:events.length,segments:moves.length,
    log:digest(input(key+'.json')),trace:digest(bytes)})
}
assert.equal(expected.size,0)
assert.equal(results.filter(r=>r.settlements).length,42)
assert.equal(challenges.length,114)
const sum=k=>results.reduce((total,r)=>total+r[k],0)
const totals={cases:results.length,inputs:sum('inputs'),segments:sum('segments'),
  wins:sum('settlements'),rejected:challenges.length}
const outputRecord={version:1,totals,summary:digest(input('results.json')),plan:digest(input('matrix.json')),results,challenges}
writeFileSync(output,JSON.stringify(outputRecord,null,2)+'\n',{flag:'wx'})
console.log(totals)
