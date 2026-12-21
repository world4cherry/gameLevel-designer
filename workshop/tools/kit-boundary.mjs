// Shared by the issuer and the offline author entry. The issuer's hash must
// arrive independently of the directory it authenticates.
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {isAbsolute,relative,resolve,sep} from 'node:path'

export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export function inside(base,file){
  const path=relative(base,file)
  return !isAbsolute(path)&&path!=='..'&&!path.startsWith('..'+sep)
}
export function regular(file){
  const s=lstatSync(file)
  if(!s.isFile()||s.nlink!==1||realpathSync(file)!==file)
    throw Error('E_PATH '+file+' expected one unlinked regular file')
  return readFileSync(file)
}
export function walk(path,inspect){
  const entry=lstatSync(path)
  if(entry.isSymbolicLink())throw Error('E_PATH '+path+' redirected')
  if(entry.isDirectory())for(const name of readdirSync(path))walk(resolve(path,name),inspect)
  else if(entry.isFile()&&entry.nlink===1)inspect(path)
  else throw Error('E_PATH '+path+' only regular files permitted')
}

export function inventory(kit,issued){
  const manifest=resolve(kit,'public.tsv'),rows=[]
  walk(kit,file=>{
    if(file===manifest)return
    const name=relative(kit,file).split(sep).join('/')
    if(/[\r\n\t]/.test(name))throw Error('E_PATH '+name)
    rows.push(name)
  })
  const list=regular(manifest)
  const hash=sha(list)
  if(issued!==undefined&&issued!==hash)throw Error('E_HASH /public.tsv replace kit from trusted copy')
  let installation=list.length
  const text=rows.sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))).map(name=>{
    const b=readFileSync(resolve(kit,name))
    installation+=b.length
    return sha(b)+'\t'+b.length+'\t'+name+'\n'
  }).join('')
  if(!list.equals(Buffer.from(text))){
    const old=list.toString().split('\n'),next=text.split('\n')
    const i=next.findIndex((v,i)=>v!==old[i])
    throw Error('E_HASH /public.tsv expected '+old[i]+' got '+next[i]+' replace kit from trusted copy')
  }
  const meta=JSON.parse(regular(resolve(kit,'kit.json')))
  if(meta.schemaVersion===1&&meta.scope==='E03')return {hash,installation,scope:meta.scope}
  if(meta.schemaVersion!==2||meta.scope!=='H10'||meta.role!=='author')
    throw Error('E_VERSION /kit.json obtain supported author package')
  if(!issued)throw Error('E_HASH /public.tsv set WORKSHOP_KIT_HASH supplied by issuer')
  const task=JSON.parse(regular(resolve(kit,'task.json')))
  if(task.scope!=='H10'||task.purpose!=='rehearsal'||task.schemaVersion!==2)
    throw Error('E_VERSION /task.json only H10 rehearsal packages are supported')
  const time=Date.now()
  if(!(Date.parse(task.issuedAt)<=time&&time<Date.parse(task.expiresAt)))
    throw Error('E_EXPIRED /task.json request a current assignment')
  if(rows.some(n=>n==='catalog/plan.json'||n.startsWith('sources/')||(!task.parent&&n.startsWith('parent/'))))
    throw Error('E_SCOPE unexpected source material')
  return {hash,installation,scope:meta.scope,task}
}

export function checkCommand(task,op,args){
  if(!task){
    if(['init','refresh','layout','diagnose','recheck'].includes(op))throw Error('E_SCOPE use source for E03')
    return
  }
  if(op==='source'||op==='init'&&args.length||
    ['layout','preview','draft','cover','refresh','usage','diagnose'].includes(op)&&(args.length!==1||args[0]!==task.key)||
    ['check','recheck'].includes(op)&&(args.length!==2||args[0]!==task.key||args[1]!==task.task))
    throw Error('E_SCOPE /command see DELIVERY.md and issued key')
}
