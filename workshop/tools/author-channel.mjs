// Trusted tool adapter, mounted separately from the issued kit. No shell,
// environment, arbitrary command, file extension or child stdin from the client.
import {spawnSync} from 'node:child_process'
import {lstatSync,readdirSync,writeFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {inventory,regular,sha} from './kit-boundary.mjs'

function check(ok,code='E_SCOPE'){
  if(!ok)throw Error(code)
}
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const shape=(req,...keys)=>check(object(req)&&Object.keys(req).sort().join(' ')===[...keys,'op'].sort().join(' '), 'E_REQUEST')
const publicFile=/^(?:(?:AUTHOR|DELIVERY|INPUT|LAYOUT)\.md|(?:task|kit|candidates)\.json|contracts\/(?:registry|[\w-]+\.schema)\.json|catalog\/(?:assets|approved|pins)\.json|[\w-]+-license\.txt|(?:quaternius|polyhaven)\/(?:source\.json|License\.txt|files\.json))$/
const notes=['selfcheck/design.json','selfcheck/layout-plan.json','selfcheck/choose.json']
const sources=['level.json','solution.json','acceptance.json','layout.json']
const maxBytes=16*1024*1024

export function permitted(args,t,dir){
  if(!Array.isArray(args)||args.length>64||args.some(a=>typeof a!=='string'||!a.length||a.length>1024||/[\x00-\x1f]/.test(a)))return false
  const [op,a,b,c]=args
  const n=args.length
  switch(op){
    case 'init':return n===1
    case 'preflight':return n===1||n===2&&a==='--static'
    case 'check': case 'recheck':return n===3&&a===t.key&&b===t.task
    case 'layout': case 'draft': case 'cover': case 'refresh': case 'usage': case 'diagnose':
      return n===2&&a===t.key
    case 'compose':return a===dir&&(n===2||n===3&&b==='--check')
    case 'choose':return n===2&&a==='selfcheck/choose.json'
    case 'validate':
      return ['Level','Solution','Acceptance'].includes(a)&&b===dir+'/'+a.toLowerCase()+'.json'&&
        (n===3||n===4&&a!=='Level'&&c===dir+'/level.json')
    case 'author':
      if(a==='refs')return n===3&&b===dir+'/level.json'
      if(a==='assess')return n===3&&b==='selfcheck/design.json'
      return a==='list'&&(n===2||n===3)||a==='search'&&n===4||a==='assets'&&n===3||a==='inspect'&&n>=3
    default:return false
  }
}

// Reject links, hard links and non-regular files even in the writable tree.
// Commands and requests are serialized, and the host owns the mount exclusively.
function locate(base,parts,create=false){
  let file=base
  for(const [i,part] of parts.entries()){
    check(/^[a-zA-Z0-9_][a-zA-Z0-9_.@-]*$/.test(part),'E_PATH')
    file=resolve(file,part)
    const stat=lstatSync(file,{throwIfNoEntry:false})
    if(!stat&&create&&i===parts.length-1)break
    check(stat&&(stat.isDirectory()||stat.isFile()&&stat.nlink===1),'E_PATH')
  }
  return file
}

export function handler(kit,work,task){
  check(/^[a-zA-Z0-9][\w.-]*@[1-9]\d*$/.test(task.key))
  const dir='data/levels/'+task.key.replace('@','/')
  const parent=task.parent?'parent/levels/'+task.parent.key.replace('@','/')+'/':null
  const writable=new Set([...notes,'data/changes.json',...sources.map(name=>dir+'/'+name)])
  if(parent)writable.add('data/repair.json')
  function visible(path){
    const p=path.slice('public/'.length)
    if(!path.startsWith('public/'))return /\.(json|tsv|png|webp)$/.test(path)
    return publicFile.test(p)||parent&&p.startsWith(parent)&&
      [...sources,'art.json','resources.json','preview.webp'].includes(p.slice(parent.length))
  }
  return req=>{
    check(object(req),'E_REQUEST')
    if(req.op==='close'){
      shape(req)
      return {closed:true}
    }
    check(Date.parse(task.issuedAt)<=Date.now()&&Date.now()<Date.parse(task.expiresAt),'E_EXPIRED')
    if(req.op==='run'){
      shape(req,'args')
      check(permitted(req.args,task,dir),'E_COMMAND')
      const result=spawnSync(process.execPath,[resolve(kit,'author-run.mjs'),...req.args],{
        cwd:work,stdio:['ignore','pipe','pipe'],maxBuffer:maxBytes,encoding:'utf8'
      })
      if(result.error||result.signal)throw Error('E_CHILD')
      return {exitCode:result.status,stdout:result.stdout,stderr:result.stderr}
    }
    const {path,op}=req
    check(['list','read','write','image'].includes(op),'E_REQUEST')
    shape(req,'path',...(op==='write'?['value']:[]))
    check(typeof path==='string'&&path.length<=512,'E_PATH')
    const parts=path.split('/')
    const zone=parts[0]
    check(['public','data','selfcheck','evidence'].includes(zone),'E_PATH')
    if(op==='write')check(writable.has(path)&&object(req.value),'E_WRITE')
    if(op!=='list')check(visible(path),'E_PATH')
    const file=zone==='public'?locate(kit,parts.slice(1)):locate(work,parts,op==='write')
    if(op==='list'){
      const directories=['public','public/contracts','public/catalog','public/quaternius','public/polyhaven']
      if(parent)directories.push('public/parent','public/parent/levels','public/'+parent.split('/').slice(0,3).join('/'),'public/'+parent.slice(0,-1))
      check(zone!=='public'||directories.includes(path),'E_PATH')
      return {entries:readdirSync(file).filter(name=>{
        const child=path+'/'+name
        return visible(child)||(zone==='public'?directories.includes(child):lstatSync(resolve(file,name)).isDirectory())
      }).sort()}
    }
    if(op==='write'){
      const data=JSON.stringify(req.value,null,2)+'\n'
      check(Buffer.byteLength(data)<=maxBytes,'E_SIZE')
      writeFileSync(file,data)
      return {sha256:sha(data)}
    }
    check(lstatSync(file).size<=maxBytes,'E_SIZE')
    const data=regular(file)
    if(op==='image'){
      const png=path.endsWith('.png')&&data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'
      const webp=path.endsWith('.webp')&&data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP'
      check(png||webp,'E_IMAGE')
      return {mime:png?'image/png':'image/webp',base64:data.toString('base64'),sha256:sha(data)}
    }
    check(!/\.(png|webp)$/.test(path),'E_IMAGE')
    return {text:data.toString('utf8'),sha256:sha(data)}
  }
}

async function serve(){
  const {task,scope}=inventory('/public',process.env.WORKSHOP_KIT_HASH)
  check(scope==='H10')
  const action=handler('/public','/author',task)
  const input=createInterface({input:process.stdin,crlfDelay:Infinity})
  let seq=0,closed=false
  for await(const line of input){
    const header={seq:++seq,at:new Date().toISOString(),request:sha(line)}
    let result
    try{
      check(!closed&&Buffer.byteLength(line)<=maxBytes,'E_REQUEST')
      result=action(JSON.parse(line))
      closed=result.closed===true
    }catch(error){
      result={denied:/^E_[A-Z]+$/.test(error.message)?error.message:'E_REQUEST'}
    }
    const reply={...header,...result,finished:new Date().toISOString()}
    console.log(JSON.stringify(reply))
    if(closed){input.close();break}
  }
  check(closed,'E_INCOMPLETE')
}

if(pathToFileURL(process.argv[1]).href===import.meta.url)await serve()
