import {spawnSync} from 'node:child_process'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve} from 'node:path'
import {afterEach,expect,it} from 'vitest'
import {manifest,sha,tree} from '../workbench/catalog/manifest'
import {compileTools} from './kit-materials'
import {composeDraft} from './kit-compose'
import type {HandoffTask} from './handoff.ts'

const roots:string[]=[]
afterEach(()=>{for(const root of roots.splice(0))rmSync(root,{recursive:true,force:true})})
const write=(p:string,v:unknown)=>writeFileSync(p,JSON.stringify(v))
const read=(p:string)=>JSON.parse(readFileSync(p,'utf8'))

// A private command fixture for the existing gallery sample. No task is issued.
function fixture(){
  const root=mkdtempSync(resolve(tmpdir(),'草稿 组合-'))
  roots.push(root)
  const kit=resolve(root,'kit'),work=resolve(root,'work'),dir='data/levels/gallery/1'
  const checks=resolve(work,'selfcheck'),draft=resolve(work,dir),models=resolve(work,'data/models')
  const sample=resolve('../production/levels/gallery/1'),layout=read(resolve(sample,'layout.json'))
  const level=read(resolve(sample,'level.json'))
  mkdirSync(resolve(kit,'catalog/objects'),{recursive:true})
  mkdirSync(resolve(kit,'tools'))
  mkdirSync(draft,{recursive:true})
  mkdirSync(checks)
  for(const file of ['layout','level','solution','acceptance'])
    copyFileSync(resolve(sample,file+'.json'),resolve(draft,file+'.json'))
  return {kit,work,dir,checks,draft,models,sample,layout,level}
}

it('runs the restricted H10 compose, check, edit and recompose path before the first cover',()=>{
  const {kit,work,dir,checks,draft,models,layout}=fixture()
  const task={schemaVersion:2,scope:'H10',purpose:'rehearsal',key:'gallery@1',seed:42,parent:null,session:'test',
    issuedAt:'2000-01-01T00:00:00Z',expiresAt:'2100-01-01T00:00:00Z'}
  write(resolve(kit,'task.json'),task)
  write(resolve(kit,'kit.json'),{schemaVersion:2,scope:'H10',role:'author'})
  for(const name of ['kit-boundary.mjs','kit-launch.mjs','author-run.mjs'])copyFileSync(resolve('tools',name),resolve(kit,name))
  for(const [name,bytes] of compileTools(kit))if(name==='tools/compose.mjs')writeFileSync(resolve(kit,name),bytes)
  const catalog=resolve('../art-review/catalog')
  copyFileSync(resolve(catalog,'assets.json'),resolve(kit,'catalog/assets.json'))
  const assets=read(resolve(catalog,'assets.json')).assets
  for(const {asset} of layout.placements){
    const name='objects/'+assets.find((a:{id:string})=>a.id===asset).sha256+'.glb'
    copyFileSync(resolve(catalog,name),resolve(kit,'catalog',name))
  }
  const {tsv,hash}=manifest(tree(kit))
  writeFileSync(resolve(kit,'public.tsv'),tsv)
  const start=resolve(checks,'1700000000000-init00')
  mkdirSync(start)
  write(resolve(start,'command.json'),{issued:hash,op:'init'})
  const run=(...args:string[])=>spawnSync(process.execPath,[resolve(kit,'author-run.mjs'),'compose',dir,...args],
    {cwd:work,env:{...process.env,WORKSHOP_KIT_HASH:hash},encoding:'utf8'})
  const first=run()
  expect(first.status,first.stderr).toBe(0)
  expect(run('--check').status).toBe(0)
  const art=resolve(draft,'art.json'),old=sha(readFileSync(art)),oldModels=manifest(tree(models)).hash
  layout.placements[0].position[1]+=.01
  write(resolve(draft,'layout.json'),layout)
  expect(run('--check').stderr).toContain('E_IMMUTABLE')
  expect(sha(readFileSync(art))).toBe(old)
  const next=run()
  expect(next.status,next.stderr).toBe(0)
  expect(run('--check').status).toBe(0)
  expect(sha(readFileSync(art))).not.toBe(old)
  const history=readdirSync(checks).filter(n=>existsSync(resolve(checks,n,'composition.json'))).sort()
  expect(history).toHaveLength(2)
  const archive=resolve(checks,history[1],'archived')
  expect(sha(readFileSync(resolve(archive,'art.json')))).toBe(old)
  expect(manifest(tree(resolve(archive,'models'))).hash).toBe(oldModels)
  expect(existsSync(resolve(draft,'preview.webp'))).toBe(false)
  // Even with a missing capture marker, successful cover history blocks draft rebuild.
  const prior=resolve(checks,'1700000000001-cover0')
  mkdirSync(prior)
  write(resolve(prior,'command.json'),{issued:hash,op:'cover'})
  write(resolve(prior,'result.json'),{exitCode:0,kitHash:hash})
  expect(run().stderr).toContain('E_COMPOSE /captured')
},30000)

it('rejects unowned or altered derivatives and restores both outputs after a failed rebuild',()=>{
  const {checks,draft,models,work,dir,level}=fixture()
  const task={schemaVersion:2,scope:'H10',purpose:'rehearsal',key:'gallery@1',seed:42,session:'test'} as HandoffTask
  const kitHash='a'.repeat(64),asset=Buffer.from('marker')
  function attempt(id:string){
    const path=resolve(checks,'1700000000000-'+id)
    mkdirSync(path)
    write(resolve(path,'command.json'),{issued:kitHash,op:'compose',args:[dir]})
    write(resolve(path,'boundary.json'),{role:'author',scope:'H10',session:task.session,key:task.key})
    return path
  }
  function run(path:string){
    composeDraft(work,dir,level,task,path,kitHash,Buffer.from(path),new Map([[sha(asset),asset]]))
  }
  const first=attempt('first0'),art=resolve(draft,'art.json')
  write(art,{})
  expect(()=>run(first)).toThrow(/draft\/files/)
  rmSync(art)
  run(first)
  write(resolve(first,'result.json'),{exitCode:0,kitHash})
  const second=attempt('second')
  const original=readFileSync(art),model=resolve(models,sha(asset)+'.glb')
  write(art,{})
  expect(()=>run(second)).toThrow(/art.json/)
  writeFileSync(art,original)
  write(model,{})
  expect(()=>run(second)).toThrow(/models\/hash/)
  writeFileSync(model,asset)
  level.seed++
  expect(()=>run(second)).toThrow(/identity/)
  level.seed--
  write(resolve(second,'composition.json'),{untouched:true})
  expect(()=>run(second)).toThrow(/EEXIST/)
  expect(readFileSync(art)).toEqual(original)
  expect(readFileSync(model)).toEqual(asset)
  expect(read(resolve(second,'composition.json'))).toEqual({untouched:true})
  expect(readdirSync(resolve(second,'failed')).sort()).toEqual(['art.json','models'])
})
