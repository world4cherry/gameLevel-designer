// Local development fixtures only. The failure cases exercise the runner's exit
// code and saved evidence. No published level or external QA data is read.
import {strict as assert} from 'node:assert'
import {spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'

mkdirSync('evidence',{recursive:true})
const root=mkdtempSync('evidence/replay-smoke-')
const levels=root+'/external levels'
const id='probe.toggle',target='button.1'
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
function fixture(revision:number,broken=false,initial=false){
  const dir=levels+'/'+id+'/'+revision
  mkdirSync(dir,{recursive:true})
  const write=(name:string,data:object)=>writeFileSync(dir+'/'+name+'.json','\uFEFF'+JSON.stringify(data))
  const common={schemaVersion:1,seed:42,revision}
  write('level',{...common,id,scene:{template:'studio@1',gravity:[0,-9.81,0]},zones:[],
    objects:[{id:target,prefab:'box@1',position:[0,.5,0],physics:{type:'kinematic'},
      behaviors:[{type:'click',action:'toggle',initial}]},
      ...(broken?[{id:'front',prefab:'box@1',position:[0,1.8,1],physics:{type:'kinematic'}}]:[])],
    winCondition:{type:'compare',property:'on',target,op:'==',value:true},
    onWin:[{type:'showSuccess'}]})
  write('solution',{...common,levelId:id,timeoutMs:4000,steps:[
    {type:'wait',durationMs:180,timeoutMs:1500},
    ...(initial?[]:[{type:'click',target,durationMs:30,timeoutMs:1500}])]})
  const expected={raw:{'objects/button.1/on':false,'objects/button.1/position/1':.51,
    'objects/button.1/alive':true},tolerance:.02,settlements:0}
  const idle={id:'idle',initial:'reset',source:'author',steps:[],observeMs:200,expected}
  const cases=broken?[
    {...idle,id:'missing',expected:{...expected,raw:{'objects/button.1/missing':false}}},
    {...idle,id:'wrong',expected:{...expected,raw:{'objects/button.1/on':0}}},
    {...idle,id:'step',steps:[{type:'wait',durationMs:200,timeoutMs:30}]},
    {...idle,id:'blocked',steps:[{type:'click',target,durationMs:20,timeoutMs:1500}]},
    {...idle,id:'covered',steps:[{type:'down',target,durationMs:0,timeoutMs:1500}]},
    {...idle,id:'empty',steps:[{type:'click',x:20,y:400,durationMs:30,timeoutMs:1500}]},
    idle
  ]:[idle,...['click','release'].map(action=>({
    ...idle,id:action,observeMs:1,
    steps:(action==='click'?['click']:['down','up']).map(type=>({type,target,durationMs:0,timeoutMs:1500})),
    expected:{raw:{'objects/button.1/on':true},tolerance:0,settlements:1}
  }))]
  write('acceptance',{...common,levelId:id,cases})
}

function run(exit:number,...args:string[]){
  const child=spawnSync(process.execPath,['--import','tsx','tools/replay.ts','--levels',levels,...args],
    {encoding:'utf8',timeout:90000})
  process.stdout.write(child.stdout)
  process.stderr.write(child.stderr)
  if(child.error) throw child.error
  assert.equal(child.status,exit)
  const dir=child.stdout.split(/\r?\n/)[0]
  const summary=read(dir+'/summary.json')
  assert.deepEqual(summary.errors,[])
  return summary.cases.map((entry:{path:string})=>{
    const report=read(entry.path)
    assert.ok(report.evidence.every((path:string)=>existsSync(path)))
    assert.ok(report.evidence.some((path:string)=>path.endsWith('.png')))
    const trace=read(report.evidence[0])
    assert.ok(trace.frames.length>1)
    assert.ok(trace.requests.every((r:any)=>r.status===200&&!/acceptance|solution/.test(r.path)))
    assert.deepEqual(trace.input,report.actual.samples)
    if(trace.seed!==undefined){
      assert.equal(trace.seed,report.seed)
      if(report.caseId==='solve'&&report.result==='通过'){
        assert.equal(trace.presentation.history.at(-1).pageShown,true)
        assert.ok(Number.isFinite(trace.presentation.started))
        assert.equal(trace.input[0].pointerType,report.device.endsWith('touch')?'touch':'mouse')
        assert.ok(Number.isInteger(trace.input[0].pointerId))
      }
    }
    return report
  })
}

fixture(7)
const passed=run(0,'--all','--mode','both','--seed','43','--offset-x','4')
assert.equal(passed.length,8)
for(const r of passed){
  assert.equal(r.result,'通过')
  assert.equal(r.seed,43)
  assert.equal(r.revision,7)
  if(r.caseId==='solve'){
    const center=r.device.endsWith('touch')?195:640
    assert.equal(r.input[0].x,center+4)
    assert.equal(r.actual.samples[0].hitId,target)
    assert.equal(r.actual.settlements,1)
  }else if(r.caseId==='idle') assert.equal(r.actual.raw['objects/button.1/on'],false)
  else {
    assert.equal(r.actual.raw['objects/button.1/on'],true)
    assert.equal(r.actual.samples.at(-1).type,'pointerup')
    assert.ok(r.actual.tick>r.actual.samples.at(-1).tick)
  }
}
assert.equal(read(levels+'/'+id+'/7/level.json').seed,42)
const timeout=run(1,'--id',id,'--revision','7','--timeout-ms','50','--case','solution')
assert.deepEqual(timeout.map((r:any)=>r.errorCode),['E_TIMEOUT'])
fixture(8,true)
const checked=run(1,'--id',id,'--revision','8','--case','author')
assert.deepEqual(checked.map((r:any)=>r.errorCode),['E_ASSERT','E_ASSERT','E_TIMEOUT','E_HIT','E_HIT',null,null])
assert.equal(checked[3].actual.samples[0].hitId,'front')
assert.equal(checked[4].actual.samples[0].hitId,'front')
assert.equal(checked[5].actual.samples[0].hitId,null)
assert.match(checked[0].failures[0],/\/expected\/raw\/objects~1button.1~1missing/)
fixture(9,false,true)
const auto=run(1,'--id',id,'--revision','9','--case','solution')
assert.equal(auto[0].errorCode,'E_INTERACTION')
assert.equal(auto[0].actual.settlements,1)
console.log('Replay smoke OK',root)
