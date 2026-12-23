// Standalone engineering receipts never grant a production approval.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {lstatSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {resolve,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'

const policy=Object.freeze({system:'win32',arch:'x64',channel:'msedge',mask:4095,ac:1,timerMs:1})
const digest=data=>createHash('sha256').update(data).digest('hex')
const registration='experiments/touch-environment.json'
const configBytes=readFileSync(new URL('./touch-environment.json',import.meta.url))
// v1 approvals predate environment manifests. Retain the original approved
// channel's exact pin independently of subsequent engineering registrations.
const legacyApproval='914453d6cc0381b316b93279a67b94d22ff021b2d96e4bf223e215440149e2e1'
export function readProfiles(data){
  const config=JSON.parse(data)
  assert.deepEqual(Object.keys(config).sort(),['approved','engineering','schemaVersion'])
  assert.equal(config.schemaVersion,1)
  for(const key of ['engineering','approved'])assert.match(config[key],/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){3}$/)
  assert.equal(digest(config.approved),legacyApproval,'approved browser registration changed')
  return Object.freeze({
    engineering:Object.freeze({...policy,version:config.engineering}),
    approved:Object.freeze({...policy,version:config.approved})
  })
}
export const profiles=readProfiles(configBytes)
const registrationHash=digest(configBytes)
export function acceptProbes(rows,profile){
  return Array.isArray(rows)&&rows.length===3&&rows.every(q=>
    q?.visibility==='visible'&&q.inputs===0&&Number.isFinite(q.interval)&&q.interval>14&&q.interval<19&&
    Number.isFinite(q.lag)&&q.lag>=0&&q.lag<q.interval/3&&typeof q.renderer==='string'&&
    q.renderer.trim().length>0&&q.renderer===rows[0].renderer&&q.browser===profile.version)
}
export function assertHost(profile,host){
  for(const key of ['system','arch','mask','ac'])assert.equal(host[key],profile[key],key)
  assert(Number.isFinite(host.resolutionMs)&&host.resolutionMs>0&&host.resolutionMs<=profile.timerMs,'timer')
}
function candidate(){
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
  const files={}
  const scan=name=>{
    const st=lstatSync(name)
    assert(!st.isSymbolicLink(),name)
    if(st.isDirectory()){
      for(const file of readdirSync(name).sort()){
        if(['node_modules','__pycache__','.cache'].includes(file))continue
        scan(name+'/'+file)
      }
    }else{
      assert(st.isFile(),name)
      files[name]=digest(readFileSync(name))
    }
  }
  for(const name of ['tools','contracts','engine','player','experiments','dist-test','package.json',
    'package-lock.json','../production/levels/L03/6'])scan(name)
  assert(files['dist-test/index.html'],'missing observation build')
  assert.equal(files[registration],registrationHash,'environment registration drift')
  const status=git('status','--porcelain','--','.','../production')
  return {schemaVersion:1,kind:'engineering',environment:profiles.engineering,node:process.version,
    commit:git('rev-parse','HEAD'),dirty:!!status,status,files}
}
export function verifyCandidate(bytes,pin,current){
  assert.match(pin,/^[a-f0-9]{64}$/)
  assert.equal(digest(bytes),pin,'candidate pin')
  const sealed=JSON.parse(bytes)
  assert.equal(sealed.kind,'engineering')
  assert.deepEqual(sealed.environment,profiles.engineering)
  assert.equal(sealed.files?.[registration],registrationHash,'missing or changed environment registration')
  assert.deepEqual(sealed,current,'candidate drift')
  return sealed
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [action,path,pin]=process.argv.slice(2)
  const rel=relative(resolve('..'),resolve(path))
  assert(isAbsolute(rel)||rel.startsWith('..\\')||rel.startsWith('../'),'place receipt outside the checkout')
  if(action==='seal'){
    const bytes=JSON.stringify(candidate(),null,2)+'\n'
    writeFileSync(path,bytes,{flag:'wx'})
    console.log(digest(bytes))
  }else if(action==='verify'){
    verifyCandidate(readFileSync(path),pin,candidate())
  }else throw Error('use seal or verify')
}
