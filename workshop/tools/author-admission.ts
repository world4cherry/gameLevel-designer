// Integration and independent QA only. Neither this file nor the plan belongs in the kit.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual as same} from 'node:util'
import {json,file,sha} from '../workbench/catalog/manifest'
import {readActiveTask,taskHash,type HandoffTask} from './handoff.ts'
import {beforeAuthor} from './handoff-register'
import {requireLive} from './handoff-cli'
import {validHash} from './approval'
import {verifyAuthorMaterials} from './kit-materials'

function check(value:unknown,field:string):asserts value{
  if(!value)throw Error('E_ADMISSION /'+field)
}
function assignment(task:HandoffTask,kit:string){
  readActiveTask(task)
  check(validHash(kit),'kit')
  // No semantic negative IDs, ordering tricks, missing or duplicate slots.
  check(task.plan.negative.every((v,i)=>v==='n'+String(i+1).padStart(3,'0')),'negative')
  return {schemaVersion:1,scope:'H10-preflight',taskHash:taskHash(task),kitHash:kit,
    base:task.base.approval,session:task.session}
}

const aspects=['success','forbidden','observations','tolerances','additional','stop'] as const
// QA runs this in its own trust domain. Never echo the input or a parser error
// containing private text. Preserve the exact bytes for subsequent comparison.
export function preseal(task:HandoffTask,kit:string,bytes:Buffer){
  let plan
  try{plan=json(bytes)}catch{throw Error('E_ADMISSION /private-format')}
  check(plan&&same(Object.keys(plan).sort(),['taskHash',...aspects].sort())&&
    plan.taskHash===taskHash(task),'private-task')
  for(const k of aspects)check(Array.isArray(plan[k])&&plan[k].length&&
    plan[k].every((s:unknown)=>typeof s==='string'&&s.trim()),'private-coverage')
  return {...assignment(task,kit),created:new Date().toISOString(),planHash:sha(bytes)}
}

export function verifySeal(task:HandoffTask,kit:string,boundAt:string,bytes:Buffer,pin:string){
  check(validHash(pin)&&sha(bytes)===pin,'qa-pin')
  let seal
  try{seal=json(bytes)}catch{throw Error('E_ADMISSION /qa-format')}
  check(seal&&validHash(seal.planHash),'qa-plan')
  const {created,planHash}=seal
  check(same(seal,{...assignment(task,kit),created,planHash}),'qa-binding')
  const t=Date.parse(created)
  check(typeof created==='string'&&Number.isFinite(t)&&new Date(t).toISOString()===created&&
    Date.parse(task.issuedAt)<=Date.parse(boundAt)&&Date.parse(boundAt)<=t&&
    t<=Date.now()&&t<Date.parse(task.expiresAt),'qa-time')
  return {created,planHash,pin}
}

// This report is a necessary materials check, never a launch token or a
// statement about the upstream model context. It cannot start an author.
export function inspect(root:string,task:HandoffTask,kitDir:string,kit:string,seal:Buffer,pin:string){
  const binding=assignment(task,kit)
  const boundAt=beforeAuthor(root,task,kit)
  const qa=verifySeal(task,kit,boundAt,seal,pin)
  requireLive(task)
  const materials=verifyAuthorMaterials(kitDir,task,kit)
  check(beforeAuthor(root,task,kit)===boundAt,'authority-changed')
  return {...binding,boundAt,qa,materials,dirty:task.base.origin.dirty,
    checked:new Date().toISOString(),scope:'materials-only',release:false,
    pending:['external-session-audit','independent-semantic-review','owner-authorization',
      ...(task.parent?['same-author-parent']:[]),...(task.base.origin.dirty?['clean-source']:[])]}
}

function run(args:string[]){
  const [op,...p]=args
  if(op==='seal'&&p.length===2){
    // Private plan via stdin, never a path supplied by an author.
    return preseal(readActiveTask(json(file(p[0]))),p[1],readFileSync(0))
  }
  if(op==='check'&&p.length===6)
    return inspect(p[0],readActiveTask(json(file(p[1]))),p[2],p[3],file(p[4]),p[5])
  throw Error('E_ARGS see tools/ADMISSION.md')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(run(process.argv.slice(2))))}
  catch(e){
    console.error(process.argv[2]==='seal'?'E_ADMISSION seal failed':String(e))
    process.exitCode=1
  }
}
