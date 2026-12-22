import {it,expect,afterAll} from 'vitest'
import {join,resolve} from 'node:path'
import {existsSync,mkdirSync,renameSync,writeFileSync,mkdtempDisposableSync,readFileSync} from 'node:fs'
import {schedule,inspect,parsePlan,allocate,changed,enough,batchCLI,summarize,feedback,evidenceHash} from './batch.mjs'

const file='one.json',sha256='a'.repeat(64)
const plan={schemaVersion:1,volumeBytes:2**30,reserveBytes:1,items:[{file,sha256}]}
const parse=p=>parsePlan(Buffer.from(JSON.stringify(p)))
it('accepts a plain relative JSON item and exact digest',()=>{
  expect(parse(plan)).toEqual(plan)
})
it.each(['../x.json','a/b.json','..\\b.json','a.json:ads','a.js','a.json ','/a.json','x\n.json'])('rejects %s',file=>{
  expect(()=>parse({...plan,items:[{file,sha256}]})).toThrow()
})
it.each([{items:[]},{items:Array(257).fill({file,sha256})},{items:[{file,sha256,code:''}]},
  {reserveBytes:1.5},{reserveBytes:-1},{volumeBytes:0},{volumeBytes:2**53},{command:'x'},{schemaVersion:2}])('rejects %j',extra=>{
  expect(()=>parse({...plan,...extra})).toThrow()
})
it('rejects duplicate keys and unpinned requests',()=>{
  expect(()=>parsePlan(Buffer.from('{"items":[],'+JSON.stringify(plan).slice(1)))).toThrow('E_PLAN')
  expect(()=>batchCLI(['run','input','bad','output'],'.')).toThrow('E_BATCH_ARGS')
  expect(()=>batchCLI(['resume','input',sha256,'output','0'],'.')).toThrow('E_BATCH_ARGS')
})
it('splits on whole items, including exact boundaries',()=>{
  const jobs=[3,7,5,8].map((bytes,i)=>({key:String(i),bytes,sha256}))
  const info=allocate(jobs,10)
  expect(info.rows.map(r=>r.volume)).toEqual([1,1,2,3])
  expect(info.totalBytes).toBe(23)
  expect(()=>allocate(jobs,7)).toThrow('E_VOLUME item-4')
  expect(changed(info,info)).toEqual([])
  expect(changed(info,allocate([jobs[1],jobs[0],...jobs.slice(2)],10))).toEqual(['0','1'])
  expect(changed(info,{...info,kit:'new'})).toHaveLength(4)
})
it('reserves free space with integer arithmetic even on large disks',()=>{
  expect(enough(31n,30,1)).toBe(true)
  expect(enough(9007199254740992n,Number.MAX_SAFE_INTEGER,2)).toBe(false)
})
it('does not count previous attempts or disclose source identity, paths and logs',()=>{
  const history=[{status:'failed',code:'E_CHECK',phase:'check'},{status:'passed'}]
  const row={index:1,attempts:2,history,key:'secret',path:'secret',status:'passed',details:'secret'}
  const summary=summarize([row,{...row,index:2,status:'pending',history:[]}],'space')
  expect(summary).toMatchObject({status:'paused',passed:1,remaining:1,failed:0})
  const data=feedback(summary)
  expect(JSON.stringify(data)).not.toContain('secret')
  expect(data.items[0].firstFailure.code).toBe('E_CHECK')
  expect(summarize([{...row,loss:true}]).status).toBe('review')
  expect(summarize([row]).status).toBe('complete')
})
mkdirSync('.cache',{recursive:true})
const tmp=mkdtempDisposableSync(resolve('.cache','batch-tests-'))
afterAll(()=>tmp.remove())
it('a changed image, changed first failure or new file invalidates the evidence',()=>{
  const f=join(tmp.path,'shot.png')
  writeFileSync(f,'one')
  const original=evidenceHash(tmp.path)
  writeFileSync(f,'two')
  const changed=evidenceHash(tmp.path)
  expect(original).not.toBe(changed)
  writeFileSync(join(tmp.path,'failure.json'),'{}')
  expect(evidenceHash(tmp.path)).not.toBe(changed)
})
it('rejects a changed plan before creating an output directory',()=>{
  const src=join(tmp.path,'plan.json'),out=join(tmp.path,'results')
  writeFileSync(src,JSON.stringify(plan))
  expect(()=>batchCLI(['run',src,sha256,out],tmp.path)).toThrow('E_PLAN_HASH')
  expect(existsSync(out)).toBe(false)
  expect(readFileSync(src,'utf8')).toBe(JSON.stringify(plan))
})

it('distinguishes missing or changed first-failure receipts from genuine interruptions',()=>{
  const dir=join(tmp.path,'volume-1','item-1','attempt-000001')
  mkdirSync(dir,{recursive:true})
  const item={volume:1,index:1,sha256}
  const path=join(dir,'result.json')
  const check=prior=>inspect(tmp.path,item,null,sha256,prior)
  expect(check().status).toBe('interrupted')
  const value={planHash:sha256,sha256,phase:'check',status:'failed',code:'E_CHECK',evidence:evidenceHash(dir)}
  const bytes=JSON.stringify(value)
  writeFileSync(path,bytes)
  const first=check()
  expect(first.status).toBe('failed')
  expect(JSON.stringify(feedback(summarize([first])))).not.toContain(first.history[0].receipt)
  renameSync(path,join(tmp.path,'prior-result.json'))
  const missing=check(first)
  expect(missing).toMatchObject({status:'missing',loss:true})
  expect(missing.history[0].phase).toBe('check')
  expect(check(missing).loss).toBe(true)
  writeFileSync(path,JSON.stringify({...value,phase:'cover'}))
  const changed=check(missing)
  expect(changed).toMatchObject({status:'invalid',loss:true})
  writeFileSync(path,bytes)
  expect(check(changed)).toEqual(first)
})

it('runs untried items before retries and preserves the returned row in the failed total',()=>{
  const rows=['passed','failed','pending','interrupted','failed'].map((status,i)=>({
    key:'lab@'+(i+1),attempts:[1,1,0,1,2][i],status,history:[]
  }))
  expect(schedule(rows).map(([i])=>i)).toEqual([2,1,3,4])
  expect(schedule(rows,['lab@2']).map(([i])=>i)).toEqual([2,3,4])
  expect(summarize(rows)).toMatchObject({passed:1,failed:3,remaining:4,status:'failed'})
  expect(rows[1].status).toBe('failed')
})
