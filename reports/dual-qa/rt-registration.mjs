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
const digest=b=>createHash('sha256').update(b).digest('hex')
const eq=assert.deepStrictEqual
const config='experiments/touch-environment.json'

export function registration(directory=original){
  const raw=readFileSync(join(directory,'plan.json'))
  const planHash=digest(raw)
  const legacy=planHash===initial
  if(!legacy&&planHash!==integration)eq(planHash,revision,'untrusted QA registration')
  const baseline=legacy?raw:readFileSync(join(original,'plan.json'))
  eq(digest(baseline),initial,'parent registration')
  const protocol=JSON.parse(baseline)
  const matrix=readFileSync(join(legacy?directory:original,'rt.json'))
  eq(digest(matrix),protocol.RT,'RT matrix')
  let overlay
  if(!legacy){
    overlay=JSON.parse(raw)
    eq([overlay.schemaVersion,overlay.parent,overlay.RT],[planHash===integration?3:2,initial,protocol.RT])
    if(planHash===integration){
      const parent=readFileSync(join(original,'../rt-data-v2/plan.json'))
      eq(digest(parent),revision,'previous registration')
      eq(overlay.predecessor,revision)
      eq(overlay.environment,JSON.parse(parent).environment)
      eq(overlay.configuration,JSON.parse(parent).configuration)
      assert.match(overlay.commit,/^[a-f0-9]{40}$/)
    }
    protocol.environment.version=overlay.environment.engineering
  }
  const commit=overlay?.commit??'ed3aaba9b199a289120be27162e137cb1cd51f0e'
  return {planHash,protocol,expected:JSON.parse(matrix),overlay,commit}
}

export function bindCandidate(reg,work){
  const {protocol,overlay}=reg
  const bytes=readFileSync(resolve(work,'../../candidate.json'))
  const receipt=JSON.parse(bytes)
  const {version,mask,browser}=protocol.environment
  eq(receipt.kind,'engineering','engineering only')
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
  if(reg.overlay?.commit)eq([JSON.parse(data).source?.commit,JSON.parse(data).source?.dirty],[reg.commit,true],'CT baseline')
  return pin
}

export function verifySeal(reg,candidate,seal){
  eq(seal.planHash,reg.planHash,'seal registration')
  eq(seal.candidate,candidate,'sealed candidate')
  eq(seal.edge,reg.protocol.environment.version,'sealed browser')
  if(reg.overlay?.commit)eq([seal.commit,seal.dirty],[reg.commit,true],'sealed baseline')
  if(reg.overlay)assert(Date.parse(seal.at)>=Date.parse(reg.overlay.registeredAt),'late registration')
}
