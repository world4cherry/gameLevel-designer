// Author command boundary. These checks are useful guardrails; the host must
// still confine the whole session (including Edge and child processes).
import {spawnSync} from 'node:child_process'
import {inside,walk,inventory,checkCommand} from './kit-boundary.mjs'
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('kit.json',import.meta.url))
const kit=resolve(root,'..'),work=process.cwd()
const [op,...args]=process.argv.slice(2)
const commands={author:'contracts/author.mjs',validate:'contracts/cli.mjs',compose:'tools/compose.mjs',choose:'catalog/choose.mjs'}
const actions=['init','preflight','source','layout','preview','draft','cover','refresh','check','usage','diagnose','recheck']
if(!Object.hasOwn(commands,op)&&!actions.includes(op))throw Error('E_ARGS '+[...Object.keys(commands),...actions].join(' | '))
if(inside(kit,work)||inside(work,kit)||realpathSync(work)!==work||realpathSync(kit)!==kit)
  throw Error('E_PATH use separate kit and working directories')
const dirs=['data','selfcheck','evidence']
const fresh=readdirSync(work).every(name=>dirs.includes(name)&&lstatSync(name).isDirectory()&&!readdirSync(name).length)
for(const name of dirs){
  if(!lstatSync(name,{throwIfNoEntry:false}))mkdirSync(name)
  if(!lstatSync(name).isDirectory())throw Error('E_PATH /'+name)
  walk(resolve(name),()=>{})
}
const started=new Date().toISOString(),attempt=mkdtempSync(resolve('selfcheck',Date.now()+'-'))
const save=(name,o)=>writeFileSync(resolve(attempt,name+'.json'),JSON.stringify(o,null,2)+'\n',{flag:'wx'})
const issued=process.env.WORKSHOP_KIT_HASH
save('command',{started,op,args,node:process.version,platform:process.platform,issued})
console.error(attempt)
try{
  const {hash,installation,task}=inventory(kit,issued)
  if(task){
    if(!fresh){
      if(readdirSync(work).some(name=>!dirs.includes(name)))throw Error('E_PATH use dedicated author root')
      const prior=readdirSync('selfcheck').filter(name=>resolve('selfcheck',name)!==attempt&&
        lstatSync(resolve('selfcheck',name)).isDirectory())
      if(!prior.length||prior.some(name=>{
        const record=JSON.parse(readFileSync(resolve('selfcheck',name,'command.json')))
        return record.issued!==issued
      }))throw Error('E_SCOPE use a fresh working directory for this issued kit')
    }
    save('boundary',{scope:'H10',role:'author',session:task.session,key:task.key,
      assurance:'tool-only',independence:'blocked',read:['public'],write:dirs})
  }
  checkCommand(task,op,args)
  const env={...process.env,NODE_OPTIONS:'',NODE_PATH:'',SHOWCASE:'0',CATALOG:resolve(kit,'catalog'),
    H10_COMPOSE:task&&op==='compose'?resolve(kit,'task.json'):'',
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
