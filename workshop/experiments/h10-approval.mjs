// Integrator-only rehearsal with the two pre-existing examples. Requires the
// immutable inbox, not the original working directories or their answers.
import assert from 'node:assert/strict'
import {mkdirSync,existsSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {approveIntake,verifyReview,recoverReview} from '../tools/handoff-approval.ts'
import {approvalRoot,loadApproval} from '../tools/approval.ts'
import {measureApproved} from '../tools/batch-budget.ts'
import {guardOutput,verifyDelivery} from '../tools/production.ts'
import {approve} from '../tools/release.ts'
import {tree,manifest,json,file} from '../workbench/catalog/manifest.ts'

const [folder,stage,base]=process.argv.slice(2)
assert(['new','repair','again'].includes(stage))
const root=resolve(folder),registry=resolve(root,'registry'),out=resolve(root,'decision-'+stage)
guardOutput(out)
assert(!existsSync(out))
mkdirSync(out)
const read=p=>json(file(p))
const save=(p,x)=>writeFileSync(resolve(out,p+'.json'),JSON.stringify(x,null,2)+'\n',{flag:'wx'})
const hash=dir=>manifest(tree(dir)).hash
const first=resolve(root,stage==='again'?'decision-repair':'decision-new')
const previous=stage==='new'?null:read(resolve(first,'result.json')).id
const dirs=[resolve(root,'lab-new'),resolve(root,'gallery-'+stage)]
const kits=dirs.map(dir=>resolve(dir,'kit'))
const collection=stage==='new'?79358:79387
const members=dirs.map((dir,i)=>{
  const key=['lab@101',stage==='new'?'gallery@101':stage==='repair'?'gallery@102':'gallery@103'][i]
  const proof=read(resolve(dir,'intake.json')).first.proof
  return {key,proof,classification:'A',reason:'原基座双包复用，隔离样例无扩展',
    random:false,negative:i?['held']:['idle','edge','held'],limits:{}}
})
const plan={base,label:'example-'+stage,previous,actor:'工程集成人',source:'样例集合等额计量演练',
  collection,members,defaultKey:'lab@101'}
save('plan',plan)
const site=resolve(out,'site')
const oldHash=previous?hash(resolve(first,'site')):null
const index=resolve(registry,'h10-approved')
const receiptHash=hash(resolve(registry,'h10-inbox'))
const failures=[]
function refuse(name,action,expected){
  const before=existsSync(index)?hash(index):null
  assert.throws(action,e=>{
    if(!expected.test(String(e)))return false
    failures.push(name)
    return true
  })
  assert.equal(existsSync(index)?hash(index):null,before)
  if(previous)assert.equal(hash(resolve(first,'site')),oldHash)
}
refuse('一字节超额',()=>approveIntake(registry,{...plan,collection:collection-1},kits),/E_BUDGET/)
refuse('错序工具包',()=>approveIntake(registry,plan,[...kits].reverse()),/E_INTAKE|E_BUDGET/)
refuse('遗漏反例',()=>approveIntake(registry,{...plan,members:[{...members[0],negative:['idle']},members[1]]},kits),/E_REVIEW.*plan/)
if(previous){
  refuse('父版缺失',()=>approveIntake(registry,{...plan,previous:null},kits),/E_REVIEW.*orphan/)
  refuse('同修订不同父批',()=>approveIntake(registry,{...plan,
    previous:read(resolve(root,'gallery-new/approval.json')).id},kits),/ENOENT|E_REVIEW/)
}
const id=approveIntake(registry,plan,kits)
const {review,chain}=verifyReview(id)
assert.equal(approveIntake(registry,plan,kits),id)
assert.equal(chain.length,stage==='again'?3:previous?2:1)
const a=loadApproval(id)
assert.deepEqual(a.members.map(m=>m.key),members.map(m=>m.key))
const meter=measureApproved(id,{source:plan.source,approval:id,defaultKey:plan.defaultKey,collection,
  members:members.map((m,i)=>({key:m.key,kit:kits[i],kitHash:review.receipts[i].kitHash,budget:m.limits}))})
assert.deepEqual(meter.usage,review.usage)
assert.equal(meter.usage.collection,collection)
save('meter',meter)
recoverReview(id,site,true)
assert.equal(hash(site),hash(resolve(approvalRoot(id),'site')))
const siteHash=hash(site)
refuse('同名异议',()=>approveIntake(registry,{...plan,actor:'另一演练人'},kits),/E_REVIEW.*name-conflict/)
refuse('站点已存在',()=>recoverReview(id,site,true),/E_REVIEW.*output-exists/)
for(const parent of [site,index,resolve(registry,'h10-inbox')]){
  const dest=resolve(parent,'forbidden')
  refuse('保护目录 '+parent.split(/[\\/]/).at(-1),()=>recoverReview(id,dest,true),/E_REVIEW.*protected-output/)
  assert(!existsSync(dest))
}
refuse('缺少批准包',()=>recoverReview('f'.repeat(64),resolve(out,'missing')),/ENOENT|E_HASH/)
assert(!existsSync(resolve(out,'missing')))
const rebuilt=resolve(out,'rebuilt')
recoverReview(id,rebuilt)
const cwd=process.cwd()
try{
  process.chdir(resolve(rebuilt,'workshop'))
  assert.deepEqual(verifyReview(id),{id,chain,review})
  assert.equal(hash('dist'),a.playerHash)
  assert.equal(hash('dist-test'),a.observeHash)
  for(const hash of [...chain,base])for(const m of loadApproval(hash).members){
    assert.equal(file('evidence/approved/identities/'+m.key+'.sha256').toString(),m.delivery)
  }
  if(previous){
    // Same retired key, different byte stream. Even an approval started
    // without an explicit predecessor must not be allowed to reuse it.
    const clone=resolve(out,'conflict'),levels=resolve(clone,'levels')
    const src=resolve(approvalRoot(read(resolve(root,'decision-new/result.json')).id),'production')
    for(const [path,b] of tree(src)){
      if(path.endsWith('/resources.json'))continue
      const dest=resolve(clone,path)
      mkdirSync(resolve(dest,'..'),{recursive:true})
      writeFileSync(dest,path.endsWith('/solution.json')?Buffer.concat([b,Buffer.from(' ')]):b,{flag:'wx'})
    }
    const draft=resolve(levels,'gallery/101')
    writeFileSync(resolve(draft,'resources.json'),JSON.stringify(verifyDelivery(draft,{draft:true}).resources),{flag:'wx'})
    refuse('旧修订异物',()=>approve({schemaVersion:1,dataRef:'conflict',defaultKey:'gallery@101',
      entries:[{key:'gallery@101',parent:null}]},{'gallery@101':{negative:['held'],random:false}},levels),/E_HASH 同修订/)
    const rollback=resolve(out,'rollback')
    recoverReview(previous,rollback,true)
    assert.equal(hash(rollback),oldHash)
    assert.notEqual(oldHash,siteHash)
  }
}finally{process.chdir(cwd)}
assert.equal(hash(resolve(registry,'h10-inbox')),receiptHash)
assert.equal(hash(site),siteHash)
const result={id,previous,chain,siteHash,oldHash,keys:members.map(m=>m.key),publicCases:a.matrix.length,
  bytes:meter.usage.collection,receiptHash,failures,rebuilt:true,rollback:!!previous}
save('result',result)
console.log(JSON.stringify(result))
