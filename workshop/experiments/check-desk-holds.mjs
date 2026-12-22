// Reproduce a returned revision between two limited runs, without opening a browser.
// Use a new output and archive. Both deliberate browser failures must stay failures.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {openBatch} from '../workbench/batch/review.ts'

const dir=resolve(process.argv[2])
const local=mkdtempSync(join(dir,'holds-'))
const read=path=>JSON.parse(readFileSync(path,'utf8'))
const desk=read(join(dir,'desk.json'))
assert.deepEqual(desk.batches.map(b=>b.id),['original','repair'])
const [first,repair]=desk.batches.map(b=>({...b,plan:resolve(dir,b.plan),out:join(local,b.id)}))
const config=join(local,'desk.json'),home=join(local,'home')
const data={...desk,root:resolve(dir,desk.root),batches:[first]}
const save=()=>writeFileSync(config,JSON.stringify(data))
save()
process.env.WORKSHOP_BROWSER_PATH=join(local,'no-browser.exe')
const test=await openBatch({home,config,mode:'演练'})
const start=test.state()
const paused=await test.change({action:'run',batch:first.id,token:start.token,limit:1})
const [row,next]=paused.batches[0].rows
assert.equal(paused.batches[0].pause,'limit')
assert.equal(row.history[0].code,'E_BROWSER_MISSING')
assert.equal(next.status,'pending')
assert.equal(row.axes.functional,'blocked')
assert.deepEqual(row.actions,['return'])
const returned=await test.change({token:paused.token,action:'return',batch:first.id,key:row.key,note:'模拟环境失败'})
data.batches.push(repair)
save()
assert.ok(test.state().batches[1].problem) // lab@2 has not been returned
repair.from={batch:first.id,key:row.key}
save()
assert.throws(()=>test.state(),/变化/) // old entries cannot be silently redirected
const resumed=await openBatch({home,config,mode:'演练'})
const before=resumed.state()
assert.equal(before.batches[1].problem,undefined)
assert.deepEqual(before.batches[0].rows[0].actions,[])
assert.ok(before.batches[0].canResume)
const done=await resumed.change({action:'resume',batch:first.id,token:before.token,limit:1})
const [old,second]=done.batches[0].rows
assert.deepEqual(old.history,row.history)
assert.deepEqual(old.events,returned.events)
assert.equal(second.history[0].code,'E_BROWSER_MISSING')
assert.deepEqual(resumed.feedback(first.id).items.map(x=>x.attempts),[1,1])
const formal=await openBatch({home,config,mode:'正式'})
const independent=formal.state()
assert.deepEqual(independent.events,[])
assert.ok(independent.batches[1].problem)
writeFileSync(join(local,'result.json'),JSON.stringify({head:row.proof,old,second,isolated:true},null,2))
console.log(local)
