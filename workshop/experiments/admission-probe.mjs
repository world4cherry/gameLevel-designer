// Integration control only. No participant, level or solution.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {baseFor} from '../tools/handoff-cli.ts'
import {issueTask,revokeTask} from '../tools/handoff-register.ts'
import {guardOutput} from '../tools/production.ts'
import {inspect} from '../tools/author-admission.ts'
import {file,json,sha} from '../workbench/catalog/manifest.ts'

const [mode,directory,approval,pin,audit]=process.argv.slice(2)
assert(['prepare','check','finish'].includes(mode)&&directory)
const root=resolve(directory)
guardOutput(root)
const path=name=>resolve(root,name)
const save=(name,data)=>writeFileSync(path(name),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const read=name=>json(file(path(name)))
const registry=path('registry'),kit=path('kit')
const brief='仅检测已授权的公开工具和中性标记。不制作、交付或评价任何关卡。'
if(mode==='prepare'){
  const base=baseFor(approval)
  mkdirSync(root)
  const task={schemaVersion:2,scope:'H10',purpose:'rehearsal',task:'probe',version:1,
    session:'neutral-probe',key:'probe@1',seed:0,brief,base,parent:null,retry:null,budget:{},
    issuedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+24*3600*1000).toISOString(),
    plan:{negative:['n001'],mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932']}}
  save('task.json',task)
  const taskHash=issueTask(registry,task)
  const {digest}=JSON.parse(execFileSync(process.execPath,
    ['tools/kit-pack.mjs',kit,'--task',registry,path('task.json')],{encoding:'utf8'}))
  save('identity.json',{approval,taskHash,digest})
  console.log({approval,taskHash,digest})
}else{
  const task=read('task.json'),identity=read('identity.json')
  assert(task.brief===brief&&task.key==='probe@1'&&task.session==='neutral-probe'&&identity.approval===approval)
  const seal=file(path('qa-seal.json')),digest=identity.digest
  const check=(k=digest,p=pin)=>inspect(registry,task,kit,k,seal,p)
  const report=check()
  assert(!report.release&&report.taskHash===identity.taskHash&&report.materials.parentFiles===0)
  if(mode==='check'){
    assert.throws(()=>check(sha('other')),/E_AUTH/)
    assert.throws(()=>check(digest,sha('other')),/qa-pin/)
    save('materials.json',report)
    console.log(report.materials)
  }else{
    const first=read('materials.json')
    assert.deepEqual({...first,checked:report.checked},report)
    execFileSync(process.execPath,['tools/verify-channel.mjs',audit,kit,'--check'],
      {env:{...process.env,WORKSHOP_KIT_HASH:digest}})
    const summary=file(resolve(audit,'summary.json')),log=json(summary)
    assert(log.session===task.session&&log.issued===digest&&log.independence==='blocked')
    assert(Date.parse(first.checked)<=Date.parse(log.started)&&Date.parse(log.started)<=Date.parse(log.ended)&&
      Date.parse(log.ended)<=Date.parse(report.checked))
    revokeTask(registry,task)
    assert.throws(()=>check(),/inactive/)
    save('closed.json',{closed:new Date().toISOString(),taskHash:identity.taskHash,
      transcript:sha(summary),pin,checks:['wrong-kit','wrong-qa-pin','revoked'],release:false})
    console.log('closed neutral probe')
  }
}
