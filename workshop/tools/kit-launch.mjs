// Author command boundary. These checks are useful guardrails; the host must
// still confine the whole session (including Edge and child processes).
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {isAbsolute,relative,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('kit.json',import.meta.url))
const kit=resolve(root,'..'),work=process.cwd()
const digest=b=>createHash('sha256').update(b).digest('hex')
const inside=(base,file)=>{
  const path=relative(base,file)
  return !isAbsolute(path)&&path!=='..'&&!path.startsWith('..'+sep)
}
const [op,...args]=process.argv.slice(2)
const commands={author:'contracts/author.mjs',validate:'contracts/cli.mjs',compose:'tools/compose.mjs',choose:'catalog/choose.mjs'}
const actions=['preflight','source','preview','draft','cover','check','usage']
if(!Object.hasOwn(commands,op)&&!actions.includes(op))throw Error('E_ARGS '+[...Object.keys(commands),...actions].join(' | '))
if(inside(kit,work)||inside(work,kit)||realpathSync(work)!==work||realpathSync(kit)!==kit)
  throw Error('E_PATH use separate kit and working directories')
function walk(path,inspect){
  const entry=lstatSync(path)
  if(entry.isSymbolicLink())throw Error('E_PATH '+path+' redirected')
  if(entry.isDirectory())for(const name of readdirSync(path))walk(resolve(path,name),inspect)
  else if(entry.isFile()&&entry.nlink===1)inspect(path)
  else throw Error('E_PATH '+path+' only regular files permitted')
}
for(const name of ['data','selfcheck','evidence']){
  if(!lstatSync(name,{throwIfNoEntry:false}))mkdirSync(name)
  walk(resolve(name),()=>{})
}
const started=new Date().toISOString(),attempt=mkdtempSync(resolve('selfcheck',Date.now()+'-'))
const save=(name,o)=>writeFileSync(resolve(attempt,name+'.json'),JSON.stringify(o,null,2)+'\n',{flag:'wx'})
save('command',{started,op,args,node:process.version,platform:process.platform})
console.error(attempt)
try{
  const manifest=resolve(kit,'public.tsv'),rows=[]
  walk(kit,file=>{
    if(file===manifest)return
    const name=relative(kit,file).split(sep).join('/')
    if(/[\r\n\t]/.test(name))throw Error('E_PATH '+name)
    rows.push(name)
  })
  const list=readFileSync(manifest)
  let installation=list.length
  const text=rows.sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))).map(name=>{
    const b=readFileSync(resolve(kit,name))
    installation+=b.length
    return digest(b)+'\t'+b.length+'\t'+name+'\n'
  }).join('')
  if(!list.equals(Buffer.from(text))){
    const old=list.toString().split('\n'),next=text.split('\n')
    const i=next.findIndex((v,i)=>v!==old[i])
    throw Error('E_HASH /public.tsv expected '+old[i]+' got '+next[i]+' replace kit from trusted copy')
  }
  const hash=digest(list)
  if(process.env.WORKSHOP_KIT_HASH&&process.env.WORKSHOP_KIT_HASH!==hash)
    throw Error('E_HASH /public.tsv expected issued digest, got '+hash)
  const env={...process.env,NODE_OPTIONS:'',NODE_PATH:'',SHOWCASE:'0',CATALOG:resolve(kit,'catalog'),
    KIT_HASH:hash,KIT_BYTES:String(installation),ATTEMPT:attempt,LEVELS:resolve('data/levels')}
  const direct=Object.hasOwn(commands,op)
  const entry=resolve(kit,direct?commands[op]:'tools/kit.mjs')
  // Browser launches need OS sandboxing. The data-only helper subprocesses
  // additionally use Node permissions for edit, choose, compose and validate.
  const argv=direct?['--permission','--allow-fs-read='+kit,'--allow-fs-read='+work,
    '--allow-fs-write='+resolve('data'),'--allow-fs-write='+resolve('selfcheck'),entry,...args]:[entry,op,...args]
  const result=spawnSync(process.execPath,argv,{env,stdio:op==='preview'?'inherit':'pipe',
    encoding:'utf8',maxBuffer:16*1024*1024})
  if(result.error)throw result.error
  if(result.stdout)process.stdout.write(result.stdout)
  if(result.stderr)process.stderr.write(result.stderr)
  process.exitCode=result.status??1
  save('result',{finished:new Date().toISOString(),exitCode:process.exitCode,signal:result.signal,
    kitHash:hash,stdout:result.stdout,stderr:result.stderr})
}catch(error){
  process.exitCode=1
  save('result',{finished:new Date().toISOString(),exitCode:1,error:String(error)})
  console.error(String(error))
}
