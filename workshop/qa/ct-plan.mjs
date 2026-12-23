import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {deepStrictEqual as equal,ok} from 'node:assert/strict'
import {file,json,manifest,sha,tree} from '../workbench/catalog/manifest.ts'
import {toolFiles} from '../tools/approval.ts'
import {releaseFiles,navigation} from '../tools/publish.ts'
import {options,plan} from '../tools/replay-core.ts'
import {schedule} from '../tools/runs.ts'
import {validateArt} from '../contracts/art.ts'

export const levels='../production/levels'
export const read=p=>json(file(p))
export const hash=value=>sha(JSON.stringify(value))
export function matrix(){
  const rows=[],contents={}
  for(const job of schedule(['--all','--scope','current'],levels).jobs){
    const cfg=options(job.args)
    const sel=cfg.selections[0],key=sel.id+'@'+sel.revision
    const dir=sel.id+'/'+sel.revision+'/'
    const path=levels+'/'+dir
    const get=name=>read(path+name+'.json')
    const suite=plan(sel,cfg,get('level'),get('solution'),get('acceptance'))
    const art=get('art')
    validateArt(art,suite.level)
    if(!contents[key]){
      const files=new Map()
      for(const name of ['level','art'])
        files.set('levels/'+dir+name+'.json',file(path+name+'.json'))
      for(const a of art.assets){
        const name='models/'+a.sha256+'.glb'
        const bytes=file('../production/'+name)
        equal(sha(bytes),a.sha256)
        files.set(name,bytes)
      }
      contents[key]=manifest(files).hash
    }
    for(const mode of cfg.modes)for(const test of suite.trials){
      const input={key,group:job.group,mode,seed:suite.level.seed,caseId:test.id,offset:cfg.offset,
        scripts:hash([get('solution'),get('acceptance')]),viewport:mode==='mouse'?'1280x720':'390x844',test}
      rows.push(input)
    }
  }
  const expected=read('tools/candidate-cases.json')
  const keys=rows.map(r=>[r.key,r.mode,r.group,r.caseId].join('/'))
  const required=[]
  for(const [key,negative] of Object.entries(expected)){
    for(const mode of ['mouse','touch']){
      for(const id of negative)required.push([key,mode,'negative',id].join('/'))
      for(let i=1;i<=3;i++)required.push([key,mode,'normal-'+i,'solve'].join('/'))
    }
    required.push([key,'touch','offset','solve'].join('/'))
  }
  ok(required.length>0)
  equal([...keys].sort(),required.sort(),'E_CT_COVERAGE')
  return {contents,rows}
}
export function identity(build){
  ok(/^evidence\/controlled-[\w-]+$/.test(build),'E_CT_BUILD')
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
  const digest=p=>manifest(tree(p)).hash
  return {schema:'ct-browser/1',commit:git('rev-parse','HEAD'),dirty:!!git('status','--porcelain'),
    tools:manifest(toolFiles()).hash,lock:sha(file('package-lock.json')),qa:digest('qa'),build,
    controlled:digest(build),player:manifest(new Map(releaseFiles('dist').map(n=>[n,file('dist/'+n)]))).hash,
    observe:digest('dist-test'),
    platform:process.platform,arch:process.arch,node:process.version}
}
export function seal(build,browser,filter){
  const {contents,rows}=matrix()
  const selected=filter?rows.filter(r=>r.key===filter):rows
  ok(selected.length,'E_CT_EMPTY')
  const nav=navigation(Object.keys(contents).map(k=>({id:k.split('@')[0],revision:Number(k.split('@')[1])})),levels)
  return {source:identity(build),browser,contents,nav,scope:filter||'current',batch:randomUUID(),
    jobs:selected.flatMap(row=>['A','B','C'].map(variant=>({...row,variant,session:randomUUID()})))}
}
