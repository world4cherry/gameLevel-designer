// Local rehearsal on throwaway roots. Never modify inputs or the selected home.
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {approvalRoot,loadApproval,checkLive} from '../tools/approval.ts'
import {tree,manifest,sha,file} from '../workbench/catalog/manifest.ts'
import {startDesk} from '../workbench/server.ts'
import {shareHost} from '../workbench/share/host.ts'
import {prepareRange} from '../tools/release.ts'

const [id,old,lab,model,author,published]=process.argv.slice(2)
const out=resolve(mkdtempSync('evidence/r10-package-'))
console.log(out)
const root=approvalRoot(id),a=loadApproval(id),previous=loadApproval(old)
checkLive(a)
assert.deepEqual(a.members.slice(1),previous.members.slice(1))
const results={id,old,site:manifest(tree(published)).hash,controls:[],endpoints:[],samples:[]}
assert.equal(results.site,manifest(tree(resolve(root,'site'))).hash)
function save(){writeFileSync(resolve(out,'results.json'),JSON.stringify(results,null,2))}
function clone(folder,map){
  for(const [name,b] of map){
    const p=resolve(folder,name)
    mkdirSync(dirname(p),{recursive:true})
    writeFileSync(p,b,{flag:'wx'})
  }
}
const cwd=process.cwd()
for(const change of ['byte','missing','extra']){
  const records=tree(root),name='site/index.html'
  if(change==='byte')records.get(name)[0]^=1
  if(change==='missing')records.delete(name)
  if(change==='extra')records.set('site/extra.txt',Buffer.from('extra'))
  const tmp=resolve(out,change)
  clone(resolve(tmp,'evidence/approved',id),records)
  process.chdir(tmp)
  try{assert.throws(()=>loadApproval(id),/E_HASH/)}finally{process.chdir(cwd)}
  results.controls.push(change)
}
const policy=JSON.parse(file('tools/review-policy.json'))
const proposal={...JSON.parse(file('tools/review-scope.json')),previous:id}
const levels=resolve(root,'production/levels')
prepareRange(proposal,policy,levels)
// A different delivery with the same revision, even without local identity files.
const altered=tree(levels)
const solution='L01/6/solution.json'
altered.set(solution,Buffer.concat([altered.get(solution),Buffer.from('\n')]))
clone(resolve(out,'changed'),altered)
assert.throws(()=>prepareRange(proposal,policy,resolve(out,'changed')),/E_HASH/)
results.controls.push('conflict')
const sample=tree(resolve(approvalRoot(model),'production'))
const path=[...sample.keys()].find(s=>s.endsWith('.glb'))
assert(path)
sample.delete(path)
clone(resolve(out,'broken-model'),sample)
assert.throws(()=>prepareRange({schemaVersion:1,dataRef:'missing',defaultKey:'gallery@1',
  entries:[{key:'gallery@1',parent:null}]},{'gallery@1':{random:false,negative:['held']}},resolve(out,'broken-model/levels')))
results.controls.push('missing model')
for(const [key,n] of [[lab,8],[model,4]]){
  const sampleDesk=await startDesk({home:resolve(out,key),approved:key,author:resolve(author),port:0,mode:'演练',runs:[],qa:[]})
  try{
    const row=(await sampleDesk.db.checkedState()).entries[0]
    assert.equal(row.selfchecks[0].actual,n)
    assert.equal(row.selfchecks[0].result,'通过')
    assert.equal(row.status,'待验收')
    assert.ok(row.blockers.length&&row.independent.at(-1).result==='阻塞')
    results.samples.push([row.key,n,row.status,row.blockers])
  }finally{sampleDesk.close()}
}
const desk=await startDesk({home:resolve(out,'home'),approved:id,compare:old,port:0,mode:'演练',runs:[],qa:[]})
const share=await shareHost(desk.c,'127.0.0.1',0)
try{
  const query='?id=L01&v=6&nav=1'
  const compare=await fetch(desk.origin+'/api/compare?key=L01@6')
  assert.equal(compare.status,200)
  assert.equal(sha(Buffer.from(await compare.arrayBuffer())),sha(file(resolve(approvalRoot(old),'site/index.html'))))
  assert.equal((await fetch(desk.origin+'/api/diff?from=L01@4&to=L01@6')).status,200)
  for(const [type,origin,folder,home] of [
    ['share',share.origin,'site','/play/'+desk.c.siteHash+'/'+query],
    ['desk',desk.origin,'site','/'+query],
    ['diagnose',desk.origin,'observe','/diagnose/'+query]]){
    const files=tree(resolve(root,folder))
    for(const [name,data] of files){
      const resp=await fetch(origin+(name==='index.html'?home:'/'+name))
      assert.equal(resp.status,200,name)
      assert.equal(sha(Buffer.from(await resp.arrayBuffer())),sha(data),name)
    }
    results.endpoints.push([type,files.size,manifest(files).hash])
  }
  for(const name of ['/desk/','/diagnose/','/api/state','/levels/L01/4/level.json','/levels/L01/6/solution.json','/approval.json'])
    assert.equal((await fetch(share.origin+name)).status,404,name)
  assert.equal(manifest(tree(published)).hash,results.site)
  loadApproval(id)
  console.log(results)
}finally{desk.close();share.server.close();save()}
