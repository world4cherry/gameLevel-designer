// Local-only intake. The register is the publication point. A complete copy
// without a receipt (e.g. after interruption) is invisible until rechecked.
import {existsSync,lstatSync,mkdirSync,mkdtempSync,readdirSync,realpathSync,renameSync,writeFileSync} from 'node:fs'
import {basename,dirname,isAbsolute,relative,resolve,sep} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {pathToFileURL} from 'node:url'
import {readActiveTask,taskHash,verifyParent,type HandoffTask} from '../tools/handoff.ts'
import {acceptTask,authorizeTask,recordFailure,registeredReceipts} from '../tools/handoff-register'
import {requireLive} from '../tools/handoff-cli'
import {deliveryUsage,guardOutput} from '../tools/production'
import {auditSubmission,checkAttempt,priorFailures} from './catalog/handoff'
import {file,json,manifest,sha,tree} from './catalog/manifest'

function check(ok:unknown,name:string):asserts ok{
  if(!ok)throw Error('E_INBOX '+name)
}
function inside(base:string,target:string){
  const part=relative(base,target)
  return !isAbsolute(part)&&part!=='..'&&!part.startsWith('..'+sep)
}
function separate(...roots:string[]){
  for(const [i,p] of roots.entries()){
    check(p&&realpathSync(resolve(p))===resolve(p)&&lstatSync(p).isDirectory(),'目录不可用')
    for(const q of roots.slice(i+1))check(!inside(p,q)&&!inside(q,p),'受控库、物料库及作者区必须分开')
  }
}
function folder(root:string,name:string){
  const dir=resolve(root,name)
  if(!existsSync(dir))mkdirSync(dir,{recursive:true})
  check(realpathSync(dir)===dir&&lstatSync(dir).isDirectory(),'目录已重定向')
  return dir
}
function inventory(root:string){
  const bytes=tree(root)
  for(const name of bytes.keys())check(lstatSync(resolve(root,name)).nlink===1,'不接受关联文件 '+name)
  return bytes
}
function verifyKit(root:string,task:HandoffTask,kit:string){
  const bytes=inventory(kit),tsv=bytes.get('public.tsv')
  check(tsv,'缺 public.tsv')
  const digest=sha(tsv)
  authorizeTask(root,task,digest)
  bytes.delete('public.tsv')
  deliveryUsage([],Array.from(bytes.values()).reduce((n,b)=>n+b.length,tsv.length),task.budget)
  const meta=json(bytes.get('kit.json')!)
  check(manifest(bytes).tsv===tsv.toString()&&same(json(bytes.get('task.json')!),task)&&
    meta.taskHash===taskHash(task)&&meta.schemaVersion===2&&meta.role==='author'&&meta.scope==='H10'&&
    same(meta.origin,task.base.origin)&&same(meta.players,task.base.players)&&same(meta.budget,task.budget),'发包或任务不一致')
  return digest
}
export function copyAuthor(source:string,copy:string){
  check(!inside(source,copy)&&!inside(copy,source),'作者区不能与接收副本重叠')
  const bytes=inventory(source)
  const seen=new Set<string>()
  for(const [name,b] of bytes){
    check(/^(data|evidence|selfcheck)\//.test(name)&&
      /\.(json|tsv|png|webp|glb)$/.test(name)&&
      !seen.has(name.toLowerCase())&&name.split('/').every(part=>
        /^[A-Za-z0-9_.@-]+$/.test(part)&&!part.endsWith('.')&&!/^(con|aux|nul|prn|lpt\d|com\d)(\.|$)/i.test(part)),
      '交件路径不允许 '+name)
    seen.add(name.toLowerCase())
    const dest=resolve(copy,name)
    mkdirSync(dirname(dest),{recursive:true})
    writeFileSync(dest,b,{flag:'wx'})
  }
  const proof=manifest(bytes).hash
  check(manifest(inventory(copy)).hash===proof,'复制不完整')
  return proof
}

// The receiver chooses these paths and the check attempt. Their mistakes
// cannot be charged to the author, even if the supplied kit is authentic.
function verifySelection(copy:string,task:HandoffTask,kitHash:string,attempt:string){
  const path=resolve(copy,'selfcheck',attempt)
  const proposal=resolve(path,'proposal.json'),command=resolve(path,'command.json')
  check(existsSync(proposal)&&existsSync(command),'/selection/attempt 未找到全检提案和命令')
  const p=json(file(proposal)),cmd=json(file(command))
  check(p?.attempt===attempt&&p.task===task.task&&p.key===task.key&&p.version===task.version&&
    p.taskHash===taskHash(task)&&p.kitHash===kitHash&&same(p.parent,task.parent),
    '/selection/proposal 请核对交件目录、任务、发包和尝试号')
  check(cmd?.op==='check'&&cmd.issued===kitHash&&same(cmd.args,[task.key,task.task]),
    '/selection/command 请核对全检命令和发包')
}

type Audit=ReturnType<typeof auditSubmission>
export function publishCopy(root:string,stage:string,task:HandoffTask,kitHash:string,audit:Audit){
  const {proof,proposalHash}=audit
  const archive=resolve(root,'h10-inbox',proof)
  if(stage!==archive&&!existsSync(archive)){
    writeFileSync(resolve(stage,'intake.json'),JSON.stringify(audit,null,2)+'\n',{flag:'wx'})
    try{renameSync(stage,archive)}
    catch(e){if(!existsSync(archive))throw e}
  }
  check(same(json(file(resolve(archive,'intake.json'))),audit)&&
    manifest(inventory(resolve(archive,'author'))).hash===proof,'同名副本冲突或损坏')
  let receipt
  try{receipt=acceptTask(root,task,kitHash,proposalHash,proof,audit.attempt)}
  catch(e){
    if(!String(e).includes('/register/conflict'))throw e
    receipt=registeredReceipts(root).find(r=>r.taskHash===taskHash(task)&&r.kitHash===kitHash&&
      r.proposalHash===proposalHash&&r.proof===proof)
    if(!receipt)throw e
  }
  return {...receipt,status:'待集成',snapshot:'h10-inbox/'+proof+'/author',cases:audit.cases}
}

export function receive(root:string,taskFile:string,kit:string,source:string,attempt:string,parentDir?:string){
  guardOutput(resolve(root))
  separate(root,kit,source)
  if(parentDir)separate(parentDir,source)
  const inbox=folder(root,'h10-inbox')
  checkAttempt(attempt)
  const task=readActiveTask(json(file(taskFile)))
  let auditing:{kitHash:string,proof:string}|undefined
  try{
    requireLive(task)
    const kitHash=verifyKit(root,task,kit)
    verifyParent(task,parentDir,resolve(kit,'catalog'))
    const proof=manifest(inventory(source)).hash
    const existing=resolve(inbox,proof)
    const stage=existsSync(existing)?existing:mkdtempSync(resolve(inbox,'.pending-'))
    const copy=resolve(stage,'author')
    if(stage!==existing)check(copyAuthor(source,copy)===proof,'复制期间源目录变化')
    verifySelection(copy,task,kitHash,attempt)
    auditing={kitHash,proof}
    const audit=auditSubmission(copy,task,kitHash,attempt,parentDir,resolve(kit,'catalog'))
    auditing=undefined
    check(proof===audit.proof&&manifest(inventory(source)).hash===proof,'交件期间源目录发生变化')
    requireLive(task)
    return publishCopy(root,stage,task,kitHash,audit)
  }catch(e){
    // A failed preflight is not a human return or an automatic revocation.
    const error=String(e).replaceAll(resolve(root),'[接收库]').replaceAll(resolve(kit),'[工具包]')
      .replaceAll(resolve(source),'[作者区]').slice(0,500)
    const drop=mkdtempSync(resolve(folder(root,'h10-issues'),'issue-'))
    writeFileSync(resolve(drop,'issue.json'),JSON.stringify({at:new Date().toISOString(),task:task.task,
      key:task.key,taskHash:taskHash(task),attempt,error,issue:basename(drop),...auditing})+'\n',{flag:'wx'})
    if(auditing)recordFailure(root,task,auditing.kitHash,basename(drop))
    throw e
  }
}

export function listIntake(root:string){
  const entries=registeredReceipts(root).map(r=>{
    check(r.proof&&/^[0-9a-f]{64}$/.test(r.proof),'受理凭据缺少副本摘要')
    const archive=resolve(root,'h10-inbox',r.proof)
    const stored:Audit=json(file(resolve(archive,'intake.json')))
    const bytes=inventory(resolve(archive,'author'))
    checkAttempt(stored.attempt)
    const proposal=bytes.get('selfcheck/'+stored.attempt+'/proposal.json')
    check(proposal&&sha(proposal)===r.proposalHash&&manifest(bytes).hash===r.proof,'接收副本已变化')
    const p=json(proposal)
    check(p.taskHash===r.taskHash&&p.kitHash===r.kitHash&&stored.key===r.key&&
      stored.proposalHash===r.proposalHash&&stored.proof===r.proof&&p.key===r.key&&p.task===stored.task&&
      p.attempt===stored.attempt&&p.changes===stored.changes&&stored.cases===p.selfcheck.cases.length&&
      stored.run+'/summary.json'===p.selfcheck.path&&p.content.hash===stored.contentHash&&
      same(stored.failedChecks,priorFailures(bytes,r.kitHash,stored.attempt))&&
      stored.parent===(p.parent?.key??null),'接收信息与凭据不符')
    return {...stored,receivedAt:r.receivedAt,status:'待集成'}
  })
  const dir=resolve(root,'h10-issues')
  const issues=existsSync(dir)?readdirSync(dir).sort().flatMap(name=>{
    const path=resolve(dir,name,'issue.json')
    return existsSync(path)?[json(file(path))]:[]
  }):[]
  return {entries,issues}
}
const escape=(s:unknown)=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function renderIntake({entries,issues}:ReturnType<typeof listIntake>){
  const head=(text:string)=>'<h2>'+text+'</h2>'
  const table=(headers:string[],rows:unknown[][])=>rows.length?
    '<div><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map(c=>'<td>'+escape(c)+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>':'<p>暂无记录</p>'
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>工坊 · 作者交件</title><style>
body{background:#f5f7f7;color:#24353d;font:16px/1.6 system-ui,sans-serif;max-width:1100px;margin:5vh auto;padding:0 1rem}
h1,h2{font-weight:650;letter-spacing:.02em}h2{font-size:1.2rem;margin:2rem 0 .6rem}
div{overflow:auto;border:1px solid #dbe4e6;border-radius:10px;background:white}
table{width:100%;border-collapse:collapse;text-align:left;font-size:.92rem}
td,th{padding:1rem;vertical-align:top;border-bottom:1px solid #e9eeee;min-width:5em;overflow-wrap:anywhere}
th{color:#236463;background:#edf5f5}p{color:#526971}</style>
<main><h1>工坊 · 作者交件</h1><p>工程演练 · 只读快照。作者自检通过后仍需集成复测与独立验收。本页不提供签收操作。</p>`+
    head('待集成 · '+entries.length)+table(['任务','版本','父版','修改说明','作者自检','既往失败','受理时间'],
      entries.map(e=>[e.task,e.key,e.parent??'新建',e.changes,e.cases+' 局通过',e.failedChecks.length,e.receivedAt]))+
    head('接收异常 · '+issues.length)+table(['任务','版本','尝试','定位','记录时间'],
      issues.map(e=>[e.task,e.key,e.attempt,e.error,e.at]))+'</main></html>'
}
function run([op,root,taskFile,kit,source,attempt,parent,...extra]:string[]){
  if(op==='receive'&&root&&taskFile&&kit&&source&&attempt&&!extra.length)
    return receive(root,taskFile,kit,source,attempt,parent)
  if(op==='list'&&root&&!kit){
    const report=listIntake(root)
    if(taskFile){
      check(taskFile.endsWith('.html')&&!inside(root,taskFile),'请另存为库外的新 HTML 文件')
      guardOutput(taskFile)
      writeFileSync(taskFile,renderIntake(report),{flag:'wx'})
    }
    return report
  }
  throw Error('receive <registry> <task.json> <kit> <author> <attempt> [parent-dir] | list <registry> [new.html]')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(run(process.argv.slice(2)),null,2))}
  catch(e){console.error(String(e));process.exitCode=1}
}
