// Camera acceptance is separate from both the CT and AC scores.
import {run,sizes,sample,store} from './browser.mjs'
import {controls,state,trace,perform} from './actions.mjs'
import {movementProof,firstWinProof} from './play-proof.mjs'
import {profiles} from '../../workshop/experiments/lens-comparison/cases.mjs'
import {assess} from '../../workshop/tools/replay-core.ts'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'

const [file,destination,selection='.*']=process.argv.slice(2)
const matrix=[]
function row(id,code,[width,height],yaw,trial,negative){
  const test=negative?.id??'solve'
  const key=[id,code,trial?'same':'own',width,Math.abs(yaw),test].join('-')
  matrix.push({key,id,code,test,width,height,touch:width!==1280,yaw,trial,
    steps:negative?.steps??sample(id,'solution').steps,observeMs:negative?.observeMs,
    expected:negative?.expected??{raw:{},settlements:1,tolerance:0}})
}
for(const id of ['L01','L02','L03']){
  for(const code of ['A','B','C'])for(const size of sizes.slice(0,2)){
    for(const yaw of id==='L03'?[0]:[0,-45])row(id,code,size,yaw,true)
  }
  for(const size of sizes)row(id,'C',size,0,false)
}
for(const id of ['L01','L02','L03'])for(const code of ['C','A','B'])for(const size of sizes.slice(0,2))
  for(const sampleCase of sample(id,'acceptance').cases)row(id,code,size,0,false,sampleCase)
assert.equal(matrix.length,102)
assert.equal(new Set(matrix.map(c=>c.key)).size,matrix.length)

// Verify what the canvas actually received, independently of the planned moves.
// A tap lost to the HUD must not satisfy a negative test by leaving the scene idle.
async function verifyGame(page,evidence){
  const {id,actions,steps,touch,expected}=evidence
  const {frames,received,input,windowFrames}=await page.evaluate(()=>{
    const {raw,input,frames}=window.observe()
    const first=frames.findIndex(f=>f.events>0)
    // Retain the physical hold window, including the speeds and flags that
    // the compact all-game trace omits. Never infer success from the dialog.
    const windowFrames=first<0?[]:frames.slice(Math.max(0,first-(raw.id==='L03'?0:29)),first+1)
      .map(({tick,events,inZone,objects})=>({tick,events,inZone,objects:objects.map(o=>{
        const {id,position,rotation,alive,enabled,resetting,dragging,locked,velocity,angularVelocity}=o
        return {id,position,rotation,alive,enabled,resetting,dragging,locked,velocity,angularVelocity}
      })}))
    return {frames:frames.map((f,i)=>i===frames.length-1?f:{tick:f.tick,events:f.events}),
      received:raw.received,input,windowFrames}
  })
  const edges=input.filter(e=>e.type==='pointerdown'||e.type==='pointerup')
  const result=evidence.assessment=assess(frames,expected)
  evidence.receipt={received,edges}
  evidence.windowFrames=windowFrames
  assert.deepEqual(result.failures,[])
  evidence.receipt.moves=movementProof(evidence,received,input)
  if(evidence.test==='solve')
    evidence.firstWin=firstWinProof(id,input,windowFrames,result.actual.firstSettlementTick)
  const types=steps.flatMap(s=>s.type==='click'?['pointerdown','pointerup']:
    s.type==='down'||s.type==='up'?['pointer'+s.type]:[])
  assert.deepEqual(edges.map(e=>e.type),types)
  let previous
  const starts=actions.filter(a=>a.step.type==='down'||a.step.type==='click')
  assert.equal(starts.length,Math.ceil(types.length/2))
  for(const [i,a] of starts.entries()){
    const down=edges[i*2],up=edges[i*2+1]
    assert.equal(down.pointerType,touch?'touch':'mouse')
    assert.equal(down.hitId,a.step.target??null)
    if(up){
      assert.equal(up.pointerId,down.pointerId)
      assert.equal(up.pointerType,down.pointerType)
      assert(up.seq>down.seq)
      assert.equal(up.capturedId,a.step.target??null)
    }
    if(id==='L03'){
      const actual=[down.x,down.y]
      assert.deepEqual([up.x,up.y],actual)
      assert(actual.every((v,k)=>Math.abs(v-a.xy[k])<=.51))
      if(a.step.repeat)assert.deepEqual(actual,previous)
      previous=actual
    }
  }
}

await run(destination,async({dir,open,info})=>{
  const selected=matrix.filter(c=>new RegExp(selection).test(c.key))
  assert(selected.length>0)
  store(dir,'matrix.json',selected)
  for(const config of selected){
    const {key,id,code,test,yaw,trial,touch}=config
    const evidence={...config,actions:[],inputs:[]}
    const {page,errors}=await open({...config,file:trial?resolve(file):undefined})
    const control=await controls(page,touch,evidence.inputs)
    const shot=tag=>page.screenshot({path:join(dir,key+'-'+tag+'.png')})
    try{
      if(yaw)await control.button('[data-yaw="'+yaw+'"]')
      await page.waitForTimeout(220)
      const start=evidence.start=await state(page)
      assert.equal(start.raw,id)
      assert.equal(start.framing.profile,profiles[code])
      assert.equal(start.framing.uniform,trial)
      assert(start.viewReady)
      assert.equal(start.orbit?.yaw??0,yaw)
      assert.equal(start.orbit?.zoom??1,1)
      await shot('start')
      await perform(page,evidence,control)
      if(test==='solve'){
        await page.waitForFunction(()=>!!document.querySelector('dialog[open]'),null,{timeout:5400})
        const message=evidence.message=await page.locator('dialog[open]').textContent()
        assert(message.includes('挑战成功')&&message.includes(sample(id).onWin[0].message),message)
        if(id==='L02')assert.match(message,/共 10 步/)
      }else{
        await page.waitForTimeout(Math.max(1250,config.observeMs))
        const after=await state(page)
        assert.equal(await page.locator('dialog[open]').count(),0)
        assert(!after.show&&!after.status.includes('达成')&&!after.status.includes('失败'),after.status)
        if(test.startsWith('held-'))assert(after.grab)
        if(test==='blocked-car')assert(await page.locator('#undo-rail').isDisabled())
        if(test==='background')assert.match(after.status,/0\s*\/\s*2/)
        if(test==='one-only'||test==='same-spot')assert.match(after.status,/1\s*\/\s*2/)
      }
      await verifyGame(page,evidence)
      evidence.end=await state(page)
      assert.deepEqual(evidence.end.orbit,start.orbit)
      assert.deepEqual(errors,[])
      evidence.pass=true
    }catch(e){
      evidence.failure=e.stack
      console.log(key,e.message.slice(0,280))
    }finally{
      await shot('end')
      await trace(page,join(dir,key+'.json.gz'))
      evidence.last=await state(page)
      store(dir,key+'.json',evidence)
      info.cases.push({key,pass:!!evidence.pass,status:evidence.last.status,error:evidence.failure,errors})
      await page.close()
    }
    console.log(info.cases.length,key,evidence.pass?'PASS':'FAIL')
    if(!evidence.pass&&info.cases.filter(c=>!c.pass).length>=3)break
  }
  assert.equal(info.cases.filter(c=>c.pass).length,selected.length)
})
