// 4.7 integrator rehearsal only. Run h10-author.sh in a fresh isolated
// session between issue and receive for EACH of gallery@201 through @204.
import assert from 'node:assert/strict'
import {cpSync,existsSync,mkdirSync,readdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {approvalRoot} from '../tools/approval.ts'
import {baseFor} from '../tools/handoff-cli.ts'
import {registeredReceipts} from '../tools/handoff-register.ts'
import {taskHash,verifyParent} from '../tools/handoff.ts'
import {guardOutput,verifyDelivery} from '../tools/production.ts'
import {auditSubmission} from '../workbench/catalog/handoff.ts'
import {file,json,manifest,sha,tree} from '../workbench/catalog/manifest.ts'

const [command,folder,number,approval,...extra]=process.argv.slice(2)
assert(['issue','receive'].includes(command)&&folder&&/^20[1-4]$/.test(number)&&
  /^[a-f0-9]{64}$/.test(approval)&&!extra.length,'issue|receive <root> 201|202|203|204 <baseApproval>')
const revision=Number(number),key='gallery@'+number,repair=revision>202,retry=revision%2===0
const root=resolve(folder),registry=join(root,'registry'),home=join(root,'review-home')
const directory=v=>join(root,'gallery-'+v)
const dir=directory(revision),at=name=>join(dir,name),prior=name=>join(directory(revision-1),name)
const read=path=>json(file(path))
const save=(name,data)=>writeFileSync(at(name),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const authority='tools/handoff-cli.ts'
const run=(...args)=>JSON.parse(execFileSync(process.execPath,['--import','tsx',...args],{encoding:'utf8',stdio:'pipe'}))
const contents=path=>manifest(tree(path)).hash
guardOutput(dir)
const base=baseFor(approval)
const parent=repair?read(join(directory(202),'authorized.json')):null
if(repair)assert.equal(parent.key,'gallery@202')
const parentDir=parent?join(approvalRoot(parent.approval),'production/levels/gallery/202'):undefined
const parentArg=parentDir?[parentDir]:[]
const taskPath=at('task.json'),kit=at('kit'),author=at('author')
const issuePath=issue=>{
  assert.match(issue,/^issue-[\w-]{6}$/)
  return join(registry,'h10-issues',issue,'issue.json')
}

// Invalid commands and receiver mistakes can add diagnostics but may never
// authorize rejection or alter the authority register.
function refuse(name,expected,...args){
  const snapshot=()=>contents(join(registry,'h10-authority'))
  const before=snapshot()
  assert.throws(()=>run(...args),e=>{
    const error=String(e.stderr).trim()
    save(name+'.json',{args,status:e.status,error})
    return e.status===1&&error.includes(expected)
  })
  assert.deepEqual(snapshot(),before)
}
function previousFailure(){
  const failed=read(prior('refusal.json')),old=read(prior('task.json'))
  assert.equal(old.key,'gallery@'+(revision-1))
  assert.equal(failed.key,old.key)
  assert.equal(failed.status,'rejected')
  assert.equal(failed.taskHash,taskHash(old))
  assert.equal(failed.refusal,sha(file(issuePath(failed.issue))))
  assert.equal(failed.failedProof,contents(prior('failed')))
  assert.equal(failed.sourceProof,contents(prior('author')))
  return failed
}

function fixture(){
  const docs={}
  for(const name of ['level','solution','acceptance','layout']){
    const doc=read(resolve('../production/levels/gallery/1',name+'.json'))
    if(name!=='layout')doc.revision=revision
    if(name==='level')doc.scene.title=retry?'样例初版':'样例初稿'
    // Same orthographic projection as h10-flow.mjs for the E03 gallery.
    for(const steps of [doc.steps,...(doc.cases??[]).map(c=>c.steps)].filter(Boolean))
      for(const step of steps)if('x' in step){
        step.world=[(step.x-195)*9.5/390,0.575,0]
        delete step.x
        delete step.y
      }
    docs[name]=doc
  }
  return docs
}

if(command==='issue'){
  mkdirSync(root,{recursive:true})
  mkdirSync(dir)
  const failed=retry?previousFailure():null
  const docs=repair?{}:fixture()
  const previous=repair?read(join(directory(202),'task.json')):null
  const task={schemaVersion:2,scope:'H10',purpose:'rehearsal',
    task:repair?'rehearse-gallery-repair':'rehearse-gallery-new',version:retry?2:1,
    key,seed:repair?previous.seed:docs.level.seed,session:'session-gallery-'+number,
    issuedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+24*3600*1000).toISOString(),
    brief:'沿用既有样例副本、玩法和判定，核对标题和完整交件证据。',base,parent,budget:{},
    retry:failed?{key:failed.key,taskHash:failed.taskHash,refusal:failed.refusal}:null,
    plan:repair?previous.plan:{negative:docs.acceptance.cases.map(c=>c.id),
      mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932']}}
  verifyParent(task,parentDir)
  save('task.json',task)
  save('record.json',{history:parent?[parent.key]:[],parent})
  const issue=path=>[authority,'issue',registry,path,at('record.json'),...(parent?['--return-home',home]:[])]
  if(retry){
    function negative(name,expected,change){
      const path=name+'-task.json'
      save(path,{...task,...change})
      refuse(name,expected,...issue(at(path)))
    }
    negative('cross-task',repair?'E_AUTH /refusal/task':'E_AUTH /new/history',
      {task:task.task+'-other',version:1,retry:null})
    negative('missing-chain','E_AUTH /refusal-chain',{retry:null})
    negative('wrong-proof','E_AUTH /refusal-chain',{retry:{...task.retry,refusal:failed.sourceProof}})
    negative('scope-change','E_AUTH /refusal/scope',{brief:'更改原授权内容'})
    if(parent)negative('rejected-as-parent','E_HANDOFF /parent',
      {parent:{...parent,key:failed.key,hash:failed.contentHash}})
  }
  const issued=run(...issue(taskPath))
  assert.equal(issued.taskHash,taskHash(task))
  save('issued.json',issued)
  const pack=run('tools/kit-pack.mjs',kit,'--task',registry,taskPath,...parentArg)
  save('pack.json',pack)
  assert.deepEqual(read(at('kit/task.json')),task)
  assert.equal(sha(file(at('kit/public.tsv'))),pack.digest)
  assert.equal(existsSync(at('kit/parent')),repair)
  for(const path of ['sources','review-home','h10-issues','refusal.json','authorized.json'])
    assert(!existsSync(join(kit,path)))
  save('fixture.json',docs)
  console.log(key,'issued',issued.taskHash,pack.digest)
}else{
  const task=read(taskPath),kitHash=read(at('pack.json')).digest
  assert.equal(task.key,key)
  assert.deepEqual(task.base,base)
  assert.deepEqual(task.parent,parent)
  const attempts=readdirSync(at('author/selfcheck')).filter(n=>existsSync(join(author,'selfcheck',n,'proposal.json')))
  assert.equal(attempts.length,1)
  const [attempt]=attempts
  // Prove the original author handoff passes in full before exercising a
  // missing file on a separate transport copy. Never edit the author tree.
  const audit=auditSubmission(author,task,kitHash,attempt,parentDir,at('kit/catalog'))
  save('source-audit.json',audit)
  const proposal=read(join(author,'selfcheck',attempt,'proposal.json'))
  const receive=(source,selected=attempt)=>['workbench/handoff.ts','receive',registry,taskPath,kit,source,selected]
  if(!retry){
    const omitted=repair?'selfcheck/'+proposal.repair.local.attempt+'/proof.json':
      'selfcheck/'+proposal.capture.attempt+'/release.webp'
    const failed=at('failed')
    cpSync(author,failed,{recursive:true,force:false,errorOnExist:true,filter:p=>resolve(p)!==join(author,omitted)})
    const expected=tree(author)
    assert(expected.delete(omitted))
    const failedProof=contents(failed)
    assert.equal(failedProof,manifest(expected).hash)
    const before=registeredReceipts(registry)
    assert.throws(()=>run(...receive(failed),...parentArg),e=>{
      const error=String(e.stderr).trim()
      save('receive-error.json',{status:e.status,error})
      return e.status===1&&error.includes('E_INBOX')&&error.includes('/'+omitted)
    })
    const issues=readdirSync(join(registry,'h10-issues')).map(name=>read(issuePath(name)))
      .filter(i=>i.taskHash===taskHash(task)&&i.attempt===attempt&&i.proof===failedProof)
    assert.equal(issues.length,1)
    const [{issue,error}]=issues
    assert.equal(error,read(at('receive-error.json')).error)
    const reject=[authority,'reject',registry,taskPath]
    refuse('fabricated-refusal','E_AUTH /failure/evidence',...reject,at('receive-error.json'))
    if(repair)refuse('replayed-refusal','E_AUTH /failure/evidence',...reject,
      issuePath(read(join(directory(201),'refusal.json')).issue))
    const decision=run(...reject,issuePath(issue))
    assert.equal(decision.status,'rejected')
    assert.equal(decision.refusal,sha(file(issuePath(issue))))
    const log=join(registry,'h10-authority')
    const events=readdirSync(log).filter(n=>/^\d{10}$/.test(n)).map(n=>read(join(log,n,'event.json')))
      .filter(e=>e.type==='reject'&&e.taskHash===decision.taskHash&&e.refusal===decision.refusal)
    assert.equal(events.length,1)
    const refusal={...decision,at:events[0].at,attempt,kitHash,issue,error,omitted,exitCode:1,
      sourceProof:audit.proof,failedProof,contentHash:audit.contentHash}
    save('refusal.json',refusal)
    save('intake.json',{refusal})
    refuse('old-authorization','E_AUTH /inactive',authority,'check',registry,taskPath,kitHash)
    assert.deepEqual(registeredReceipts(registry),before)
    assert.equal(contents(author),audit.proof)
    console.log(key,'rejected',issue,decision.refusal)
  }else{
    const failed=previousFailure()
    assert.notEqual(failed.attempt,attempt)
    assert.notEqual(failed.contentHash,audit.contentHash)
    const oldLevel=read(prior('author/data/levels/gallery/'+(revision-1)+'/level.json'))
    const newLevel=read(at('author/data/levels/gallery/'+number+'/level.json'))
    assert.notEqual(oldLevel.scene.title,newLevel.scene.title)
    if(parent){
      assert.equal(newLevel.scene.title,JSON.parse(parent.instruction).items[0].expected)
      function diagnostic(name,expected,...args){
        const issues=join(registry,'h10-issues'),before=new Set(readdirSync(issues))
        refuse(name,expected,...args)
        const added=readdirSync(issues).filter(n=>!before.has(n))
        assert.equal(added.length,1)
        const path=issuePath(added[0]),note=read(path)
        assert.equal(note.taskHash,taskHash(task))
        assert(note.error.includes(expected)&&!note.proof&&!note.kitHash)
        refuse(name+'-reject','E_AUTH /failure/evidence',authority,'reject',registry,taskPath,path)
      }
      diagnostic('wrong-parent','E_HANDOFF /parent/hash',...receive(author),prior('author/data/levels/gallery/203'))
      const missing='1000000000000-absent'
      assert(!existsSync(join(author,'selfcheck',missing)))
      diagnostic('wrong-attempt','E_INBOX /selection/attempt',...receive(author,missing),parentDir)
      const other=directory(202),otherAttempt=read(join(other,'source-audit.json')).attempt
      diagnostic('wrong-task','E_INBOX /selection/proposal',...receive(join(other,'author'),otherAttempt),parentDir)
    }
    const first=run(...receive(author),...parentArg),again=run(...receive(author),...parentArg)
    assert.deepEqual(first,again)
    assert.equal(first.status,'待集成')
    assert.equal(first.proof,audit.proof)
    assert.equal(verifyDelivery(join(registry,first.snapshot,'data/levels/gallery',number)).info.hash,audit.contentHash)
    assert.deepEqual(registeredReceipts(registry).filter(r=>r.key===key).map(r=>r.proof),[first.proof])
    save('intake.json',{first,again})
    console.log(key,'received',first.proof,first.cases)
  }
}
