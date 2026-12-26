import fs from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {registration as loadRegistration,bindCandidate,bindCT,verifySeal} from './rt-registration.mjs'
export {assert,fs}
export const root=dirname(fileURLToPath(import.meta.url)).replaceAll('\\','/'),repo=root+'/../..',eq=assert.deepStrictEqual
export const sha=b=>createHash('sha256').update(b).digest('hex'),read=f=>fs.readFileSync(f),hash=f=>sha(read(f))
export const data=f=>read(f).toString().replace(/^\uFEFF/,''),json=f=>JSON.parse(data(f)),lines=f=>data(f).trimEnd().split(/\r?\n/),jsonl=f=>lines(f).map(x=>JSON.parse(x))
export const save=(f,x)=>fs.writeFileSync(f,typeof x==='string'?x:JSON.stringify(x,null,2)+'\n',{flag:'wx'})
export function list(path,parent=''){
 return fs.readdirSync(path+'/'+parent).flatMap(name=>{
 const rel=parent+name,info=fs.lstatSync(path+'/'+rel);assert(!info.isSymbolicLink()&&!/[\n\r\t:\\]/.test(rel));if(info.isDirectory())return list(path,rel+'/');assert(info.isFile());return rel})
}
export const tree=(p,keys=list(p))=>[...keys].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))).map(n=>{const b=read(p+'/'+n);return [sha(b),b.length,n].join('\t')+'\n'}).join('')
export const filed=(p,k)=>{assert(/^[\w.-]+$/.test(k)&&k!=='.'&&k!=='..');return p+'/'+k}
const [platform,logs,registration,output]=process.argv.slice(2)
assert(platform&&logs&&registration&&output,'Pass candidate parent, log root, QA plan directory and new review directory')
export const dir=resolve(output),o={platformRoot:resolve(platform),src:resolve(platform,'src'),work:resolve(platform,'src/workshop'),log:resolve(logs),win:resolve(platform,'touch-independent'),probe:resolve(platform,'touch-check-env')}
export const reg=loadRegistration(resolve(registration))
export const {planHash,protocol,expected,overlay,commit:expectedCommit}=reg
export const candidate=bindCandidate(reg,o.work)
export const ctPlan=overlay?bindCT(reg,o.work,lines(o.log+'/planCT.log').at(-1)):undefined
if(fs.existsSync(dir+'/seal.json')){
 const seal=json(dir+'/seal.json')
 verifySeal(reg,candidate,seal)
 if(overlay)eq(seal.ctPlan,ctPlan,'sealed CT plan')
}
export const refs=protocol.currentRTplans
export const expList=[['current','current'],['history','history'],['lab','lab'],['gallery','gallery'],['independent41','current']]
export const stepLogs={'current':'audit-current','history':'audit-history','lab':'audit-lab','gallery':'audit-gallery','independent41':'review41'}
export const identityKeys=['production','workshop/engine','workshop/contracts','workshop/player','workshop/capabilities','workshop/workbench','workshop/tools','workshop/experiments','workshop/qa']
export function sourceManifests({src,work}){
 const core=['package.json','package-lock.json','index.html','tsconfig.json']
 const result={root:tree(work,core)}
 for(const key of identityKeys)result[key]=tree(src+'/'+key)
 for(const d of ['dist','dist-test','dist-desk'])result[d]=tree(work+'/'+d)
 return result
}
export function identity({src,work}){
 const m=sourceManifests({src,work})
 return Object.fromEntries(Object.entries(m).map(([k,s])=>[k,sha(s)]))
}
export const key=row=>[row.key,row.group,row.mode,row.seed,row.caseId,row.offset,row.expectedSettlements].join('/')
export function windowArgs(seed,offset){return ['--levels','../production/levels','--id','L03','--revision','6','--case','solution','--seed',String(seed),'--mode','touch',...(offset?['--offset-x','4']:[])]}
