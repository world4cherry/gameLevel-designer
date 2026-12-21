import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {resolve,dirname,posix} from 'node:path'
import {tmpdir} from 'node:os'
import {it,expect} from 'vitest'
import {file,json,manifest,tree} from '../workbench/catalog/manifest'
import pins from './intake-pins.json'
import {auditCatalog} from './intake-assets'
import {taskHash,type HandoffTask} from './handoff.ts'
import {verifyAuthorMaterials,compileTools,schemas} from './kit-materials'

// No assignment, game data, running player or browser. Fake player entries
// let this test run before a Vite build and distinguish the two manifests.
it('checks the entire physical H10 inventory even when the sender rehashes extra files',()=>{
  const dir=mkdtempSync(resolve(tmpdir(),'公开 材料-'))
  try{
    const files=new Map<string,Buffer>()
    const put=(name:string,b:Buffer)=>{
      const path=resolve(dir,name)
      mkdirSync(dirname(path),{recursive:true})
      writeFileSync(path,b)
      files.set(name,b)
    }
    const record=(name:string,doc:unknown)=>put(name,Buffer.from(JSON.stringify(doc,null,2)+'\n'))
    const player=(name:string)=>{
      const bytes=Buffer.from(name)
      const {hash,tsv}=manifest(new Map([['index.html',bytes]]))
      put(name+'/index.html',bytes)
      put(name+'.tsv',Buffer.from(tsv))
      return hash
    }
    const players={release:player('dist'),observe:player('dist-test')}
    const origin={commit:'1'.repeat(40),dirty:false}
    const task:HandoffTask={schemaVersion:2,scope:'H10',purpose:'rehearsal',task:'probe',session:'test',
      version:1,seed:1,key:'neutral@1',brief:'检查材料',issuedAt:'2000-01-01T00:00:00Z',expiresAt:'2100-01-01T00:00:00Z',
      plan:{mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932'],negative:['n1']},
      parent:null,retry:null,budget:{},base:{origin,players,approval:'a'.repeat(64)}}
    record('public/origin.json',origin)
    record('package.json',{name:'workshop-operator',version:json(file('package.json')).version,type:'module',private:true})
    record('task.json',task)
    for(const name of ['registry.json',...schemas])put('contracts/'+name,file('contracts/'+name))
    for(const name of ['author-run.mjs','kit-launch.mjs','kit-boundary.mjs','INPUT.md','LAYOUT.md'])put(name,file('tools/'+name))
    put('AUTHOR.md',file('contracts/AUTHOR.md'))
    put('DELIVERY.md',file('tools/TASK-DELIVERY.md'))
    for(const name of ['hash.mjs','serve.mjs'])put('tools/'+name,file('tools/'+name))
    for(const [name,b] of compileTools(dir))put(name,b)
    for(const prefix of ['node_modules/playwright','node_modules/playwright-core','../art-review/catalog/objects']){
      for(const [name,b] of tree(prefix))put((prefix.startsWith('node')?prefix:'catalog/objects')+'/'+name,b)
    }
    for(const name of [...Object.keys(pins),'choose.mjs'])put(posix.join('catalog',name),file('../art-review/catalog/'+name))
    put('catalog/pins.json',file('tools/intake-pins.json'))
    const audit=auditCatalog(resolve(dir,'catalog'))
    record('kit.json',{schemaVersion:2,role:'author',scope:'H10',taskHash:taskHash(task),origin,players,budget:{},audit})
    function verify(){
      const {tsv,hash}=manifest(files)
      writeFileSync(resolve(dir,'public.tsv'),tsv)
      return verifyAuthorMaterials(dir,task,hash)
    }
    expect(verify()).toMatchObject({models:audit.models,parentFiles:0,files:files.size})
    // Add answer-bearing materials in several places at once. Removing the
    // earlier failures must still leave the later ones as blocking mismatches.
    put('catalog/plan.json',Buffer.from('{}'))
    put('node_modules/playwright/notes.txt',Buffer.from('extra'))
    put('dist/task.json',Buffer.from('{}'))
    expect(verify).toThrow(/E_MATERIAL \/dist\/task.json/)
    rmSync(resolve(dir,'dist/task.json'))
    files.delete('dist/task.json')
    expect(verify).toThrow(/E_MATERIAL \/node_modules\/playwright/)
    rmSync(resolve(dir,'node_modules/playwright/notes.txt'))
    files.delete('node_modules/playwright/notes.txt')
    expect(verify).toThrow(/E_MATERIAL \/catalog\/plan.json/)
    mkdirSync(resolve(dir,'cached-name'))
    expect(verify).toThrow(/E_MATERIAL \/cached-name/)
  }finally{rmSync(dir,{recursive:true,force:true})}
},60000)
