import {it,expect,vi} from 'vitest'
import {execFileSync} from 'node:child_process'
import {cpSync,mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {schedule,checkScope,report,targets} from './runs'
import {options} from './replay-core'

const root='../production/levels'
const sha=(content:string|Buffer)=>createHash('sha256').update(content).digest('hex')
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8'))
const save=(path:string,v:unknown)=>writeFileSync(path,JSON.stringify(v))

it('A07.3 schedules 18 wins, 20 negatives and 3 offsets plus separate historical suites',async()=>{
  const {scope,jobs}=schedule(['--all'],root)
  const ids=await checkScope(scope,jobs)
  expect(ids.map(r=>r.id+'@'+r.revision)).toEqual(['L01@6','L02@6','L03@6'])
  expect(jobs).toHaveLength(15)
  const group=(kind:string)=>jobs.filter(j=>j.group.startsWith(kind)).map(j=>options(j.args))
  expect(group('normal').flatMap(o=>o.modes)).toHaveLength(18)
  expect(group('normal').filter(o=>o.selections[0].id==='L03').map(o=>o.seed)).toEqual([42,43,44])
  expect(group('negative').reduce((n,o)=>{
    const {id,revision}=o.selections[0]
    return n+o.modes.length*read(root+'/'+id+'/'+revision+'/acceptance.json').cases.length
  },0)).toBe(20)
  expect(group('offset').map(o=>[o.modes,o.offset])).toEqual(Array(3).fill([['touch'],4]))
  expect(targets('history')).toHaveLength(12)
  for(const suite of ['history','lab','gallery','sample']){
    const {jobs}=schedule(['--all','--scope',suite],root)
    expect(jobs).toHaveLength(targets(suite).length)
    expect(jobs.every(j=>j.id!=='interaction')).toBe(true)
    expect(jobs.every(j=>options(j.args).viewport===(suite==='history'?undefined:'390x844'))).toBe(true)
  }
})

it.each([[],['--all','--scope',''],['--all','--scope','wrong'],['--all','--mode','mouse','--mode','touch'],
  ['--id','lab','--revision','1','--revision','2'],['--all','--id','lab'],['--all','--seed','42']])(
  'A07.2 rejects ambiguous selection %#',(...args)=>expect(()=>schedule(args,root)).toThrow())

it('A07.3 missing official revision and trimmed negative cases cannot shrink a suite',async()=>{
  mkdirSync('.cache',{recursive:true})
  using tmp=mkdtempDisposableSync('.cache/suite-')
  const {scope,jobs}=schedule(['--all','--levels',tmp.path+'/levels'],root)
  await expect(checkScope(scope,jobs)).rejects.toThrow('E_MISSING')
  cpSync('../production/models',tmp.path+'/models',{recursive:true})
  const dir=tmp.path+'/levels/L01/6'
  cpSync(root+'/L01/6',dir,{recursive:true})
  const acceptance=read(dir+'/acceptance.json')
  acceptance.cases.pop()
  save(dir+'/acceptance.json',acceptance)
  const manifest=read(dir+'/resources.json')
  const file=manifest.files.find((f:any)=>f.name==='acceptance.json')
  const bytes=readFileSync(dir+'/acceptance.json')
  Object.assign(file,{bytes:bytes.length,sha256:sha(bytes)})
  save(dir+'/resources.json',manifest)
  await expect(checkScope(scope,jobs)).rejects.toThrow('E_INCOMPLETE L01@6')
})

it('A07.4 audits retain the original report and reject a changed screenshot, trajectory or index',async()=>{
  mkdirSync('evidence',{recursive:true})
  using dir=mkdtempDisposableSync('evidence/suite-fixture-')
  using replay=mkdtempDisposableSync('evidence/replay-fixture-')
  const plan=schedule(['--id','lab','--revision','1','--levels',root,'--case','solution'],root)
  const inputs=await checkScope(plan.scope,plan.jobs)
  const r=replay.path.replaceAll('\\','/'),d=dir.path.replaceAll('\\','/')
  const run=r+'/case-1'
  cpSync(root+'/lab/1',r+'/levels/lab/1',{recursive:true})
  const test={id:'lab',revision:1,seed:42,mode:'touch',caseId:'solve',kind:'solution',path:run+'.json'}
  const buildHash=sha('build')
  writeFileSync(r+'/build.tsv','build')
  writeFileSync(r+'/content-0.tsv','content')
  writeFileSync(run+'.png','image')
  writeFileSync(run+'.frames.json','{}')
  save(run+'.json',{...test,buildHash,levelId:'lab',device:'Edge touch',result:'通过',
    actual:{contentHash:sha('content'),kind:'solution',observedSeed:42},evidence:[run+'.png',run+'.frames.json']})
  save(r+'/summary.json',{cases:[test],command:plan.jobs[0].args,buildHash,errors:[]})
  const tree=execFileSync(process.execPath,['tools/hash.mjs',r,d+'/1.tsv'],{encoding:'utf8'}).split(' ')[0]
  save(d+'/plan.json',{...plan,inputs,command:plan.jobs[0].args})
  save(d+'/index.json',[{id:'lab',rev:'1',path:r,count:1,group:'single',tree,exit:0,
    errors:[],failed:[],digest:sha(readFileSync(r+'/summary.json'))}])
  writeFileSync(d+'/run.tsv',sha(readFileSync(d+'/plan.json'))+'\t'+sha(readFileSync(d+'/index.json'))+'\n')
  const prev=process.exitCode
  const log=vi.spyOn(console,'log').mockImplementation(()=>{})
  try{
    expect(report(d).result).toBe('通过')
    for(const target of [run+'.png',run+'.frames.json',run+'.json',d+'/index.json']){
      const original=readFileSync(target)
      writeFileSync(target,target.endsWith('index.json')?'[]':'corrupt')
      expect(report(d).result).toBe('失败')
      expect(process.exitCode).toBe(1)
      writeFileSync(target,original)
    }
    expect(read(d+'/report.json').result).toBe('通过')
  }finally{process.exitCode=prev;log.mockRestore()}
})
