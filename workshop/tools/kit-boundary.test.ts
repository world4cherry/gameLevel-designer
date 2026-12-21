import {createHash} from 'node:crypto'
import {copyFileSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {afterEach,expect,it} from 'vitest'

const roots:string[]=[]
const sha=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex')
afterEach(()=>{for(const root of roots.splice(0))rmSync(root,{recursive:true,force:true})})

// Tiny fake command handler for testing the shipped entry in isolation.
function fixture(opts:{version?:number,role?:string,expired?:boolean,scope?:string,leak?:boolean,plan?:boolean}={}){
  const root=mkdtempSync(resolve(tmpdir(),'交付 3.2-'))
  roots.push(root)
  const kit=resolve(root,'只读 目录'),cwd=resolve(root,'工作 区')
  mkdirSync(resolve(kit,'tools'),{recursive:true})
  mkdirSync(cwd)
  for(const name of ['author-run.mjs','kit-launch.mjs','kit-boundary.mjs'])
    copyFileSync(resolve('tools',name),resolve(kit,name))
  const scope=opts.scope??'H10'
  const version=scope==='H10'?2:1
  writeFileSync(resolve(kit,'kit.json'),JSON.stringify({
    schemaVersion:opts.version??version,scope,role:opts.role??'author'
  }))
  if(scope==='H10')writeFileSync(resolve(kit,'task.json'),JSON.stringify({
    schemaVersion:version,scope,purpose:'rehearsal',key:'demo@1',task:'T1',parent:null,session:'session-A',
    issuedAt:'2000-01-01T00:00:00Z',expiresAt:opts.expired?'2000-01-03T00:00:00Z':'2100-01-01T00:00:00Z'
  }))
  if(opts.leak){
    mkdirSync(resolve(kit,'sources'))
    writeFileSync(resolve(kit,'sources/test'),'sample')
  }
  if(opts.plan){
    mkdirSync(resolve(kit,'catalog'))
    writeFileSync(resolve(kit,'catalog/plan.json'),'{}')
  }
  writeFileSync(resolve(kit,'tools/kit.mjs'),"console.log('handler')\n")
  const names=readdirSync(kit,{recursive:true,encoding:'utf8'})
    .map(n=>n.replaceAll('\\','/')).filter(n=>!['tools','sources','catalog'].includes(n)).sort()
  const list=names.map(n=>{
    const file=readFileSync(resolve(kit,n))
    return [sha(file),file.length,n].join('\t')+'\n'
  }).join('')
  writeFileSync(resolve(kit,'public.tsv'),list)
  function run(args:string[],issued?:string){
    return spawnSync(process.execPath,[resolve(kit,'author-run.mjs'),...args],{
      cwd,encoding:'utf8',env:{...process.env,WORKSHOP_KIT_HASH:issued}
    })
  }
  const digest=sha(list)
  return {run,digest,kit,cwd,launch:(...args:string[])=>run(args,digest)}
}

it('requires a separately supplied digest, preserves failed attempts and isolates task identities',()=>{
  const kit=fixture()
  expect(kit.run(['init']).stderr).toContain('E_HASH')
  expect(kit.run(['init'],'0'.repeat(64)).stderr).toContain('E_HASH')
  expect(kit.launch('init').stderr).toContain('E_SCOPE')
  expect(readdirSync(resolve(kit.cwd,'selfcheck'))).toHaveLength(3)
})
it('admits a fresh root with spaces and captures only tool assurance',()=>{
  const kit=fixture()
  expect(kit.launch('preflight','--static').status).toBe(0)
  expect(kit.launch('init').stdout).toContain('handler')
  writeFileSync(resolve(kit.cwd,'selfcheck/demo@1.capture.json'),'{}')
  expect(kit.launch('check','demo@1','T1').status).toBe(0)
  expect(kit.launch('diagnose','demo@1').stdout).toContain('handler')
  expect(kit.launch('recheck','demo@1','T1').status).toBe(0)
  const attempts=resolve(kit.cwd,'selfcheck')
  const name=readdirSync(attempts).find(n=>!n.endsWith('.json'))!
  expect(JSON.parse(readFileSync(resolve(attempts,name,'boundary.json'),'utf8')))
    .toMatchObject({assurance:'tool-only',independence:'blocked'})
})
it('admits E03 samples only under the matching profile',()=>{
  const legacy=fixture({scope:'E03',leak:true,plan:true})
  expect(legacy.run(['source','lab@1']).status).toBe(0)
  expect(legacy.run(['init']).status).not.toBe(0)
  expect(legacy.run(['diagnose','lab@1']).stderr).toContain('E_SCOPE')
  expect(legacy.run(['recheck','lab@1','T1']).stderr).toContain('E_SCOPE')
  const task=fixture()
  for(const args of [['source','lab@1'],['cover','other@1'],['layout','other@1'],['layout','demo@1','bad'],
    ['diagnose','other@1'],['recheck','demo@1','wrong'],['check','demo@1','wrong']])
    expect(task.launch(...args).stderr).toContain('E_SCOPE')
})
it('rejects expired assignments, unsupported versions, role confusion and leaked sources',()=>{
  expect(fixture({expired:true}).launch('init').stderr).toContain('E_EXPIRED')
  expect(fixture({version:3}).launch('init').stderr).toContain('E_VERSION')
  expect(fixture({role:'QA'}).launch('init').stderr).toContain('E_VERSION')
  expect(fixture({leak:true}).launch('init').stderr).toContain('E_SCOPE')
  expect(fixture({plan:true}).launch('init').stderr).toContain('E_SCOPE')
})
it('rejects missing, changed and unrelated inputs before starting the handler',()=>{
  const kit=fixture()
  writeFileSync(resolve(kit.kit,'task.json'),'{}')
  expect(kit.launch('init').stderr).toContain('E_HASH')
  rmSync(resolve(kit.kit,'task.json'))
  expect(kit.launch('init').stderr).toContain('E_HASH')
  const other=fixture()
  writeFileSync(resolve(other.cwd,'other-task'),'unrelated')
  expect(other.launch('init').stderr).toContain('E_PATH')
})
