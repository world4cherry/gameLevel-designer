// The rehearsal lives next to one disposable checkout. No path provided by
// the exercise can move the checkout, create a live site or select a real home.
import assert from 'node:assert/strict'
import {existsSync,realpathSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve,basename} from 'node:path'
import {file,json,sha} from '../workbench/catalog/manifest.ts'
import {loadApproval,checkLive} from '../tools/approval.ts'
import {guardOutput} from '../tools/production.ts'

const [step,folder,base]=process.argv.slice(2)
assert.match(base,/^[a-f0-9]{64}$/)
assert.equal(folder,'../../chain','Only ../../chain is supported')
const workspace=resolve('../..'),root=resolve(folder)
assert.equal(basename(resolve('..')),'src')
assert.equal(basename(resolve('../../..')),'.cache')
assert.equal(realpathSync('.'),resolve('.'))
assert.equal(realpathSync(workspace),workspace)
guardOutput(root)
const pre=file(resolve(workspace,'qa-before.json')),plan=json(pre)
assert.match(plan.planHash,/^[a-f0-9]{64}$/)
assert(Date.parse(plan.created)<=Date.now())
const identity={base,beforeHash:sha(pre),planHash:plan.planHash,created:plan.created}
const marker=resolve(root,'baseline.json')
checkLive(loadApproval(base))
if(step==='prepare'){
  assert(!existsSync(root),'Use an unused sandbox')
  mkdirSync(root)
  writeFileSync(marker,JSON.stringify(identity,null,2)+'\n',{flag:'wx'})
}else{
  assert.equal(realpathSync(root),root)
  assert.deepEqual(json(file(marker)),identity)
}
