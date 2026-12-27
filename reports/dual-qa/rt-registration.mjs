// Only an independently reviewed registration may select an engineering browser.
// The host, candidate, seal and recorded devices are all claims to verify.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'

export const original=fileURLToPath(new URL('./rt-data/',import.meta.url))
const initial='f38759f386555c29d712a12007971aacd71ffb226ff10ab2f645b6e80b914d12'
const revision='a78726acf3645962aea78054f1cfeee0785b1cb4c1b69e1a4d83965bd3639ef3'
const integration='68f774b6a8f61e83ab3c9fa64e66921ab18207f6d8d77c20f9d39acf8911e959'
const clean='f7735c782a7b391e3a4ba2880d70b01136d40d95429707c63c3be82a66cb5e1e'
const camera='3d2d78c047502e056f27f2d1d60e5110e3091b871d78e10ca17c3a69208e4ecd'
const author='49e3e3e15a8c28727b0bb9fca6bb14ee336e1e124337ca66e6a9dfe413f81965'
const registrations=[initial,revision,integration,clean,camera,author]
const digest=b=>createHash('sha256').update(b).digest('hex')
const eq=assert.deepStrictEqual
const config='experiments/touch-environment.json'

export function registration(directory=original){
  const raw=readFileSync(join(directory,'plan.json'))
  const planHash=digest(raw)
  const legacy=planHash===initial
  const version=registrations.indexOf(planHash)+1
  assert(version>0,'untrusted QA registration')
  const baseline=legacy?raw:readFileSync(join(original,'plan.json'))
  eq(digest(baseline),initial,'parent registration')
  const protocol=JSON.parse(baseline)
  const matrix=readFileSync(join(legacy?directory:original,'rt.json'))
  eq(digest(matrix),protocol.RT,'RT matrix')
  let overlay
  if(!legacy){
    overlay=JSON.parse(raw)
    eq([overlay.schemaVersion,overlay.parent,overlay.RT],[version,initial,protocol.RT])
    // Check every pinned predecessor independently of candidate-supplied
    // metadata. Earlier plans retain their original bytes and interpretation.
    let child=overlay
    for(let v=version-1;v>=2;v--){
      const bytes=readFileSync(join(original,'../rt-data-v'+v+'/plan.json'))
      eq(digest(bytes),registrations[v-1],'previous registration')
      const parent=JSON.parse(bytes)
      eq(child.predecessor,registrations[v-1])
      eq(child.environment,parent.environment)
      eq(child.configuration,parent.configuration)
      assert(Date.parse(child.registeredAt)>=Date.parse(parent.registeredAt),'registration chronology')
      assert.match(child.commit,/^[a-f0-9]{40}$/)
      child=parent
    }
    if(version>=4)eq(overlay.dirty,version===5||version===6,'registered baseline')
    protocol.environment.version=overlay.environment.engineering
  }
  const commit=overlay?.commit??'ed3aaba9b199a289120be27162e137cb1cd51f0e'
  return {planHash,protocol,expected:JSON.parse(matrix),overlay,commit,dirty:overlay?.dirty??true}
}

// V5 takes its change list from main independently of the copy operation.
// The QA directories also hold outputs. Only their source and plans are inputs.
const lensInputs=[
  'workshop/contracts/Level.schema.json','workshop/player/camera-projection.ts',
  'workshop/player/camera-framing.ts','workshop/player/camera-frame.ts',
  'workshop/player/stage.ts','workshop/player/input.ts','workshop/tools/framing-audit.ts',
  'workshop/experiments/lens-comparison/build.mjs'
]
function cameraInput(name){
  if(name.split('/').includes('.cache'))return false
  return /^(workshop|production|art-review)\//.test(name)||
    /^(01|02|05|21|25|26|27)-[^/]+\.md$/.test(name)||
    /^reports\/(camera-qa|dual-qa)\/([^/]+\.(mjs|py|html)|(rt-)?README\.md|fixture\.md|(stress-)?plan\.json|rt-data-v[45]\/plan\.json)$/.test(name)
}

export function verifyOverlay(reg,pin,paths,mainPaths){
  if(reg.overlay?.schemaVersion>=4){
    eq(paths.length>0,reg.dirty,'working tree state')
    eq(pin.map(x=>x.name).sort(),[...paths].sort(),'pending paths')
  }
  if(reg.overlay?.schemaVersion===5){
    assert(Array.isArray(mainPaths),'independent main working tree required')
    const expected=mainPaths.filter(cameraInput)
    eq([...paths].sort(),expected.sort(),'main overlay')
    for(const name of lensInputs)assert(expected.includes(name),'missing camera implementation '+name)
  }
  if(reg.overlay?.schemaVersion===6){
    // v6 has no output or directory exclusions. All reports added before
    // sealing are source inputs, including files outside the camera scope.
    assert(Array.isArray(mainPaths),'independent main working tree required')
    eq([...paths].sort(),[...mainPaths].sort(),'main overlay')
    const names=new Set(mainPaths)
    eq(names.size,mainPaths.length,'duplicate pending path')
    for(const name of reg.overlay.requiredChanges)assert(names.has(name),'missing author change '+name)
    for(const {sha} of pin)assert.match(sha,/^[a-f0-9]{64}$/i,'invalid change digest')
  }
}

export function verifyPinnedFiles(files,main,copy){
  for(const {name,sha} of files){
    eq(digest(readFileSync(join(copy,name))),sha.toLowerCase(),'candidate file '+name)
    eq(digest(readFileSync(join(main,name))),sha.toLowerCase(),'main file '+name)
  }
}

export function bindCandidate(reg,work){
  const {protocol,overlay}=reg
  const bytes=readFileSync(resolve(work,'../../candidate.json'))
  const receipt=JSON.parse(bytes)
  const {version,mask,browser}=protocol.environment
  eq(receipt.kind,'engineering','engineering only')
  if(overlay?.schemaVersion>=4)
    eq([receipt.commit,receipt.dirty],[reg.commit,reg.dirty],'candidate baseline')
  eq(receipt.environment,{system:'win32',arch:'x64',channel:browser,mask,ac:1,timerMs:1,version},
    'candidate profile')
  const file=join(work,config)
  if(overlay){
    const data=readFileSync(file)
    eq(digest(data),overlay.configuration,'source registration')
    eq(JSON.parse(data),overlay.environment,'source versions')
    eq(receipt.files[config],overlay.configuration,'candidate configuration')
  }else{
    eq(existsSync(file),false,'legacy scope only')
    eq(receipt.files[config],undefined,'legacy receipt only')
  }
  return digest(bytes)
}

export function bindCT(reg,work,record){
  const [path,pin,...extra]=record.trim().split(' ')
  eq(extra.length,0)
  assert.match(path,/^evidence\/ct-[\w-]+$/)
  const data=readFileSync(join(work,path,'plan.json'))
  eq(digest(data),pin,'CT plan digest')
  eq(JSON.parse(data).browser,reg.protocol.environment.version,'CT browser')
  if(reg.overlay?.commit)eq([JSON.parse(data).source?.commit,JSON.parse(data).source?.dirty],[reg.commit,reg.dirty],'CT baseline')
  return pin
}

export function verifySeal(reg,candidate,seal){
  eq(seal.planHash,reg.planHash,'seal registration')
  eq(seal.candidate,candidate,'sealed candidate')
  eq(seal.edge,reg.protocol.environment.version,'sealed browser')
  if(reg.overlay?.commit)eq([seal.commit,seal.dirty],[reg.commit,reg.dirty],'sealed baseline')
  if(reg.overlay)assert(Date.parse(seal.at)>=Date.parse(reg.overlay.registeredAt),'late registration')
}
