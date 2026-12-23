// Optional, internal read-only projection. Never grants independent approval.
// Usage matches rt-review.mjs. Run after CT & RT independent checks.
import {eq,assert,json,jsonl,lines,hash,sha,save,identity,dir,o,overlay,planHash} from './rt-base.mjs'
import {powerProof} from './power-proof.mjs'
import {checkExtra} from './extra-proof.mjs'
const seal=json(dir+'/seal.json')
const rt=json(dir+'/review.json')
eq(seal.identities,identity(o))
eq(rt.manifest,seal.identities)
eq(rt.result,'通过')
const step=name=>{
  const rows=jsonl(o.log+'/steps.jsonl').filter(t=>t.step===name)
  eq(rows.length,1)
  eq(rows[0].status,0)
  assert(Date.parse(rows[0].start)>=Date.parse(seal.at))
}
const [where,pin]=lines(o.log+'/planCT.log').at(-1).split(' ')
assert(/^evidence\/ct-[\w-]+$/.test(where))
const path=o.work+'/'+where
eq(hash(path+'/plan.json'),pin)
const report=json(path+'/summary.json')
eq(report.planHash,pin)
eq(hash(path+'/summary.json'),lines(o.log+'/reportCT.log').at(-1).split(' ')[1])
eq(report.observeHash,rt.manifest['dist-test'])
eq(report.buildHash,json(path+'/plan.json').source.controlled)
step('runCT')
step('reportCT')
step('ctReview')
const independent=json(o.log+'/ctReview.log')
eq(independent.pin,pin)
eq(seal.planHash,planHash)
eq(json(path+'/plan.json').browser,seal.edge)
eq(independent.browser,seal.edge)
if(overlay)eq([independent.registration,independent.candidate],[seal.planHash,seal.candidate])
eq(independent.verified,report.entries.flatMap(e=>e.rows).length)
const fixtures=['controlled.test.ts','m1-levels.test.ts','physics.test.ts','productionPhysics.test.ts','world.test.ts']
const digest=data=>sha(JSON.stringify(data))
let ids
const hashes=[]
for(let i=1;i<=3;i++){
  step('logic'+i)
  const f=o.log+'/logic'+i+'.json',suite=json(f)
  hashes.push(hash(f))
  eq(suite.success,true)
  eq(suite.testResults.map(r=>r.name.split(/[\\/]/).at(-1)).sort(),fixtures)
  const names=suite.testResults.flatMap(r=>r.assertionResults.map(x=>{
    eq(x.status,'passed')
    return r.name.split(/[\\/]/).at(-1)+'/'+x.fullName
  })).sort()
  assert(names.length>0)
  eq(names.length,suite.numTotalTests)
  eq(names.length,suite.numPassedTests)
  ids??=names
  eq(names,ids)
}
eq(new Set(hashes).size,3)
const probes=[]
for(const base of [o.probe,o.win]){
  eq(hash(base+'/candidate.json'),seal.candidate)
  const probe=json(base+'/preflight.json')
  assert(probe.pass)
  eq(probe.rows.length,3)
  probes.push(hash(base+'/preflight.json'))
}
const count=(passed,proof)=>({expected:passed,passed,failed:0,blocked:0,proof,code:''})
const logic=count(ids.length*3,digest([pin,ids,hashes]))
const power=powerProof(o.platformRoot,o.log,dir,seal.candidate)
step('extra')
const extra=checkExtra(o.work,o.log,json(path+'/plan.json'))
const environment=count(6,digest([seal.candidate,probes,hash(dir+'/review.json'),power,extra]))
save(dir+'/linked.json',{...report,logic,environment})
console.log(hash(dir+'/linked.json'))
