// Integration rehearsal, only against the two immutable E03 examples. The
// installer and answer fixtures stay on the integration side, outside the kit.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {baseFor} from '../tools/handoff-cli.ts'
import {guardOutput,verifyDelivery} from '../tools/production.ts'
import {approve} from '../tools/release.ts'
import {loadApproval,approvalRoot} from '../tools/approval.ts'
import {sha} from '../workbench/catalog/manifest.ts'

const [command,folder,id,stage,approval,collection]=process.argv.slice(2)
assert((['new','repair'].includes(stage)||stage==='again'&&id==='gallery')&&['lab','gallery'].includes(id))
const root=resolve(folder),registry=join(root,'registry')
guardOutput(root)
const repair=stage!=='new',revision={new:101,repair:102,again:103}[stage]
const previous=stage==='again'?'repair':'new'
const key=id+'@'+revision,dir=join(root,id+'-'+stage)
const at=name=>join(dir,name)
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const save=(p,o)=>writeFileSync(p,JSON.stringify(o,null,2)+'\n',{flag:'wx'})
const run=(...args)=>execFileSync(process.execPath,['--import','tsx',...args],{encoding:'utf8',stdio:'pipe'})
const taskPath=at('task.json')
const historyPath=at('record.json')
const prior=repair?read(join(root,id+'-'+previous,'approval.json')).id:null
const parentId=repair?collection:null
const parentDir=prior?join(approvalRoot(parentId),'production/levels',id,String(revision-1)):undefined
const parentArg=parentDir?[parentDir]:[]
if(command==='issue'){
  mkdirSync(root,{recursive:true})
  mkdirSync(dir)
  const original=resolve('../production/levels',id,'1')
  const get=name=>read(join(original,name+'.json'))
  const {seed}=get('level')
  const negative=get('acceptance').cases.map(c=>c.id)
  const parent=repair?read(join(root,id+'-'+previous,'authorized.json')):null
  if(parent){
    assert.equal(parent.approval,parentId)
    assert.equal(parent.key,id+'@'+(revision-1))
    assert.equal(parent.hash,verifyDelivery(parentDir).info.hash)
  }
  const record={history:parent?Array.from({length:revision-101},(_,i)=>id+'@'+(101+i)):[],parent}
  const task={schemaVersion:2,scope:'H10',purpose:'rehearsal',task:'rehearse-'+id+'-'+stage,
    version:1,key,seed,session:'session-'+id+'-'+stage,issuedAt:new Date().toISOString(),
    expiresAt:new Date(Date.now()+24*3600*1000).toISOString(),
    brief:'使用既有样例副本核验交接，保持玩法和判定，不进入生产目录。',base:baseFor(approval),
    parent,budget:{},retry:null,plan:{negative,mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932']}}
  save(taskPath,task)
  save(historyPath,record)
  const issue=['tools/handoff-cli.ts','issue',registry,taskPath,historyPath]
  if(parent){
    assert.throws(()=>run(...issue),e=>String(e.stderr).includes('--return-home'))
    issue.push('--return-home',join(root,'review-home'))
  }
  save(at('issued.json'),JSON.parse(run(...issue)))
  const meta=JSON.parse(run('tools/kit-pack.mjs',at('kit'),'--task',registry,taskPath,...parentArg))
  save(at('pack.json'),meta)
  assert(!existsSync(at('kit/sources')))
  assert.equal(existsSync(at('kit/parent')),repair)
  const docs={}
  if(!repair){
    for(const name of ['level','solution','acceptance',...(id==='gallery'?['layout']:[])]){
      const data=get(name)
      if(name!=='layout')data.revision=revision
      // These two examples are authored in 390x844 CSS pixels. Use their
      // orthographic studio width to express the same drag in world units.
      for(const steps of [data.steps,...(data.cases??[]).map(c=>c.steps)].filter(Boolean))
        for(const step of steps)if('x' in step){
          step.world=[(step.x-195)*9.5/390,id==='lab'?0.6:0.575,0]
          delete step.x
          delete step.y
        }
      docs[name]=data
    }
  }
  save(at('fixture.json'),docs)
  console.log(key,meta.digest)
}else if(command==='receive'){
  const task=read(taskPath),work=at('author')
  const ok=readdirSync(join(work,'selfcheck')).filter(n=>existsSync(join(work,'selfcheck',n,'proposal.json')))
  assert.equal(ok.length,1)
  const args=['workbench/handoff.ts','receive',registry,taskPath,at('kit'),work,ok[0]]
  if(repair){
    const other=id==='lab'?'gallery':'lab'
    const wrong=resolve(root,other+'-new','author/data/levels',other,'101')
    assert.throws(()=>execFileSync(process.execPath,['--import','tsx',...args,wrong],{stdio:'pipe'}),e=>{
      save(at('wrong-parent.json'),{status:e.status,error:String(e.stderr)})
      return e.status!==0&&/parent/i.test(String(e.stderr))
    })
  }
  const first=JSON.parse(run(...args,...parentArg)),again=JSON.parse(run(...args,...parentArg))
  assert.deepEqual(first,again)
  assert.equal(first.status,'待集成')
  save(at('intake.json'),{first,again})
  const accepted=resolve(registry,first.snapshot)
  const dir=resolve(accepted,'data/levels',id,String(revision))
  const proposal=read(join(work,'selfcheck',ok[0],'proposal.json'))
  assert.equal(verifyDelivery(dir).info.hash,proposal.content.hash)
  const plan={schemaVersion:1,dataRef:'isolated-rehearsal',defaultKey:key,entries:[{key,parent:task.parent?.key??null}]}
  if(prior)plan.previous=prior
  const policy={[key]:{negative:task.plan.negative,random:false}}
  const result=approve(plan,policy,resolve(accepted,'data/levels'))
  const a=loadApproval(result.id)
  assert.equal(a.members[0].delivery,proposal.content.hash)
  save(at('approval.json'),{id:result.id})
  const budget={source:'隔离工程演练',approval:result.id,defaultKey:key,
    members:[{key,kit:at('kit'),kitHash:sha(readFileSync(at('kit/public.tsv'))),budget:{}}]}
  save(at('budget.json'),budget)
  const measured=run('tools/batch-budget.ts',result.id,at('budget.json'))
  save(at('measured.json'),JSON.parse(measured))
  console.log(key,proposal.selfcheck.cases.length,result.id)
}else throw Error('expected issue | receive')
