// Recompute the outer transcript using the independently supplied kit digest.
// Retain the summary hash outside the author environment. The host still needs
// an independent, complete attestation for any AI session.
import {createReadStream,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {regular,sha} from './kit-boundary.mjs'

const [audit,kit,mode]=process.argv.slice(2)
assert(audit&&kit&&['--record','--check'].includes(mode))
const issued=process.env.WORKSHOP_KIT_HASH
assert.match(issued,/^[a-f0-9]{64}$/)
// The supervisor verified the complete kit before and after execution.
// Recheck that archived task binding without reopening an expired session.
const manifest=regular(resolve(kit,'public.tsv'))
assert.equal(sha(manifest),issued)
const data=regular(resolve(kit,'task.json'))
assert(manifest.toString().split('\n').includes([sha(data),data.length,'task.json'].join('\t')))
const task=JSON.parse(data)
assert.equal(task.scope,'H10')
const path=name=>resolve(audit,name)
assert.equal(readFileSync(path('status.txt'),'utf8'),'0 0 0\n')
const log=readFileSync(path('session.jsonl'),'utf8').trimEnd().split('\n').map(line=>JSON.parse(line))
assert.deepEqual(log.map(r=>r.event),['start','probe','probe','end'])
assert.deepEqual(log.slice(1,3).map(r=>r.role),['parent','child'])
assert(log.every(r=>r.scope==='tool-only'&&r.independence==='blocked'))
assert(log[0].digest===issued&&log[3].digest===issued&&log[3].status===0&&log[3].signal===null)
for(const [key,file] of [['channel','author-channel.mjs'],['boundary','kit-boundary.mjs']])
  assert.equal(log[0][key],sha(readFileSync(new URL(file,import.meta.url))))
const lines=name=>createInterface({input:createReadStream(path(name+'.jsonl')),crlfDelay:Infinity})
const outputs=lines('responses')[Symbol.asyncIterator]()
let count=0,denied=0,images=0,closed=false
const commands=[]
for await(const raw of lines('requests')){
  const response=await outputs.next()
  assert(!closed&&!response.done,'E_INCOMPLETE')
  const reply=JSON.parse(response.value)
  assert(reply.seq===++count&&reply.request===sha(raw),'E_BINDING')
  assert(Date.parse(reply.at)<=Date.parse(reply.finished))
  if(reply.denied){denied++;continue}
  const request=JSON.parse(raw)
  if(request.op==='run'){
    assert(Number.isInteger(reply.exitCode))
    commands.push({seq:count,op:request.args[0],exitCode:reply.exitCode})
  }else if(request.op==='image'){
    assert.equal(sha(Buffer.from(reply.base64,'base64')),reply.sha256)
    images++
  }else if(request.op==='read')assert.equal(sha(reply.text),reply.sha256)
  else if(request.op==='write')assert.equal(sha(JSON.stringify(request.value,null,2)+'\n'),reply.sha256)
  else if(request.op==='list')assert(Array.isArray(reply.entries))
  else{
    assert(request.op==='close'&&reply.closed===true)
    closed=true
  }
}
assert(closed&&(await outputs.next()).done,'E_INCOMPLETE')
const hashes={}
for(const name of ['requests.jsonl','responses.jsonl','session.jsonl','status.txt']){
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(path(name)))hash.update(chunk)
  hashes[name]=hash.digest('hex')
}
const summary={version:1,scope:'tool-only',independence:'blocked',issued,session:task.session,
  channel:log[0].channel,boundary:log[0].boundary,
  started:log[0].at,ended:log[3].at,count,denied,images,commands,hashes}
if(mode==='--record')writeFileSync(path('summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'})
else assert.deepEqual(JSON.parse(readFileSync(path('summary.json'),'utf8')),summary)
console.error('tool-only / blocked',sha(readFileSync(path('summary.json'))))
