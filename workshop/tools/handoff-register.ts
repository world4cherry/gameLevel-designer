import {existsSync,lstatSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,realpathSync,renameSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual as same} from 'node:util'
import {keyParts,readActiveTask,taskHash,type HandoffTask,type ParentProof} from './handoff.ts'

type Receipt={taskHash:string,kitHash:string,key:string,proposalHash:string,receivedAt:string,proof?:string}
type Change=
  |{type:'issue',task:HandoffTask}
  |{type:'bind',kitHash:string}
  |{type:'revoke'}
  |{type:'reject',refusal:string}
  |{type:'receive',receipt:Receipt}
type Event=Change&{taskHash:string,previous:string|null,at:string}
type RecordState={task:HandoffTask,kitHash?:string,revoked?:boolean,refusal?:string,receipt?:Receipt}

function check(valid:unknown,path:string):asserts valid{
  if(!valid)throw Error('E_AUTH /'+path)
}
const digest=(s:string)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const available=(t:HandoffTask)=>Date.parse(t.issuedAt)<=Date.now()&&Date.now()<Date.parse(t.expiresAt)
const id=(key:string)=>key.split('@')[0].toLowerCase()
const revision=(key:string)=>Number(key.split('@')[1])

// The integrator alone controls this root. An event references the preceding
// bytes. Renaming a ready directory onto a nonempty one fails atomically, so
// concurrent writers must reload the register before retrying their action.
function register(root:string,create=false){
  check(root&&root.trim()&&!/[\0\r\n\t]/.test(root),'register/root')
  const dir=resolve(root,'h10-authority')
  if(create){
    let anchor=dir
    while(!existsSync(anchor)){
      check(anchor!==dirname(anchor),'register/path')
      anchor=dirname(anchor)
    }
    check(realpathSync(anchor)===anchor&&lstatSync(anchor).isDirectory(),'register/path')
    mkdirSync(dir,{recursive:true})
  }
  check(existsSync(dir)&&realpathSync(dir)===dir,'register')
  const states=new Map<string,RecordState>()
  const entries=readdirSync(dir).filter(n=>!n.startsWith('.pending-')).sort()
  const sequence=(i:number)=>String(i+1).padStart(10,'0')
  let previous:string|null=null
  for(const [i,name] of entries.entries()){
    const path=resolve(dir,name,'event.json')
    check(name===sequence(i)&&realpathSync(path)===path&&lstatSync(path).nlink===1,'register/order')
    const bytes=readFileSync(path)
    const e:Event=JSON.parse(bytes.toString())
    check(e.previous===previous&&digest(e.taskHash),'register/chain')
    previous=createHash('sha256').update(bytes).digest('hex')
    const current=states.get(e.taskHash)
    if(e.type==='issue'){
      check(!current&&taskHash(e.task)===e.taskHash,'register/identity')
      states.set(e.taskHash,{task:e.task})
    }else{
      check(current&&!current.revoked&&!current.receipt&&!current.refusal,'register/state')
      switch(e.type){
        case 'bind':
          check(!current.kitHash&&digest(e.kitHash),'register/kit')
          current.kitHash=e.kitHash
          break
        case 'revoke':current.revoked=true;break
        case 'reject':
          check(current.kitHash&&digest(e.refusal),'register/refusal')
          current.refusal=e.refusal
          break
        case 'receive':
          check(current.kitHash&&e.receipt.kitHash===current.kitHash&&e.receipt.taskHash===e.taskHash&&
            digest(e.receipt.proposalHash)&&e.receipt.key===current.task.key,'register/receipt')
          current.receipt=e.receipt
          break
        default:throw Error('E_AUTH /register/type')
      }
    }
  }
  function append(task:HandoffTask,change:Change){
    const key=taskHash(task)
    const pending=mkdtempSync(resolve(dir,'.pending-'))
    const event:Event={taskHash:key,at:new Date().toISOString(),previous,...change}
    writeFileSync(resolve(pending,'event.json'),JSON.stringify(event)+'\n',{flag:'wx'})
    try{renameSync(pending,resolve(dir,sequence(entries.length)))}
    catch(e){throw Error('E_AUTH /register/conflict refresh and recheck',{cause:e})}
    return key
  }
  function active(task:HandoffTask,kitHash?:string){
    const state=states.get(taskHash(task))
    check(state&&same(state.task,task),'unissued')
    check(available(task)&&!state.revoked&&!state.refusal,'inactive')
    if(!state.receipt)for(const item of states.values()){
      if(item.receipt&&id(item.task.key)===id(task.key))
        check(task.parent&&revision(item.task.key)<=revision(task.parent.key),'parent/stale')
    }
    if(kitHash!==undefined)check(digest(kitHash)&&state.kitHash===kitHash,'kit')
    return state
  }
  return {states,append,active}
}

export function issueTask(root:string,task:HandoffTask,parentProof?:ParentProof|null,history:string[]=[]){
  readActiveTask(task)
  check(same(task.parent,parentProof??null),'parent/not-authorized')
  const {states,append,active}=register(root,true)
  const key=taskHash(task)
  const all=[...states.values()]
  const previous=[...all].reverse().find(s=>s.task.task===task.task)
  const related=all.filter(s=>id(s.task.key)===id(task.key))
  const spelling=new Map<string,string>()
  for(const k of [...history,...all.map(s=>s.task.key),task.key]){
    const name=keyParts(k).id
    check(!spelling.has(id(k))||spelling.get(id(k))===name,'history/case')
    spelling.set(id(k),name)
  }
  const known=history.filter(k=>id(k)===id(task.key))
  check(known.every(k=>Number.isInteger(revision(k))&&revision(k)<revision(task.key)),'history')
  if(!task.parent)check(!known.length,'new/history')
  else check(known.every(k=>revision(k)<=revision(task.parent!.key)),'parent/stale')
  if(states.has(key)){active(task);return key}
  check(related.every(s=>s.revoked||s.refusal||s.receipt||!available(s.task)),'key/active')
  check(related.every(s=>revision(s.task.key)<revision(task.key)||s.task.key===task.key&&
    s.task.task===task.task&&s.revoked&&!s.kitHash),'key/conflict')
  if(previous){
    check(task.version===previous.task.version+1&&same(task.parent,previous.task.parent)&&
      task.key.split('@')[0]===previous.task.key.split('@')[0],'version')
    if(previous.refusal){
      check(task.retry&&task.retry.taskHash===taskHash(previous.task)&&
        task.retry.key===previous.task.key&&task.retry.refusal===previous.refusal,'refusal-chain')
    }else check(!task.retry&&(previous.revoked||!available(previous.task))&&!previous.receipt,'previous/active')
  }else check(task.version===1&&!task.retry,'version')
  if(!task.parent){
    check(related.every(s=>s.task.task===task.task&&!s.receipt&&!s.task.parent),'new/history')
  }else{
    const parent=task.parent.key
    const registered=[...related].reverse().find(s=>s.task.key===parent)
    check(registered?registered.receipt:known.includes(parent),'parent/history')
    check(related.every(s=>!s.receipt||revision(s.task.key)<=revision(parent)),'parent/stale')
  }
  return append(task,{type:'issue',task})
}

export function authorizeTask(root:string,task:HandoffTask,kitHash?:string){
  register(root).active(task,kitHash)
  return taskHash(task)
}
export function bindKit(root:string,task:HandoffTask,kitHash:string){
  check(digest(kitHash),'kit')
  const {active,append}=register(root)
  const state=active(task)
  if(state.kitHash===kitHash)return taskHash(task)
  check(!state.kitHash,'kit/conflict')
  return append(task,{type:'bind',kitHash})
}
export function revokeTask(root:string,task:HandoffTask){
  const {active,append}=register(root)
  check(!active(task).receipt,'already-received')
  return append(task,{type:'revoke'})
}
export function rejectTask(root:string,task:HandoffTask,refusal:string){
  const {active,append}=register(root)
  const state=active(task)
  check(state.kitHash&&!state.receipt&&digest(refusal),'refusal')
  return append(task,{type:'reject',refusal})
}
export function registeredReceipts(root:string){
  return [...register(root).states.values()].flatMap(s=>s.receipt?[s.receipt]:[])
}
// Archival lookup only. Expired tasks can be reviewed, never re-authorized here.
export function registeredTask(root:string,key:string){
  const state=register(root).states.get(key)
  return state?.receipt?state.task:undefined
}
export function acceptTask(root:string,task:HandoffTask,kitHash:string,proposalHash:string,proof?:string):Receipt{
  const {active,append}=register(root)
  const state=active(task,kitHash)
  check(digest(proposalHash)&&(proof===undefined||digest(proof)),'proposal')
  if(state.receipt){
    check(state.receipt.proposalHash===proposalHash&&state.receipt.proof===proof,'proposal/conflict')
    return state.receipt
  }
  const receipt={taskHash:taskHash(task),kitHash,key:task.key,proposalHash,receivedAt:new Date().toISOString(),
    ...(proof===undefined?{}:{proof})}
  append(task,{type:'receive',receipt})
  return receipt
}
