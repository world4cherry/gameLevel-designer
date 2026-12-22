import {it,expect,vi,beforeEach,afterEach} from 'vitest'
import {mkdirSync,mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import * as approval from './approval'
import {type BudgetPolicy,measureApproved,measureInstallation} from './batch-budget'
import {manifest,tree} from '../workbench/catalog/manifest'
import {verifyDelivery,deliveryUsage} from './production'

let kit:ReturnType<typeof mkdtempDisposableSync>, kitHash:string
const id='a'.repeat(64),old='b'.repeat(64)
const origin={commit:'c'.repeat(40),dirty:true}
const players={release:'d'.repeat(64),observe:'e'.repeat(64)}
function pack(budget={}){
  const meta=Buffer.from(JSON.stringify({schemaVersion:1,scope:'E03',budget,origin,players}))
  writeFileSync(resolve(kit.path,'kit.json'),meta)
  const list=manifest(new Map([['kit.json',meta]]))
  kitHash=list.hash
  writeFileSync(resolve(kit.path,'public.tsv'),list.tsv)
}
beforeEach(()=>{
  mkdirSync('.cache',{recursive:true})
  kit=mkdtempDisposableSync(resolve('.cache','budget-'))
  pack()
  // Only substitute the approval store. Meter real, unmodified production files.
  vi.spyOn(approval,'approvalRoot').mockReturnValue(resolve('..'))
})
afterEach(()=>{vi.restoreAllMocks();kit.remove()})

function approvalOf(keys:string[],previous:string|null=null){
  const members=keys.map(key=>{
    const {info}=verifyDelivery('../production/levels/'+key.replace('@','/'))
    return {id:info.id,key,revision:info.revision,delivery:info.hash,seed:info.seed,
      parent:key==='L01@6'?'L01@4':null}
  })
  return {members,previous,defaultKey:keys[0],source:origin,playerHash:players.release,
    observeHash:players.observe} as approval.Approval
}
function setup(keys=['L01@6'],previous?:approval.Approval){
  const snapshot=approvalOf(keys,previous?old:null)
  vi.spyOn(approval,'loadApproval').mockImplementation(hash=>hash===old?previous!:snapshot)
  const policy:BudgetPolicy={approval:id,source:'模拟授权',defaultKey:keys[0],
    members:keys.map(key=>({key,kit:kit.path,kitHash,budget:{}}))}
  return {policy,snapshot}
}
it('meters the manifest itself and rejects changed, missing or unbound installations',()=>{
  const measured=measureInstallation(kit.path,kitHash)
  const bytes=[...tree(kit.path).values()].reduce((sum,b)=>sum+b.length,0)
  expect(measured.bytes).toBe(bytes)
  expect(()=>measureInstallation(kit.path,old)).toThrow('E_BUDGET')
  writeFileSync(resolve(kit.path,'extra'),Buffer.of(1))
  expect(()=>measureInstallation(kit.path,kitHash)).toThrow('E_BUDGET')
  expect(()=>measureInstallation('',kitHash)).toThrow('E_BUDGET')
})
it('checks no cap, equality, one byte over, zero, unknown keys and invalid limits',()=>{
  const {policy}=setup()
  const result=measureApproved(id,policy)
  expect(result.status).toContain('未设上限')
  const installation=result.levels[0].installation.bytes
  const {collection}=result.usage
  const level=result.usage.levels[0].bytes
  expect(collection).toBe(level)
  policy.collection=collection
  policy.members[0].budget={installation,level}
  expect(measureApproved(id,policy).status).toContain('均满足')
  for(const field of ['collection','installation','level'] as const){
    const cap={collection,installation,level}[field]
    for(const value of [cap-1,0,-1,1.5,Number.MAX_SAFE_INTEGER+1]){
      const bad=structuredClone(policy)
      if(field==='collection')bad.collection=value
      else bad.members[0].budget[field]=value
      expect(()=>measureApproved(id,bad)).toThrow('E_BUDGET')
    }
  }
  expect(()=>measureApproved(id,{...policy,bytes:1} as BudgetPolicy)).toThrow('E_BUDGET')
})
it('rejects contradictions with the issued budget rather than silently taking a larger cap',()=>{
  const limit=deliveryUsage([verifyDelivery('../production/levels/L01/6')]).collection
  pack({installation:1e6,level:limit,collection:limit})
  const {policy}=setup()
  policy.members[0].budget={installation:1e6,level:limit}
  policy.collection=limit+1
  expect(()=>measureApproved(id,policy)).toThrow('limits/collection')
  policy.collection=limit
  expect(measureApproved(id,policy).usage.collection).toBeGreaterThan(0)
})
it('recalculates only the approved versions, retaining the complete ordered previous set',()=>{
  const previous=approvalOf(['L01@4','L02@6'])
  const {policy,snapshot}=setup(['L01@6','L02@6'],previous)
  const original=structuredClone(previous)
  const {usage,levels}=measureApproved(id,policy)
  expect(levels[0].previous).toBe('L01@4')
  expect(usage.levels.map(v=>v.key)).toEqual(['L01@6','L02@6'])
  const [desk,rail]=['L01','L02'].map(id=>verifyDelivery('../production/levels/'+id+'/6'))
  const shared=[...desk.models].reduce((n,[k,b])=>n+(rail.models.has(k)?b.length:0),0)
  expect(shared).toBeGreaterThan(0)
  expect(usage.collection).toBe(usage.levels[0].bytes+usage.levels[1].bytes-shared)
  expect(()=>measureApproved(id,{...policy,defaultKey:'L02@6'})).toThrow('E_BUDGET')
  expect(()=>measureApproved(id,{...policy,members:policy.members.slice(1)})).toThrow('E_BUDGET')
  snapshot.members.pop()
  policy.members.pop()
  expect(()=>measureApproved(id,policy)).toThrow('removed')
  expect(previous).toEqual(original)
})
it('rejects duplicate IDs across revisions, and stale same-key content',()=>{
  const dup=setup(['L01@4','L01@6'])
  expect(()=>measureApproved(id,dup.policy)).toThrow('duplicate')
  const same=setup(['L02@6'],approvalOf(['L02@6']))
  same.snapshot.members[0].delivery=old
  expect(()=>measureApproved(id,same.policy)).toThrow('previous')
})
it('shares model bytes across members only once',()=>{
  const docs=[1,2].map(rev=>verifyDelivery('../production/levels/gallery/'+rev,{draft:true}))
  const [name,model]=[...docs[0].models][0]
  // Memory-only metering fixture. No delivery is created for this combination.
  docs[1].models.set(name,model)
  const measured=deliveryUsage(docs)
  const shared=[...docs[0].models].reduce((n,[k,v])=>n+(docs[1].models.has(k)?v.length:0),0)
  expect(shared).toBeGreaterThan(0)
  expect(measured.collection).toBe(measured.levels.reduce((n,i)=>n+i.bytes,0)-shared)
})
