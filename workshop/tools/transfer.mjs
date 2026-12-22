// The caller selects a trusted local author kit. The only input crossing
// machines is a single JSON file and a digest obtained independently of it.
import {isUtf8} from 'node:buffer'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {basename,dirname,join,relative,resolve,sep} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const hash=data=>createHash('sha256').update(data).digest('hex')
const record=value=>JSON.stringify(value)+'\n'
const limit=64*1024*1024
const sha=/^[a-f0-9]{64}$/
const required=['level.json','solution.json','acceptance.json']
const generated=['art.json','resources.json','preview.webp']
const devices=[['mouse','1280x720'],['touch','390x844']]
const pending=['doctor','layout','preview','cover','check','visual','views','human-review','real-device','approval','export']
function fail(code,detail){
  throw Object.assign(Error(code+' '+detail),{code})
}
function guard(action){
  try{return action()}catch(e){
    if(e.code?.startsWith('E_'))throw e
    fail(e.message?.match(/^E_[A-Z_]+/)?.[0]??(e.code==='ENOSPC'?'E_DISK':'E_TRANSFER'),e.message)
  }
}
function regular(path,directory=false){
  const s=lstatSync(path,{throwIfNoEntry:false})
  if(!s)fail('E_MISSING',path)
  if((directory?!s.isDirectory():!s.isFile()||s.nlink!==1)||realpathSync.native(path)!==path)
    fail('E_PATH',path)
  return s
}
function read(path){
  if(regular(path).size>limit)fail('E_SIZE',path)
  const bytes=readFileSync(path)
  if(!isUtf8(bytes))fail('E_UTF8',path)
  return bytes.toString()
}
function folder(root,name){
  const path=join(root,name)
  if(!lstatSync(path,{throwIfNoEntry:false}))mkdirSync(path)
  regular(path,true)
  return path
}
function packetPath(file){
  if(typeof file!=='string'||!file||/[\x00-\x1f]/.test(file))fail('E_PATH','需要 JSON 文件')
  const path=resolve(file)
  if(!/^[^:]+\.json$/i.test(basename(path))||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(basename(path)))
    fail('E_PATH','需要普通 JSON 文件')
  regular(dirname(path),true)
  return path
}

function installation(root){
  regular(root,true)
  const contents=read(join(root,'CONTENTS.sha256'))
  const index=new Set(contents.split('\n'))
  const checked=name=>{
    const data=read(join(root,name))
    if(!index.has(hash(data)+'  '+name))fail('E_INTEGRITY',name)
    return data
  }
  checked('tools/files.mjs')
  checked('runtime-manifest.json')
  // Reuse the exact runtime inventory and byte count used by level.mjs.
  const tools=createRequire(import.meta.url)(join(root,'tools','files.mjs'))
  if(tools.root!==root)fail('E_PATH','工具包根不匹配')
  const {digest,bytes}=tools.verify()
  const {version}=JSON.parse(checked('runtime/package.json'))
  const {players}=JSON.parse(checked('runtime/kit.json'))
  if(typeof version!=='string'||!version||JSON.parse(checked('package.json')).version!==version||
     !sha.test(players?.release)||!sha.test(players?.observe)||players.release===players.observe)
    fail('E_VERSION','工具包版本或播放器不一致')
  return {root,bytes,kit:{version,digest,contents:hash(contents),players}}
}

export function verifyInstallation(root){
  const {kit,bytes}=installation(resolve(root))
  return {...kit,bytes}
}

function identity(key){
  const match=typeof key==='string'&&/^([A-Za-z0-9][A-Za-z0-9_.-]{0,95})@([1-9]\d{0,9})$/.exec(key)
  if(!match||match[1].endsWith('.')||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(match[1])||
    Number(match[2])>2147483647)fail('E_KEY','需要明确的 id@revision')
  return {key,id:match[1],revision:Number(match[2])}
}
const sourceDir=({id,revision})=>'data/levels/'+id+'/'+revision+'/'
function names(p){
  const base=sourceDir(p)
  return [...[...required,'layout.json'].map(n=>base+n),'budget.json','selfcheck/layout-plan.json',
    ...['visual','input','fit'].map(k=>'selfcheck/'+p.key+'.'+k+'.json')]
}
function snapshot(work,p){
  regular(work,true)
  const dir=join(work,sourceDir(p))
  regular(resolve(dir),true)
  for(const name of readdirSync(dir)){
    if(![...required,'layout.json',...generated].includes(name))fail('E_SCOPE',name)
    regular(join(dir,name))
  }
  const sources={}
  for(const name of names(p)){
    const path=join(work,name)
    if(lstatSync(path,{throwIfNoEntry:false}))sources[name]=read(path)
  }
  return sources
}

function parse(text,name){
  try{
    // JSON.parse normally discards duplicate keys. Check escaped aliases too.
    const data=JSON.parse(text.replace(/^\uFEFF/,''),(_,value)=>{
      if(typeof value==='number'&&!Number.isFinite(value))throw Error()
      return value
    })
    const groups=[]
    for(const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)){
      if(token==='{')groups.push(new Set())
      else if(token==='}')groups.pop()
      else if(token.endsWith(':')){
        const key=JSON.parse(token.slice(0,-1)),keys=groups.at(-1)
        if(keys.has(key))throw Error()
        keys.add(key)
      }
    }
    return data
  }catch{fail('E_JSON',name+' 需要无重复字段的有限数值 JSON')}
}
function packet(kit,key,sources){
  const p=identity(key),base=sourceDir(p)
  const allowed=names(p)
  if(!sources||typeof sources!=='object'||Array.isArray(sources)||
    Object.keys(sources).some(n=>!allowed.includes(n)))fail('E_SCOPE','仅接收本修订的源文件')
  const files=[],ordered={},docs={}
  for(const name of allowed){
    if(!Object.hasOwn(sources,name))continue
    const data=sources[name]
    if(typeof data!=='string'||!data.isWellFormed())fail('E_UTF8',name)
    files.push({name,bytes:Buffer.byteLength(data),sha256:hash(data)})
    ordered[name]=data
    docs[name]=parse(data,name)
  }
  for(const name of required)if(!docs[base+name])fail('E_MISSING',name)
  const [level,solution,acceptance]=required.map(n=>docs[base+n])
  const seed=level.seed
  if(!Number.isInteger(seed)||seed<0||seed>4294967295||level.id!==p.id||
    [solution,acceptance].some(d=>d.levelId!==p.id)||
    [level,solution,acceptance].some(d=>d.schemaVersion!==1||d.revision!==p.revision||d.seed!==seed))
    fail('E_IDENTITY','源文件编号、协议、修订或种子不一致')
  if(!!level.scene?.art!==Object.hasOwn(docs,base+'layout.json'))fail('E_LAYOUT','核对 scene.art 与 layout.json')
  const cases=acceptance.cases
  if(!Array.isArray(cases)||!cases.length||cases.length>4096||
     cases.some(c=>c?.source!=='author'||typeof c.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(c.id))||
     new Set(cases.map(c=>c.id)).size!==cases.length)fail('E_CASE','需要有唯一编号的作者用例')
  function task(kind,caseId,row){
    const millis=(n,min=1)=>Number.isInteger(n)&&n>=min&&n<=3600000
    if(!Array.isArray(row.steps)||row.steps.length>4096||
       row.steps.some(s=>!millis(s?.durationMs,0)||!millis(s?.timeoutMs))||
       (kind==='author'?!millis(row.observeMs):!row.steps.length||!millis(row.timeoutMs)))
      fail('E_CASE',kind+'/'+caseId)
    return {kind,caseId,sha256:hash(JSON.stringify(row)),steps:row.steps.length,
      durationMs:row.steps.reduce((sum,s)=>sum+s.durationMs,0),observeMs:kind==='author'?row.observeMs:0}
  }
  const tests=[...cases.map(c=>task('author',c.id,c)),task('solution','solve',solution)]
  const tasks=devices.flatMap(([mode,viewport])=>tests.map(test=>({mode,viewport,...test})))
  const manifest={schemaVersion:1,kit,...p,seed,files,tasks,viewports:[...devices.map(d=>d[1]),'360x800','430x932'],pending:[...pending]}
  return {manifest,sources:ordered}
}

// Run only fixed local entry points, never shell commands, npm or scripts in a
// supplied directory. All derived assets come from the verified local catalog.
function rebuild(local,{manifest,sources}){
  const {root,kit,bytes}=local,{key}=manifest
  const stage=folder(root,'.author-check')
  const work=mkdtempSync(join(stage,'transfer-'))
  for(const name of ['data/models','selfcheck','evidence'])mkdirSync(join(work,name),{recursive:true})
  for(const [name,text] of Object.entries(sources)){
    const path=join(work,name)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,text,{flag:'wx'})
  }
  const runtime=join(root,'runtime')
  const budget=Object.hasOwn(sources,'budget.json')?JSON.stringify(parse(sources['budget.json'],'budget.json')):undefined
  const kitHash=budget?hash(kit.digest+budget):kit.digest
  function run(op){
    const attempt=mkdtempSync(join(work,'selfcheck',Date.now()+'-'))
    const write=(name,data)=>writeFileSync(join(attempt,name),record(data),{flag:'wx'})
    write('command.json',{op,args:[key],started:new Date().toISOString()})
    const env={...process.env,NODE_PATH:'',NODE_OPTIONS:'',ATTEMPT:attempt,KIT_BYTES:String(bytes),KIT_HASH:kitHash,
      CATALOG:join(runtime,'catalog'),LEVELS:join(work,'data','levels')}
    delete env.LEVEL_BUDGET
    if(budget!==undefined)env.LEVEL_BUDGET=budget
    const result=spawnSync(process.execPath,[join(runtime,'tools','kit.mjs'),op,key],{
      cwd:work,env,encoding:'utf8',maxBuffer:32*1024*1024,timeout:120000,windowsHide:true})
    const {stdout,stderr,status,error}=result
    write('result.json',{exitCode:status??1,stdout,stderr:error?.message??stderr,kitHash})
    if(status!==0)fail('E_REBUILD',op+' '+(error?.message||stderr||'未完成').slice(0,1000)+' '+attempt)
    return JSON.parse(stdout)
  }
  run('compose')
  const draft=run('draft')
  if(!draft.draft||draft.info?.id!==manifest.id||draft.info?.revision!==manifest.revision||draft.info?.seed!==manifest.seed)
    fail('E_REBUILD','复建身份不一致 '+work)
  if(Object.hasOwn(sources,'selfcheck/'+key+'.fit.json'))run('fit')
  if(Object.hasOwn(sources,'selfcheck/layout-plan.json'))run('layout')
  if(record(snapshot(work,manifest))!==record(sources))fail('E_CHANGED',work)
  return work
}

function unpack({root,file,sha256}){
  if(typeof sha256!=='string'||!sha.test(sha256))fail('E_PIN','请从可信渠道取得移交包 SHA-256')
  const text=read(packetPath(file))
  if(hash(text)!==sha256)fail('E_HASH','与预先登记的移交摘要不一致')
  let input
  try{input=JSON.parse(text)}catch{fail('E_JSON','移交包')}
  if(input?.manifest?.schemaVersion!==1)fail('E_PROTOCOL','移交协议版本不符')
  const local=installation(resolve(root))
  if(record(input.manifest.kit)!==record(local.kit))fail('E_VERSION','需要相同版本和内容的可信工具包')
  const data=packet(local.kit,input.manifest.key,input.sources)
  // Exact encoding rejects extra fields, duplicate keys, missing files,
  // re-ordered or replaced tests, and any claim of an inherited result.
  if(record(data)!==text)fail('E_MANIFEST','清单、源文件、任务或未验项目不一致')
  return {data,local,summary:{sha256,...data.manifest}}
}
export function verifyTransfer(options){
  return guard(()=>unpack(options).summary)
}
export function createTransfer({root,key,file}){
  return guard(()=>{
    const p=identity(key),path=packetPath(file),base=resolve(root)
    const target=relative(base,path).split(sep)[0].toLowerCase()
    if(['tools','runtime','node_modules','licenses','projects'].includes(target))fail('E_PATH','请在固定目录和项目区之外写出')
    if(lstatSync(path,{throwIfNoEntry:false}))fail('E_EXISTS',path)
    const local=installation(base)
    const work=join(base,'projects',p.id)
    const data=packet(local.kit,key,snapshot(work,p))
    const text=record(data)
    if(Buffer.byteLength(text)>limit)fail('E_SIZE','移交文件超过 64 MiB')
    const temp=rebuild(local,data)
    if(record(snapshot(work,p))!==record(data.sources))fail('E_CHANGED','源文件在封装过程中发生变化')
    writeFileSync(path,text,{flag:'wx'})
    if(read(path)!==text)fail('E_WRITE',path)
    if(dirname(temp)===join(base,'.author-check')&&realpathSync.native(temp)===temp)
      rmSync(temp,{recursive:true})
    return {sha256:hash(text),...data.manifest}
  })
}
export function receiveTransfer(options){
  return guard(()=>{
    const {data,local,summary}=unpack(options)
    const parent=folder(local.root,'projects'),target=join(parent,summary.id)
    function vacant(){
      regular(parent,true)
      if(readdirSync(parent).some(n=>n.toLowerCase()===summary.id.toLowerCase())||lstatSync(target,{throwIfNoEntry:false}))
        fail('E_EXISTS','已存在同名项目，请使用新的工作区')
    }
    vacant()
    const work=rebuild(local,data)
    writeFileSync(join(work,'selfcheck','transfer.json'),record(summary),{flag:'wx'})
    vacant()
    renameSync(work,target)
    return summary
  })
}
export async function transferCLI(args,root){
  const [op,a,b]=args
  if(args.length===3){
    if(op==='create')return createTransfer({root,key:a,file:b})
    if(op==='verify')return verifyTransfer({root,file:a,sha256:b})
    if(op==='receive')return receiveTransfer({root,file:a,sha256:b})
  }
  fail('E_ARGS','transfer create <id>@<revision> <out.json> | verify|receive <file.json> <sha256>')
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  transferCLI(process.argv.slice(2),fileURLToPath(new URL('../',import.meta.url)))
    .then(result=>console.log(JSON.stringify(result,null,2)))
    .catch(error=>{console.error(error.message);process.exitCode=1})
}
