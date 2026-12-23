import {it,expect} from 'vitest'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {acceptProbes,assertHost,profiles,readProfiles,verifyCandidate} from './touch-policy.mjs'

const registration='experiments/touch-environment.json'
const bytes=readFileSync(new URL('./touch-environment.json',import.meta.url))
const config=JSON.parse(bytes)
const sha=b=>createHash('sha256').update(b).digest('hex')
const engineering=profiles.engineering
const host={system:'win32',arch:'x64',ac:1,mask:4095,resolutionMs:1}
const row={browser:config.engineering,renderer:'example',visibility:'visible',inputs:0,lag:3,interval:16}
const alternative='123.4.5678.9'
it('loads a new engineering registration without changing approval or accepting browser drift',()=>{
  const other=readProfiles(JSON.stringify({...config,engineering:alternative}))
  expect(other.approved).toEqual(profiles.approved)
  expect(other.engineering.version).toBe(alternative)
  expect(acceptProbes([row,row,row],other.engineering)).toBe(false)
  expect(acceptProbes(Array(3).fill({...row,browser:alternative}),other.engineering)).toBe(true)
})
it.each([{schemaVersion:2},{engineering:undefined},{engineering:'auto'},{engineering:'1.2.3.*'},
  {engineering:1234},{approved:alternative},{mask:1}])('rejects incomplete or unapproved policy %o',bad=>{
  expect(()=>readProfiles(JSON.stringify({...config,...bad}))).toThrow()
})
it('keeps approval and engineering masks, versions and authority separate',()=>{
  expect(acceptProbes([row,row,row],engineering)).toBe(true)
  expect(acceptProbes([row,row,row],profiles.approved)).toBe(false)
  expect(acceptProbes([row,row],engineering)).toBe(false)
  expect(()=>assertHost(engineering,host)).not.toThrow()
})
it.each([{interval:14},{interval:19},{interval:18,lag:6},{interval:NaN},{lag:-1},{visibility:'hidden'},
  {renderer:'not the same'},{renderer:''},{browser:alternative},{inputs:1}])('rejects a bad preflight %o',bad=>{
  expect(acceptProbes([row,{...row,...bad},row],engineering)).toBe(false)
})
it.each([{mask:2047},{resolutionMs:15.625},{resolutionMs:null},{ac:0},{system:'linux'},{arch:'arm64'}])('rejects an incompatible host %o',bad=>{
  expect(()=>assertHost(engineering,{...host,...bad})).toThrow()
})
it('rejects drift, omitted receipts and attempts to carry over an approval',()=>{
  const candidate={kind:'engineering',environment:engineering,dirty:true,files:{source:'A',[registration]:sha(bytes)}}
  const source=Buffer.from(JSON.stringify(candidate))
  const pin=createHash('sha256').update(source).digest('hex')
  expect(verifyCandidate(source,pin,candidate)).toEqual(candidate)
  for(const files of [{source:'A'},{source:'A',[registration]:sha(bytes+' ')}]){
    const stale={...candidate,files},raw=Buffer.from(JSON.stringify(stale))
    expect(()=>verifyCandidate(raw,sha(raw),stale)).toThrow(/environment registration/)
  }
  for(const changed of [{dirty:false},{files:{source:'B'}},{environment:profiles.approved},{kind:'approved'}]){
    expect(()=>verifyCandidate(source,pin,{...candidate,...changed})).toThrow()
  }
  expect(()=>verifyCandidate(source,undefined,candidate)).toThrow()
  expect(()=>verifyCandidate(Buffer.from('{}'),pin,candidate)).toThrow()
})
