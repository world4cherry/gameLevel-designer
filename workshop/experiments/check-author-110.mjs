// Internal integration test. Use a separate, freshly extracted release ZIP.
// Run from workshop via node --import tsx experiments/check-author-110.mjs <kit> <build> <new evidence dir>
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync,renameSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {startArtDesk} from '../workbench/art/server.ts'

assert.equal(process.argv.length,5)
const [root,build,out]=process.argv.slice(2).map(p=>resolve(p))
const read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''))
const put=(p,data)=>writeFileSync(p,JSON.stringify(data,null,2)+'\n')
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const meta=read(join(build,'build.json'))
assert.equal(sha(join(root,'CONTENTS.sha256')),meta.contents)
assert(!existsSync(join(root,'.git'))&&!existsSync(join(root,'projects')))
mkdirSync(out)
const outcome={zip:meta.sha256,commands:[],decisions:[],ok:false}
const log=()=>put(join(out,'integration.json'),outcome)
function call(op,key,expected){
  const run=spawnSync(process.execPath,['tools/level.mjs',op,key],{cwd:root,encoding:'utf8',timeout:400000,maxBuffer:32*1024*1024})
  if(run.error)throw run.error
  const success=expected?run.status===1&&run.stderr.includes(expected):run.status===0
  outcome.commands.push({op,key,exit:run.status,expected:expected??null,success,detail:run.stderr.slice(-600)})
  log()
  console.log(op,key,run.status,success)
  assert(success,run.stderr.slice(-1300))
  return expected?null:JSON.parse(run.stdout)
}
function setup(id,rev){
  const {path}=call('create',id)
  const target=resolve(root,path,'..',String(rev))
  if(rev!==1)renameSync(join(root,path),target)
  const payload=read(resolve('../production/levels',id,''+rev,'level.json')).objects.find(o=>o.id==='payload')
  for(const file of ['level.json','solution.json','acceptance.json','layout.json']){
    const from=resolve('../production/levels',id,''+rev,file)
    if(!existsSync(from))continue
    const d=read(from)
    if(id==='lab'||id==='gallery'){
      for(const steps of [d.steps??[],...(d.cases??[]).map(c=>c.steps)])for(const a of steps){
        if(a.x===undefined)continue
        a.world=[(a.x-195)*9.5/390,id==='lab'?.6:payload.size[1]/2,0]
        delete a.x
        delete a.y
      }
    }
    put(join(target,file),d)
  }
  return join(root,'projects',id,'selfcheck')
}
const key='lab@1',work=setup('lab',1),project=resolve(work,'..')
const query=join(work,key+'.fit.json')
put(query,{category:'bear',style:'cozy',size:[.2195,.3217,.2242],space:[.51,.6,.6],maxBytes:372320,tolerance:.01})
const match=call('fit',key)
assert.equal(match.candidates.find(x=>x.id==='cozy-kids-room-toys/teddy-bear@1')?.bytes,372320)
put(query,{...read(query),maxBytes:372319})
assert(call('fit',key).rejected.some(x=>x.id==='cozy-kids-room-toys/teddy-bear@1'&&x.reasons.includes('预算')))
const old=call('visual',key)
assert.equal(old.stage,'graybox')
assert(old.issues.some(x=>x.code==='missing-sample'))
const plan={schemaVersion:1,id:'lab',revision:1,stage:'sample',samples:[
  {id:'ball',category:'sphere',size:[1.2,1.2,1.2]},{id:'base',category:'floor',size:[8,.5,7]}
].map(s=>({...s,version:1,axes:['x','y','z'],tolerance:.08,fit:'procedural',purpose:'test',reference:'geometry',unit:'m',proxyTolerance:.05})),
instances:[{id:'orb',sample:'ball'},{id:'floor',sample:'base'}]}
const visual=join(work,key+'.visual.json'),input=join(work,key+'.input.json')
put(visual,{...plan,approved:true})
call('visual',key,'E_VISUAL')
put(visual,plan)
const intent={schemaVersion:1,levelId:'lab',revision:1,seed:42,
  intents:[{kind:'solution',caseId:'solve',step:1,object:'orb',result:'moved'}]}
put(input,{...intent,seed:43})
call('inputs',key,'E_INTENT')
put(input,intent)
assert.equal(call('inputs',key).intents,1)
const measured=call('visual',key)
assert.equal(measured.objects.length,2)
assert(measured.issues.some(x=>x.code==='unapproved'))
if(process.env.STATIC_PROBE==='1'){console.log('Static probe complete');process.exit(0)}
call('cover',key)
const submission=call('review-art',key)
assert.equal(submission.views,16)
const options={project,key,build,home:join(out,'desk'),port:0,mode:'演练'}
const session=await startArtDesk(options)
let browser
try{
  browser=await chromium.launch({channel:'msedge'})
  const page=await browser.newPage({viewport:{width:1420,height:900}})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  await page.goto(session.url)
  await page.waitForSelector('.art-pair img')
  await page.waitForFunction(()=>Array.from(document.images).length===2&&Array.from(document.images).every(im=>im.naturalWidth>0))
  await page.screenshot({path:join(out,'art.png'),fullPage:true})
  const state=async()=>await (await fetch(session.origin+'/api/art-state')).json()
  let s=await state()
  assert.equal(s.rows.length,2)
  assert.equal(s.seq,0)
  assert.equal((await fetch(session.origin+'/api/state')).status,404)
  assert.equal((await fetch(session.origin+'/api/art-decision',{method:'POST',body:'{}'})).status,409)
  await page.locator('.art-desk input').fill('内部演练')
  await page.locator('.art-desk textarea').fill('复核样板和支承记录')
  const decision=async(label,accept)=>{
    const dialog=page.waitForEvent('dialog')
    const button=page.getByRole('button',{name:label,exact:true})
    const sent=button.click()
    const message=await dialog
    if(accept)await message.accept()
    else await message.dismiss()
    await sent
    if(accept)await page.waitForFunction(()=>document.querySelector('.art-desk textarea').value==='')
    s=await state()
    outcome.decisions.push({label,accept,seq:s.seq,status:s.rows[0].status})
    log()
  }
  await decision('退回',false)
  assert.equal(s.seq,0)
  await decision('退回',true)
  assert.equal(s.rows[0].status,'已退回')
  await page.locator('.art-desk textarea').fill('仅测试复核流程')
  await decision('确认样板',true)
  assert.equal(s.rows[0].status,'已确认')
  assert.equal(s.rows[1].status,'待复核')
  const acceptedBase=await fetch(session.origin+'/api/art-decision',{method:'POST',
    headers:{Origin:session.origin,'X-Workbench':'1','Content-Type':'application/json'},
    body:JSON.stringify({action:'confirm',proof:s.proof,seq:s.seq,reviewer:'内部演练',note:'仅核对基座',target:'floor'})})
  assert.equal(acceptedBase.status,200)
  assert((await acceptedBase.json()).complete)
  const images=await Promise.all(s.views.flatMap((v,i)=>[v.image,v.overlay].map(async(f,layer)=>{
    const response=await fetch(session.origin+'/api/art-image?proof='+s.proof+'&index='+i+'&overlay='+layer)
    assert.equal(response.status,200)
    assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'),f.sha256)
    return f.sha256
  })))
  outcome.images=images.length
  const submitted=readdirSync(work).find(d=>existsSync(join(work,d,'submission.json')))
  const path=join(work,submitted,'view-1.png'),saved=readFileSync(path)
  try{
    writeFileSync(path,saved.subarray(0,512))
    assert.equal((await fetch(session.origin+'/api/art-state')).status,409)
  }finally{writeFileSync(path,saved)}
  const inspection=join(work,read(join(work,key+'.capture.json')).attempt,'inspection-430x932.json')
  const original=readFileSync(inspection)
  for(const change of [r=>{r.report.limits[2]='modified'},r=>{r.observation.seed++}]){
    try{
      const altered=read(inspection)
      change(altered)
      put(inspection,altered)
      assert.equal((await fetch(session.origin+'/api/art-state')).status,409)
    }finally{writeFileSync(inspection,original)}
  }
  assert.equal((await state()).seq,3)
  outcome.tamperRefused=['view','report','seed']
  assert.deepEqual(errors,[])
}finally{await browser?.close();session.close()}
const reopened=await startArtDesk(options)
try{
  const s=await (await fetch(reopened.origin+'/api/art-state')).json()
  assert.equal(s.rows[0].status,'已确认')
  assert(!s.eligible)
  outcome.reopen=true
}finally{reopened.close()}
put(visual,{...plan,stage:'instance'})
call('review-art',key,'E_MISSING')
const accepted=call('check',key)
const instances=call('review-art',key)
assert(instances.picks.hits.some(h=>h.id==='orb'&&h.actual==='orb'&&h.mode==='mouse'))
assert(instances.picks.hits.some(h=>h.id==='orb'&&h.actual==='orb'&&h.mode==='touch'))
const current=await startArtDesk(options)
try{
  const state=await (await fetch(current.origin+'/api/art-state')).json()
  assert.equal(state.stage,'instance')
  assert(state.rows.every(r=>!r.blocked&&r.reference?.action==='confirm'))
  assert(!state.complete&&!state.eligible)
  outcome.pickEvidence=instances.picks.hits.length
  const run=resolve(project,accepted.selfcheck.path,'..')
  const cover=join(work,accepted.capture.attempt)
  for(const path of [join(run,'case-1.png'),join(run,'case-2.json'),join(cover,'layout-390x844.png'),join(cover,'overlay-430x932.png')]){
    const tmp=join(out,'temporarily-absent')
    renameSync(path,tmp)
    try{
      assert.equal((await fetch(current.origin+'/api/art-state')).status,409)
    }finally{renameSync(tmp,path)}
    assert.equal((await (await fetch(current.origin+'/api/art-state')).json()).proof,state.proof)
  }
  outcome.missingFilesRefused=4
}finally{current.close()}
assert.equal(accepted.binding.input,sha(input))
assert.equal(accepted.binding.visual,sha(visual))
assert.deepEqual(call('verified',key),accepted)
put(input,{...intent,intents:[{...intent.intents[0],result:'stationary'}]})
call('verified',key,'E_STALE')
call('export',key,'E_STALE')
call('check',key,'E_REPLAY')
const diagnosis=call('diagnose',key)
put(join(out,'diagnosis.json'),diagnosis)
assert(JSON.stringify(diagnosis).includes('unexpected-movement'))
put(input,intent)
call('verified',key,'E_STALE')
const fixed=call('check',key)
assert.equal(fixed.selfcheck.cases.length,8)
const game=call('export',key)
assert(!read(game.directory+'/manifest.json').files.some(f=>/selfcheck|input\.json|visual\.json/.test(f.path)))
const revised=call('revise',key)
assert.equal(revised.key,'lab@2')
for(const suffix of ['input','visual'])assert.equal(read(join(work,'lab@2.'+suffix+'.json')).revision,2)
assert(!existsSync(join(work,'lab@2.capture.json')))
const probes=[]
for(const [id,rev,target] of [['gallery',1,'payload'],['L02',6,'train']]){
  const folder=setup(id,rev),k=id+'@'+rev
  call('compose',k)
  put(join(folder,k+'.visual.json'),{...plan,id,revision:rev,stage:'graybox',instances:[{id:target,sample:'ball'}]})
  const run=spawnSync(process.execPath,['--import','tsx','tools/visual-views-probe.ts',root,k],{encoding:'utf8',timeout:180000})
  if(run.error)throw run.error
  assert.equal(run.status,0,run.stderr)
  const r=JSON.parse(run.stdout)
  assert.equal(r.subjects[0],target)
  assert(id==='gallery'?r.models>0:r.angles.length>0)
  probes.push(r)
  log()
}
outcome.probes=probes
outcome.ok=true
log()
