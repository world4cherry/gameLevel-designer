import {beforeAll,afterAll,it,expect} from 'vitest'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {copyFileSync,cpSync,existsSync,linkSync,mkdirSync,mkdtempDisposableSync,
  readFileSync,readdirSync,symlinkSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {buildTools} from './release-tools.mjs'
import {createTransfer,verifyTransfer,receiveTransfer,transferCLI} from './transfer.mjs'
import {auditPublicFile} from './author-archive.mjs'

const id='probe',revision=7,key=id+'@'+revision,seed=35
const prefix='data/levels/'+id+'/'+revision+'/'
const sha=data=>createHash('sha256').update(data).digest('hex')
const text=file=>readFileSync(file,'utf8')
const save=(file,data)=>{
  mkdirSync(dirname(file),{recursive:true})
  writeFileSync(file,typeof data==='string'?data:JSON.stringify(data)+'\n')
}
let tmp,sender,receiver,work,file,receipt

// Compile the actual standalone validators. Stubs for display-only modules
// make an accidental attempt to open a browser fail in this static test.
async function kit(root){
  const out=join(root,'runtime')
  await buildTools(out)
  const put=(path,data)=>save(join(root,path),data)
  for(const name of ['package.json','runtime/package.json'])put(name,{type:'module',version:'1.2.0-rc.2'})
  put('runtime/kit.json',{players:{release:sha('release'),observe:sha('observe')},budget:{}})
  put('runtime/catalog/assets.json',{assets:[]})
  put('node_modules/playwright-core/package.json',{})
  put('node_modules/playwright/package.json',{type:'module',main:'index.mjs'})
  put('node_modules/playwright/index.mjs','export const chromium={}')
  put('licenses/test.txt','test')
  mkdirSync(join(root,'tools'))
  copyFileSync('author/tools/files.mjs',join(root,'tools/files.mjs'))
  copyFileSync('tools/transfer.mjs',join(root,'tools/transfer.mjs'))
  const inventory=createRequire(import.meta.url)(join(root,'tools/files.mjs')).inventory()
  put('runtime-manifest.json',inventory)
  put('CONTENTS.sha256',[...Object.keys(inventory),'package.json','runtime-manifest.json'].sort()
    .map(n=>sha(readFileSync(join(root,n)))+'  '+n+'\n').join(''))
}
function draft(project){
  const put=(name,data)=>save(join(project,prefix+name+'.json'),data)
  const common={schemaVersion:1,revision,seed},levelId=id
  put('level',{...common,id,scene:{template:'studio@1',gravity:[0,-9.81,0],art:'art@1'},
    objects:[{id:'item',prefab:'box@1',position:[0,0,0],physics:{type:'fixed'},
      behaviors:[{type:'click',action:'toggle'}]}],zones:[],
    winCondition:{type:'compare',target:'item',property:'on',op:'==',value:true},onWin:[{type:'showSuccess'}]})
  put('solution',{...common,levelId,timeoutMs:3000,steps:[{type:'click',target:'item',durationMs:50,timeoutMs:1000}]})
  put('acceptance',{...common,levelId,cases:[{id:'initial',source:'author',initial:'reset',steps:[],observeMs:220,
    expected:{settlements:0,tolerance:0,raw:{'objects/item/on':false}}}]})
  put('layout',{schemaVersion:1,title:'测试',task:'合成数据',credit:'测试',palette:{sky:'#112233',base:'#333333',accent:'#777777'},
    navigation:[],placements:[],models:[{bind:'item',parts:[{shape:'box',at:[0,0,0],size:[1,1,1],color:'#AABBCC'}]}]})
  save(join(project,'selfcheck',key+'.input.json'),{...common,levelId,intents:[{kind:'solution',caseId:'solve',step:0,object:'item'}]})
  save(join(project,'selfcheck',key+'.visual.json'),{schemaVersion:1,id,revision,stage:'graybox',samples:[],instances:[]})
  save(join(project,'budget.json'),'\uFEFF{"level": 999999}\r\n')
  for(const n of ['art.json','resources.json','preview.webp'])save(join(project,prefix+n),'OLD_RENDER')
  save(join(project,'selfcheck',key+'.capture.json'),'OLD_CAPTURE')
  save(join(project,'evidence','run.json'),'OLD_RUN')
}
beforeAll(async()=>{
  mkdirSync('.cache',{recursive:true})
  tmp=mkdtempDisposableSync(resolve('.cache','移交 自测-'))
  sender=join(tmp.path,'发出端')
  receiver=join(tmp.path,'可信 端')
  await kit(sender)
  cpSync(sender,receiver,{recursive:true})
  work=join(sender,'projects',id)
  draft(work)
  file=join(tmp.path,'来件','数据.json')
  save(join(tmp.path,'来件','package.json'),{type:'module'})
  save(join(tmp.path,'来件','tools','kit.mjs'),'throw Error("never run foreign code")')
  receipt=createTransfer({root:sender,key,file})
},30000)
afterAll(()=>tmp?.remove())

it('ships original source bytes and both complete plans without derived data or assumed approvals',async()=>{
  auditPublicFile('tools/transfer.mjs',readFileSync('tools/transfer.mjs'))
  expect(receipt.tasks.map(t=>[t.mode,t.viewport,t.kind,t.caseId])).toEqual([
    ['mouse','1280x720','author','initial'],['mouse','1280x720','solution','solve'],
    ['touch','390x844','author','initial'],['touch','390x844','solution','solve']])
  expect(receipt.pending).toEqual(expect.arrayContaining(['cover','check','real-device','approval']))
  expect(receipt.files).toHaveLength(7)
  expect(text(file)).not.toMatch(/OLD_|[A-Z]:\\|[\\/]projects[\\/]/)
  expect(text(join(work,prefix,'art.json'))).toBe('OLD_RENDER')
  expect(await transferCLI(['verify',file,receipt.sha256],receiver)).toEqual(receipt)
  expect(()=>createTransfer({root:sender,key,file})).toThrow('E_EXISTS')
  expect(sha(text(file))).toBe(receipt.sha256)
})
it('uses the local CLI installation even when launched from the directory containing the received file',()=>{
  const cli=join(receiver,'tools/transfer.mjs')
  const run=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:dirname(file),encoding:'utf8'})
  const result=run('verify',file,receipt.sha256)
  expect(result.status,result.stderr).toBe(0)
  expect(JSON.parse(result.stdout)).toEqual(receipt)
  expect(run('receive',file).stderr).toContain('E_ARGS')
})
it('rebuilds with the local tools only, leaves other projects and refuses re-import',async()=>{
  const root=join(tmp.path,'空根')
  cpSync(receiver,root,{recursive:true})
  save(join(root,'projects','other','untouched.json'),{})
  const summary=await transferCLI(['receive',file,receipt.sha256],root)
  expect(summary).toEqual(receipt)
  const dir=join(root,'projects',id)
  for(const {name,sha256} of receipt.files)expect(sha(readFileSync(join(dir,name)))).toBe(sha256)
  expect(JSON.parse(text(join(dir,prefix,'art.json'))).assets).toEqual([])
  expect(readdirSync(join(dir,prefix)).sort()).toEqual(['acceptance.json','art.json','layout.json','level.json','solution.json'])
  expect(readdirSync(join(dir,'evidence'))).toEqual([])
  expect(JSON.parse(text(join(dir,'selfcheck/transfer.json')))).toEqual(receipt)
  expect(()=>receiveTransfer({root,file,sha256:receipt.sha256})).toThrow('E_EXISTS')
  expect(text(join(root,'projects/other/untouched.json'))).toBe('{}\n')
},20000)

function modified(change){
  const data=JSON.parse(text(file))
  change(data)
  const path=join(tmp.path,'改件.json')
  save(path,data)
  return {root:receiver,file:path,sha256:sha(text(path))}
}
it('requires a separate pin even if the sender recomputed all file hashes',()=>{
  const changed=modified(({manifest,sources})=>{
    const path=prefix+'acceptance.json'
    sources[path]=sources[path].replace('220','221')
    const row=manifest.files.find(f=>f.name===path)
    row.sha256=sha(sources[path])
  })
  expect(()=>receiveTransfer({...changed,sha256:undefined})).toThrow('E_PIN')
  expect(()=>receiveTransfer({...changed,sha256:receipt.sha256})).toThrow('E_HASH')
  expect(()=>receiveTransfer(changed)).toThrow('E_MANIFEST')
})
it.each([
  ['missing source',x=>delete x.sources[prefix+'level.json'],'E_MISSING'],
  ['missing art layout',x=>delete x.sources[prefix+'layout.json'],'E_LAYOUT'],
  ['unexpected model',x=>x.sources['data/models/m.glb']='{}','E_SCOPE'],
  ['injected script',x=>x.sources['tools/kit.mjs']='throw Error()','E_SCOPE'],
  ['traversal',x=>x.sources['../budget.json']='{}','E_SCOPE'],
  ['drive',x=>x.sources['C:\\other.json']='{}','E_SCOPE'],
  ['alternate stream',x=>x.sources['budget.json:payload']='{}','E_SCOPE'],
  ['foreign result',x=>x.sources[prefix+'preview.webp']='{}','E_SCOPE'],
  ['foreign metadata',x=>x.manifest.approved=true,'E_MANIFEST'],
  ['duplicate keys',x=>x.sources['budget.json']='{"level":1,"\\u006cevel":2}','E_JSON'],
  ['unknown schema',x=>x.manifest.schemaVersion=2,'E_PROTOCOL'],
  ['wrong kit',x=>x.manifest.kit.version='0.1.2','E_VERSION'],
  ['wrong player',x=>x.manifest.kit.players.observe=sha('replacement'),'E_VERSION'],
  ['missing task',x=>x.manifest.tasks.pop(),'E_MANIFEST'],
  ['replaced case',x=>x.manifest.tasks[0].caseId='alternative','E_MANIFEST'],
  ['changed viewport',x=>x.manifest.tasks[0].viewport='1x1','E_MANIFEST'],
  ['invalid duration',x=>x.sources[prefix+'solution.json']=x.sources[prefix+'solution.json'].replace('"durationMs":50','"durationMs":-1'),'E_CASE'],
  ['invalid observation',x=>x.sources[prefix+'acceptance.json']=x.sources[prefix+'acceptance.json'].replace('220','{}'),'E_CASE'],
  ['dropped pending',x=>x.manifest.pending=[],'E_MANIFEST'],
  ['device alias',x=>x.manifest.key='CON.txt@1','E_KEY'],
  ['unsafe id',x=>x.manifest.key='../dir@1','E_KEY'],
  ['different revision',x=>x.sources[prefix+'solution.json']=x.sources[prefix+'solution.json'].replace('"revision":7','"revision":8'),'E_IDENTITY']
])('rejects %s before project creation',(_,change,code)=>{
  expect(()=>receiveTransfer(modified(change))).toThrow(code)
  expect(existsSync(join(receiver,'projects',id))).toBe(false)
})
it('rejects links and a modified local runtime',()=>{
  const link=join(tmp.path,'硬链接.json')
  const copy=join(tmp.path,'副本.json')
  copyFileSync(file,copy)
  linkSync(copy,link)
  expect(()=>verifyTransfer({root:receiver,file:link,sha256:receipt.sha256})).toThrow('E_PATH')
  const root=join(tmp.path,'链接验证')
  cpSync(receiver,root,{recursive:true})
  symlinkSync(work,join(root,'projects'),'junction')
  expect(()=>receiveTransfer({root,file,sha256:receipt.sha256})).toThrow('E_PATH')
  save(join(root,'runtime/tools/kit.mjs'),'throw Error("corrupt verifier")')
  expect(()=>verifyTransfer({root,file,sha256:receipt.sha256})).toThrow('E_INTEGRITY')
})
it('does not publish a project if local schema validation fails',()=>{
  const opts=modified(({manifest,sources})=>{
    const name='selfcheck/'+key+'.visual.json'
    sources[name]=sources[name].replace('graybox','approve')
    manifest.files.find(row=>row.name===name).sha256=sha(sources[name])
  })
  expect(()=>receiveTransfer(opts)).toThrow('E_REBUILD')
  expect(existsSync(join(receiver,'projects',id))).toBe(false)
  expect(readdirSync(join(receiver,'.author-check')).some(n=>n.startsWith('transfer-'))).toBe(true)
},20000)
