import {expect,it} from 'vitest'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {authorDiagnosis} from './author-diagnosis'

it('compiles a standalone draft verifier with no task or default historical examples',async()=>{
  mkdirSync('.cache',{recursive:true})
  const tmp=mkdtempDisposableSync(resolve('.cache','r12 试用-'))
  try{
    const root=tmp.path,main='./release-tools.mjs'
    const {buildTools}=await import(main)
    await buildTools(root)
    const read=(p:string)=>readFileSync(join(root,p),'utf8')
    for(const name of ['contracts/cli','contracts/author','tools/compose','tools/replay','tools/kit']){
      expect(read(name+'.mjs')).not.toMatch(/lab@1|gallery@1|L0[123]@|H10_COMPOSE|taskHash|WORKSHOP_APPROVED_|__AUTHOR_KIT__/)
    }
    writeFileSync(join(root,'kit.json'),'{"budget":{}}')
    const path=join(root,'data/levels/lab/1'),attempt=join(root,'selfcheck/1234567890123-abc123')
    mkdirSync(path,{recursive:true})
    mkdirSync(attempt,{recursive:true})
    for(const name of ['solution','acceptance','level'])
      writeFileSync(join(path,name+'.json'),readFileSync('../production/levels/lab/1/'+name+'.json'))
    const run=(...args:string[])=>spawnSync(process.execPath,['tools/kit.mjs',...args],{
      cwd:root,encoding:'utf8',env:{...process.env,KIT_HASH:'test',KIT_BYTES:'1',ATTEMPT:attempt,LEVEL_BUDGET:'{}'}
    })
    expect(run('source','lab@1').stderr).toContain('E_ARGS')
    expect(run('draft','lab@1').status).toBe(0)
    const data=JSON.parse(read('data/levels/lab/1/acceptance.json'))
    for(const row of data.cases)row.expected.settlements=1
    writeFileSync(join(path,'acceptance.json'),JSON.stringify(data))
    expect(run('draft','lab@1').stderr).toContain('E_NEGATIVE')
  }finally{tmp.remove()}
},30000)

it('isolates local diagnoses by revision, including interrupted attempts',()=>{
  mkdirSync('.cache',{recursive:true})
  const tmp=mkdtempDisposableSync(resolve('.cache','r12-diagnostics-'))
  try{
    for(const id of ['abc123','xyz123','nil123']){
      const path=join(tmp.path,'selfcheck/1234567890123-'+id)
      mkdirSync(path,{recursive:true})
      if(id!=='nil123')writeFileSync(join(path,'command.json'),JSON.stringify({op:'draft',args:[id+'@1']}))
    }
    const result=authorDiagnosis('abc123@1',tmp.path,'')
    expect(result.failures).toHaveLength(2)
    expect(result.failures[0]).toMatchObject({args:['abc123@1'],symptom:'缺少退出记录，保留中断现场后重试'})
    expect(result.failures[1]).toMatchObject({id:'1234567890123-nil123'})
  }finally{tmp.remove()}
})
