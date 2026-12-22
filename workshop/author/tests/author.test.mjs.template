import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {join,dirname} from 'node:path'
import {mkdirSync,mkdtempSync,copyFileSync,readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs'
import {root,verify,json,folder} from '../tools/files.mjs'

const initial=verify()
const cwd=mkdtempSync(join(folder(root,'.author-check'),'test-'))
const listing=json(join(root,'runtime-manifest.json'))
for(const f of ['runtime-manifest.json',...Object.keys(listing)]){
  mkdirSync(dirname(join(cwd,f)),{recursive:true})
  copyFileSync(join(root,f),join(cwd,f))
}
function run(expected,...params){
  const r=spawnSync(process.execPath,['tools/level.mjs',...params],{cwd,encoding:'utf8',timeout:45000})
  if(r.error)throw r.error
  if(expected){
    assert.equal(r.status,1,params.join(' '))
    assert.match(r.stderr+r.stdout,expected)
  }else{
    assert.equal(r.status,0,r.stderr)
    return JSON.parse(r.stdout)
  }
}
const id='unit-scratch',project=join(cwd,'projects',id)
const file=path=>join(project,path)
test('空目录离线静态预检与素材核对',()=>{
  assert.equal(run(null,'doctor','--static').audit.models,739)
})
test('查询、能力缺口与组合错误',()=>{
  assert.ok(run(null,'capabilities','rule').length)
  assert.match(JSON.stringify(run(null,'author','search','*','不存在的特性XYZ')),/关键词/)
  run(/issues/,'author','inspect','notInstalled@8')
  assert.ok(run(null,'assets','家具').matched>0)
})
test('非法路径、设备名和越界修订被拒绝',()=>{
  for(const s of ['../x','x/y','NUL','con.txt','a.','x@2147483648'])run(/E_ARGS/,'create',s)
  assert.equal(existsSync(join(cwd,'x')),false)
})
test('建关、拒绝覆盖和空白草稿校验',()=>{
  const a=run(null,'create',id,'74')
  assert.equal(a.key,id+'@1')
  run(/已存在/,'create',id)
  assert.deepEqual(json(join(cwd,a.path,'solution.json')).steps,[])
  run(/E_/,'draft',id)
  run(/E_/,'export',id)
  assert.ok(!existsSync(join(cwd,'output')))
})
test('无效预算不遗留无法诊断的尝试',()=>{
  const path=file('budget.json'),before=readdirSync(file('selfcheck'))
  writeFileSync(path,'{')
  run(/JSON/,'usage',id)
  assert.deepEqual(readdirSync(file('selfcheck')),before)
  writeFileSync(path,'{}')
  assert.ok(run(null,'diagnose',id).failures.length>=2)
})
test('修订不覆盖旧关卡，不带入已生成证据',()=>{
  assert.equal(run(null,'revise',id+'@1').key,id+'@2')
  assert.deepEqual(run(null,'list'),[{id,revisions:[1,2]}])
  for(const n of [1,2]){
    const p=file('data/levels/'+id+'/'+n)
    assert.equal(readdirSync(p).length,3)
    for(const f of readdirSync(p)){
      const v=json(join(p,f))
      assert.equal(v.revision,n)
      assert.equal(v.seed,74)
    }
  }
})
test('素材选择超额和未知词均被拒绝',()=>{
  const plan={slots:[{keywords:['chair'],position:[0,0,0],extent:1}],maxBytes:1}
  const p=file('selfcheck/selection.json')
  writeFileSync(p,JSON.stringify(plan))
  run(/E_BUDGET/,'choose',p)
  plan.maxBytes=5000000
  writeFileSync(p,JSON.stringify(plan))
  assert.ok(run(null,'choose',p).items.length)
  plan.slots[0].keywords=['zz-test-missing']
  writeFileSync(p,JSON.stringify(plan))
  run(/E_NO_MATCH/,'choose',p)
})
test('工具和运行文件变更可检出，原件不变',()=>{
  for(const path of ['tools/site.mjs','runtime/kit.json']){
    const p=join(cwd,path),bytes=readFileSync(p)
    writeFileSync(p,Buffer.concat([bytes,Buffer.from('\n')]))
    run(/E_INTEGRITY/,'doctor','--static')
    writeFileSync(p,bytes)
  }
  assert.equal(run(null,'doctor','--static').kitHash,initial.digest)
  assert.deepEqual(verify(),initial)
})
