// Offline checks. No browser, system clock or live evidence directory.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {registration,bindCandidate,bindCT,verifySeal,verifyOverlay,verifyPinnedFiles} from './rt-registration.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
const revised=join(root,'rt-data-v2')
const old=registration(),now=registration(revised)
const edge=now.protocol.environment.version,previous=old.protocol.environment.version
const config='experiments/touch-environment.json'
const hash=b=>createHash('sha256').update(b).digest('hex')
const eq=assert.deepStrictEqual

test('clean rebuild and camera overlay inherit all controls; only the pinned source state can score',t=>{
  const clean=registration(join(root,'rt-data-v4')),camera=registration(join(root,'rt-data-v5'))
  eq(clean.overlay.predecessor,registration(join(root,'rt-data-v3')).planHash)
  eq(camera.overlay.predecessor,clean.planHash)
  eq(clean.dirty,false)
  eq(camera.dirty,true)
  const {work,dir,receipt,seal}=fixture(t)
  const path='evidence/ct-mock'
  for(const [reg,other] of [[clean,camera],[camera,clean]]){
    eq(reg.protocol,now.protocol)
    eq(reg.expected,now.expected)
    eq(reg.commit,'bad2695358d081040821f8733a38bf33e9c67dcb')
    const source={commit:reg.commit,dirty:reg.dirty}
    const put=(metadata)=>{
      const bytes=JSON.stringify({browser:edge,source:metadata})
      writeFileSync(join(work,path,'plan.json'),bytes)
      return path+' '+hash(bytes)
    }
    const good=put(source)
    const candidate=metadata=>{
      const bytes=JSON.stringify({...receipt,...metadata})
      writeFileSync(join(dir,'candidate.json'),bytes)
      return hash(bytes)
    }
    const pin=candidate(source)
    const bound={...seal,at:reg.overlay.registeredAt,planHash:reg.planHash,...source,candidate:pin}
    eq(bindCT(reg,work,good),good.split(' ')[1])
    eq(bindCandidate(reg,work),pin)
    verifySeal(reg,pin,bound)
    assert.throws(()=>verifySeal(other,pin,bound),/seal registration/)
    assert.throws(()=>bindCandidate(other,work),/candidate baseline/)
    assert.throws(()=>bindCT(other,work,good),/CT baseline/)
    for(const edited of [{commit:now.commit},{dirty:!reg.dirty},{dirty:undefined}]){
      const wrong={...source,...edited}
      candidate(wrong)
      assert.throws(()=>bindCandidate(reg,work),/candidate baseline/)
      assert.throws(()=>bindCT(reg,work,put(wrong)),/CT baseline/)
      assert.throws(()=>verifySeal(reg,pin,{...bound,...edited}),/sealed baseline/)
    }
  }
})

const cameraFiles=[
  'workshop/contracts/Level.schema.json','workshop/player/camera-projection.ts',
  'workshop/player/camera-framing.ts','workshop/player/camera-frame.ts',
  'workshop/player/stage.ts','workshop/player/input.ts','workshop/tools/framing-audit.ts',
  'workshop/experiments/lens-comparison/build.mjs'
]

test('the registered overlay covers every modified and new path exactly once',()=>{
  const clean=registration(join(root,'rt-data-v4')),camera=registration(join(root,'rt-data-v5'))
  const paths=[...cameraFiles,'workshop/tools/kit-inspection.ts','25-三维相机专项评审与需求规格.md',
    'reports/camera-qa/plan.json','reports/dual-qa/rt-data-v5/plan.json','reports/dual-qa/rt-seal.mjs']
  const rows=paths.map(name=>({name})).reverse()
  verifyOverlay(clean,[],[])
  verifyOverlay(camera,rows,paths,[...paths,'.cache/lens-1226/attempt.json','reports/camera-qa/runs/trace.json',
    'workshop/.cache/private.json','reports/dual-qa/review.json','reports/camera-qa/shot.png'])
  assert.throws(()=>verifyOverlay(camera,[],[]))
  assert.throws(()=>verifyOverlay(clean,rows,paths))
  assert.throws(()=>verifyOverlay(camera,rows,[...paths,'unexpected'],paths))
  assert.throws(()=>verifyOverlay(camera,[...rows,...rows],paths,paths))
})

test('v5 rejects a partial copy even when its pin and candidate have exactly the same paths',()=>{
  const camera=registration(join(root,'rt-data-v5'))
  const verify=(paths,source)=>verifyOverlay(camera,paths.map(name=>({name})),paths,source)
  for(const file of ['workshop/tools/kit-inspection.ts','workshop/player/clip.ts','reports/camera-qa/check.mjs',
    'reports/dual-qa/rt-registration.test.mjs','reports/camera-qa/stress-plan.json','26-三维相机专项验收标准.md']){
    assert.throws(()=>verify(cameraFiles,[...cameraFiles,file]),/main overlay/)
    assert.throws(()=>verify([...cameraFiles,file],cameraFiles),/main overlay/)
  }
  assert.throws(()=>verify(cameraFiles),/independent main/)
  const doc=['workshop/contracts/README.md']
  assert.throws(()=>verify(doc,doc),/camera implementation/)
  for(const missing of cameraFiles){
    const partial=cameraFiles.filter(name=>name!==missing)
    assert.throws(()=>verify(partial,partial),/camera implementation/,missing)
    verify(cameraFiles,cameraFiles)
  }
})

test('integration binds both tracks to the pending snapshot without changing RT cases or gates',t=>{
  const reg=registration(join(root,'rt-data-v3'))
  eq(reg.protocol,now.protocol)
  eq(reg.expected,now.expected)
  eq(reg.commit,'06b631fce836bc85cade11778ab958fecb2e28fb')
  const {work,seal}=fixture(t)
  const good={...seal,at:reg.overlay.registeredAt,planHash:reg.planHash,commit:reg.commit,dirty:true}
  verifySeal(reg,good.candidate,good)
  for(const source of [{commit:now.commit,dirty:true},{commit:reg.commit,dirty:false},{commit:reg.commit,dirty:true}]){
    const bytes=JSON.stringify({browser:edge,source})
    writeFileSync(join(work,'evidence/ct-mock/plan.json'),bytes)
    const verify=()=>bindCT(reg,work,'evidence/ct-mock '+hash(bytes))
    if(source.commit===reg.commit&&source.dirty)eq(verify(),hash(bytes))
    else{
      assert.throws(verify,/CT baseline/)
      assert.throws(()=>verifySeal(reg,good.candidate,{...good,...source}),/sealed baseline/)
    }
  }
})

test('the independently pinned amendment changes only the engineering browser',()=>{
  const expected=structuredClone(old.protocol)
  assert.notEqual(previous,edge)
  expected.environment.version=edge
  eq(now.protocol,expected)
  eq(now.expected,old.expected)
  eq(now.expected.length,336)
  eq(hash(readFileSync(join(root,'../../workshop',config))),now.overlay.configuration)
})

function fixture(t){
  const tmp=mkdtempDisposableSync(join(tmpdir(),'dual-reg-'))
  t.after(()=>tmp.remove())
  const dir=tmp.path,work=join(dir,'src/workshop')
  mkdirSync(join(work,'experiments'),{recursive:true})
  const source=readFileSync(join(root,'../../workshop',config))
  writeFileSync(join(work,config),source)
  const receipt={kind:'engineering',files:{[config]:hash(source)},
    environment:{system:'win32',arch:'x64',channel:'msedge',mask:4095,ac:1,timerMs:1,version:edge}}
  const bytes=JSON.stringify(receipt)
  writeFileSync(join(dir,'candidate.json'),bytes)
  const path='evidence/ct-mock'
  mkdirSync(join(work,path),{recursive:true})
  const put=browser=>{
    const data=JSON.stringify({browser})
    writeFileSync(join(work,path,'plan.json'),data)
    writeFileSync(join(dir,'planCT.log'),path+' '+hash(data)+'\n')
    return path+' '+hash(data)
  }
  const ct=put(edge)
  const seal={at:now.overlay.registeredAt,planHash:now.planHash,candidate:hash(bytes),edge,ctPlan:ct.split(' ')[1]}
  writeFileSync(join(dir,'seal.json'),JSON.stringify(seal))
  return {work,dir,receipt,source,seal,ct,put}
}

test('registration rejects amended bytes even with the same JSON values',t=>{
  const {dir}=fixture(t)
  writeFileSync(join(dir,'plan.json'),readFileSync(join(revised,'plan.json'),'utf8')+' ')
  assert.throws(()=>registration(dir),/untrusted QA registration/)
})
for(const [field,value] of [['kind','approved'],['version',previous],['version',now.overlay.environment.approved],
  ['mask',2047],['ac',0],['timerMs',2],['files',{}]]){
  test('candidate rejects '+field+'='+JSON.stringify(value),t=>{
    const {receipt,work,dir}=fixture(t)
    eq(bindCandidate(now,work),hash(JSON.stringify(receipt)))
    if(Object.hasOwn(receipt,field))receipt[field]=value
    else receipt.environment[field]=value
    writeFileSync(join(dir,'candidate.json'),JSON.stringify(receipt))
    assert.throws(()=>bindCandidate(now,work),/engineering only|candidate profile|candidate configuration/)
  })
}
test('editing both local profile and candidate receipt cannot redefine QA expectations',t=>{
  const {work,receipt,dir}=fixture(t)
  const fake=JSON.stringify({...now.overlay.environment,approved:edge})
  receipt.files[config]=hash(fake)
  writeFileSync(join(work,config),fake)
  writeFileSync(join(dir,'candidate.json'),JSON.stringify(receipt))
  assert.throws(()=>bindCandidate(now,work),/source registration/)
})
test('original registration cannot be used for new source even if the receipt claims an old browser',t=>{
  const {work,receipt,dir}=fixture(t)
  receipt.environment.version=previous
  delete receipt.files[config]
  writeFileSync(join(dir,'candidate.json'),JSON.stringify(receipt))
  assert.throws(()=>bindCandidate(old,work),/legacy scope only/)
})
test('CT rejects stale plan bytes and drift even if supplied a new digest',t=>{
  const {ct,work,put,seal}=fixture(t)
  eq(bindCT(now,work,ct),seal.ctPlan)
  const stale=put(previous)
  assert.throws(()=>bindCT(now,work,ct),/CT plan digest/)
  assert.throws(()=>bindCT(now,work,stale),/CT browser/)
})
test('sealed browser, plan, candidate and registration time remain bound',t=>{
  const {seal}=fixture(t)
  verifySeal(now,seal.candidate,seal)
  for(const change of [{edge:previous},{candidate:'bad'},{planHash:old.planHash},{at:'2000-01-01'}])
    assert.throws(()=>verifySeal(now,seal.candidate,{...seal,...change}),/sealed|registration/)
})
test('RT entry rechecks the independent registration and CT on every invocation',t=>{
  const {dir,seal,put}=fixture(t)
  const run=()=>spawnSync(process.execPath,[join(root,'rt-base.mjs'),dir,dir,revised,dir],{encoding:'utf8'})
  const ok=run()
  eq(ok.status,0,ok.stderr)
  writeFileSync(join(dir,'seal.json'),JSON.stringify({...seal,edge:previous}))
  assert.match(run().stderr,/sealed browser/)
  writeFileSync(join(dir,'seal.json'),JSON.stringify(seal))
  put(previous)
  assert.match(run().stderr,/CT browser/)
})

const v6=join(root,'rt-data-v6'),author=registration(v6)
const required=author.overlay.requiredChanges
const pins=paths=>paths.map(name=>({name,sha:hash(name)}))

test('v6 pins the author baseline and inherits the complete engineering protocol',()=>{
  const camera=registration(join(root,'rt-data-v5'))
  eq(author.overlay.predecessor,camera.planHash)
  eq(author.overlay.parent,old.planHash)
  eq(author.protocol,camera.protocol)
  eq(author.expected,old.expected)
  eq(author.expected.length,336)
  eq(author.overlay.environment,{schemaVersion:1,engineering:'159.0.4402.78',approved:'159.0.4402.55'})
  eq([author.overlay.schemaVersion,author.commit,author.dirty],[6,'c667e3bb3f9c3ff2236c03a53f73e61a9647cb7b',true])
})

test('v6 rejects a rewritten plan, including byte-only changes',t=>{
  const {dir}=fixture(t)
  const bytes=readFileSync(join(v6,'plan.json'),'utf8')
  for(const rewrite of [bytes+' ',bytes.replace(author.commit,now.commit),bytes.replace(edge,previous),
    JSON.stringify({...author.overlay,requiredChanges:[]})]){
    writeFileSync(join(dir,'plan.json'),rewrite)
    assert.throws(()=>registration(dir),/untrusted QA registration/)
  }
})

test('v6 requires matching main, candidate and pin paths with no camera or report exclusions',()=>{
  verifyOverlay(author,pins(required).reverse(),required,[...required].reverse())
  assert.throws(()=>verifyOverlay(author,pins(required),required),/independent main/)
  assert.throws(()=>verifyOverlay(author,[],[],[]),/working tree state/)
  for(const other of ['reports/author-trial-preparation.md','reports/dual-qa/extra.json',
    'workshop/experiments/author-admission/new.py','06-全新文档.md','other/path with spaces.txt']){
    const full=[...required,other]
    verifyOverlay(author,pins(full),full,full)
    assert.throws(()=>verifyOverlay(author,pins(required),required,full),/main overlay/)
    assert.throws(()=>verifyOverlay(author,pins(full),full,required),/main overlay/)
    assert.throws(()=>verifyOverlay(author,pins(required),full,full),/pending paths/)
    assert.throws(()=>verifyOverlay(author,pins(full),required,required),/pending paths/)
  }
})

test('v6 rejects jointly omitted author changes, repeated paths and malformed pins',()=>{
  for(const omitted of required){
    const partial=required.filter(p=>p!==omitted)
    assert.throws(()=>verifyOverlay(author,pins(partial),partial,partial),/missing author change/,omitted)
  }
  const duplicate=[...required,required[0]]
  assert.throws(()=>verifyOverlay(author,pins(duplicate),duplicate,duplicate),/duplicate pending path/)
  const bad=pins(required)
  bad[0]=bad[1]
  assert.throws(()=>verifyOverlay(author,bad,required,required),/pending paths/)
  for(const sha of ['0'.repeat(63),'x'.repeat(64),'',undefined]){
    bad[0]={name:required[0],sha}
    assert.throws(()=>verifyOverlay(author,bad,required,required),/invalid change digest/)
  }
})

test('pin binds the bytes of both copies even when names or both sets of bytes agree',t=>{
  const {dir,work}=fixture(t)
  const name='工程 change.txt',pin=[{name,sha:hash('sealed').toUpperCase()}]
  const verify=()=>verifyPinnedFiles(pin,dir,work)
  for(const tree of [dir,work])writeFileSync(join(tree,name),'sealed')
  verify()
  writeFileSync(join(dir,name),'drift')
  assert.throws(verify,/main file/)
  writeFileSync(join(work,name),'drift')
  assert.throws(verify,/candidate file/)
  writeFileSync(join(dir,name),'sealed')
  assert.throws(verify,/candidate file/)
  writeFileSync(join(work,name),'sealed')
  verify()
})

test('v6 candidate, CT and seal cannot substitute camera, clean or approved identities',t=>{
  const {dir,work,receipt,seal}=fixture(t)
  const source={commit:author.commit,dirty:true},path='evidence/ct-mock'
  const bind=(claims,kind='engineering',version=edge)=>{
    writeFileSync(join(dir,'candidate.json'),JSON.stringify({...receipt,...claims,kind,
      environment:{...receipt.environment,version}}))
    return bindCandidate(author,work)
  }
  const ct=(claims,browser=edge)=>{
    const bytes=JSON.stringify({source:claims,browser})
    writeFileSync(join(work,path,'plan.json'),bytes)
    return bindCT(author,work,path+' '+hash(bytes))
  }
  const candidate=bind(source)
  const valid={...seal,...source,candidate,at:author.overlay.registeredAt,planHash:author.planHash,ctPlan:ct(source)}
  verifySeal(author,candidate,valid)
  const camera=registration(join(root,'rt-data-v5'))
  for(const drift of [{commit:camera.commit},{dirty:false},{dirty:undefined}]){
    const claims={...source,...drift}
    assert.throws(()=>bind(claims),/candidate baseline/)
    assert.throws(()=>ct(claims),/CT baseline/)
    assert.throws(()=>verifySeal(author,candidate,{...valid,...drift}),/sealed baseline/)
  }
  const approved=author.overlay.environment.approved
  assert.throws(()=>bind(source,'approved',approved),/engineering only/)
  assert.throws(()=>bind(source,'engineering',approved),/candidate profile/)
  assert.throws(()=>ct(source,approved),/CT browser/)
  for(const drift of [{planHash:camera.planHash},{edge:approved},{candidate:'bad'},{at:camera.overlay.registeredAt}])
    assert.throws(()=>verifySeal(author,candidate,{...valid,...drift}),/sealed|registration/)
})
