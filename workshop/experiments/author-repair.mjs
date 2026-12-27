// Private AU04/15/16/19/21/29 replay after check-author-110.mjs.
// No game, solution, artifact, approval or decision is read from the live workbench.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join,relative,resolve} from 'node:path'

assert.equal(process.argv.length,8,'node experiments/author-repair.mjs <110-kit> <110-report> <fresh-same> <fresh-earlier> <new-log> <trusted-CONTENTS-digest>')
const [origin,report,kit,old,out]=process.argv.slice(2,7).map(v=>resolve(v))
const expected=process.argv[7]
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const save=(p,v,flag='wx')=>writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag})
const project=root=>join(root,'projects/lab')
const dir=project(kit),self=join(dir,'selfcheck')
const doc=(n,file)=>join(dir,'data/levels/lab/'+n+'/'+file+'.json')
const config=(n,file)=>join(self,'lab@'+n+'.'+file+'.json')
const snapshot=root=>Object.fromEntries(readdirSync(root,{recursive:true,withFileTypes:true})
  .filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name)).sort().map(p=>[p.slice(root.length+1),sha(p)]))
const stable=(root,files)=>{for(const [p,hash] of Object.entries(files))assert.equal(sha(join(root,p)),hash,p)}
const meta=read(join(report,'integration.json'))
assert.equal(meta.ok,true)
assert.deepEqual(meta.decisions.slice(0,2).map(e=>[e.label,e.accept,e.seq]),[['退回',false,0],['退回',true,1]])
assert.equal(sha(join(origin,'CONTENTS.sha256')),expected)
assert.equal(sha(join(kit,'CONTENTS.sha256')),expected)
assert.notEqual(sha(join(old,'CONTENTS.sha256')),expected)
const initial=snapshot(project(origin))
const decisions=snapshot(join(report,'desk'))
mkdirSync(out)
const log={initial,decisions,expected,commands:[],ok:false}
function run(root,args,failure){
  const result=spawnSync(process.execPath,['tools/level.mjs',...args],{cwd:root,windowsHide:true,encoding:'utf8',maxBuffer:48*1024*1024,timeout:420000})
  const {stdout,stderr,status,error}=result
  const n=log.commands.push({root,args,expected:failure?.source??0,status})
  save(join(out,n+'.json'),{args,status,stdout,stderr,error:error?.message})
  console.log(n,args.join(' '),status)
  if(error)throw error
  assert.equal(status,failure?1:0,(stderr+stdout).slice(-800))
  if(failure){assert.match(stderr,failure);return}
  return JSON.parse(stdout)
}
const at=(n,op,fail)=>run(kit,[op,'lab@'+n],fail)
const review=(n,root=kit)=>run(root,['diagnose','lab@'+n,'--review'])
const key='lab@1'
function edit(p,fn){
  const data=read(p)
  fn(data)
  save(p,data,'w')
}
try{
  for(const root of [kit,old]){
    assert(!existsSync(join(root,'projects')))
    assert.deepEqual(run(root,['list']),[])
    cpSync(project(origin),project(root),{recursive:true,force:false,errorOnExist:true})
    assert.deepEqual(snapshot(project(root)),initial)
  }
  const original=at(1,'verified')
  assert.equal(original.selfcheck.cases.length,8)
  const before=review(1)
  assert.equal(before.review.sections.input.replay.cases.length,8)
  assert(before.failures.some(f=>JSON.stringify(f).includes('unexpected-movement')))
  assert.equal(before.review.sections.visual.stage,'instance')
  assert.equal(before.review.sections.export.status,'unknown')
  run(old,['verified',key],/E_STALE/)
  run(old,['export',key],/E_STALE/)
  assert(!existsSync(join(old,'output/lab/1')))
  assert.deepEqual(at(1,'verified'),original)

  // This child is an isolated draft; its parent was actually exported.
  const layer=doc(2,'level'),visual=config(2,'visual'),input=config(2,'input')
  const good=read(layer),plan=read(visual)
  assert.equal(read(input).revision,2)
  assert(!existsSync(config(2,'capture')))
  edit(layer,d=>{d.scene.camera='unsupported'})
  at(2,'draft',/camera/i)
  const invalid=review(2)
  assert.equal(invalid.review.sections.data.status,'blocked')
  assert(invalid.failures.some(x=>x.op==='draft'))
  save(layer,good,'w')
  at(2,'draft')
  at(2,'layout')
  at(2,'cover')
  save(visual,{...plan,stage:'graybox'},'w')
  at(2,'review-art',/E_VISUAL/)
  save(visual,{...plan,stage:'sample',instances:[]},'w')
  at(2,'review-art',/E_VISUAL/)
  save(visual,plan,'w')
  at(2,'review-art',/E_MISSING/)
  // The integration fixture already includes the editable revision 2. Only
  // its deliberately wrong expectation may differ from the original bytes.
  stable(dir,initial)
  const injected=read(input)
  assert.equal(injected.intents[0].result,'moved')
  injected.intents[0].result='stationary'
  const injectedHash=createHash('sha256').update(JSON.stringify(injected,null,2)+'\n').digest('hex')
  const path=relative(dir,input)
  assert(initial[path]&&initial[path]!==injectedHash)
  log.injection={path,before:initial[path],after:injectedHash}
  edit(input,d=>{d.intents[0].result='stationary'})
  assert.equal(sha(input),injectedHash)
  at(2,'inputs')
  at(2,'check',/E_REPLAY/)
  const failed=review(2)
  const check=failed.failures.find(f=>f.op==='check')
  assert(check&&JSON.stringify(check).includes('unexpected-movement'))
  assert.equal(failed.review.sections.input.replay.status,'stale')
  at(2,'export',/E_STALE/)
  assert(!existsSync(join(kit,'output/lab/2')))
  const preserved=snapshot(dir)
  assert.equal(at(2,'revise').key,'lab@3')
  assert.equal(read(config(3,'input')).intents[0].result,'stationary')
  edit(config(3,'input'),d=>{d.intents[0].result='moved'})
  assert(!existsSync(config(3,'capture')))
  for(const op of ['draft','layout','inputs','cover'])at(3,op)
  const solved=at(3,'check')
  assert.deepEqual(at(3,'verified'),solved)
  assert.equal(solved.selfcheck.cases.length,8)
  const request=at(3,'review-art')
  assert.equal(request.status,'待工作台复核')
  const now=review(3)
  assert.equal(now.failures.length,0)
  const {visual:material,input:measures}=now.review.sections
  assert.equal(material.submission.status,'current')
  assert.equal(material.submission.material,'待工作台复核')
  assert.equal(material.submission.views,16)
  const {cases}=measures.replay
  assert.equal(cases.length,8)
  const actions=cases.filter(c=>c.kind==='solution').flatMap(c=>c.gestures.map(g=>({mode:c.mode,hit:g.hit,...g.drag})))
  for(const mode of ['mouse','touch'])assert(actions.some(g=>g.mode===mode&&g.hit==='orb'&&
    g.released&&g.receiptMs>=250&&g.eventMs>=250&&g.differentIntermediate>=5))
  log.actions=actions
  const game=at(3,'export')
  assert.equal(sha(join(game.directory,'manifest.json')),game.hash)
  const oldFailure=review(2).failures.find(f=>f.op==='check')
  assert.deepEqual(oldFailure,check)
  stable(dir,preserved)
  stable(dir,{...initial,[path]:injectedHash})
  stable(project(old),initial)
  assert.deepEqual(snapshot(project(origin)),initial)
  assert.deepEqual(snapshot(join(report,'desk')),decisions)
  log.unchanged={beforeRevision3:Object.keys(preserved).length,origin:Object.keys(initial).length,desk:Object.keys(decisions).length}
  log.ok=true
}finally{ save(join(out,'summary.json'),log) }
