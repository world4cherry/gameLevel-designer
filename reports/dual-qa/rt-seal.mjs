import {execFileSync} from 'node:child_process'
import {dir,o,hash,assert,eq,protocol,planHash,fs,save,identity,root,repo,read,sha,overlay,candidate,ctPlan,reg,lines} from './rt-base.mjs'
import {verifyOverlay,verifyPinnedFiles} from './rt-registration.mjs'
const git=(cwd,...args)=>execFileSync('git',['--no-optional-locks',...args],{cwd,encoding:'utf8'})
const at=new Date().toISOString(),commit=git(o.src,'rev-parse','HEAD').trim(),dirty=!!git(o.src,'status','--porcelain').trim()
import {expectedCommit} from './rt-base.mjs'
eq(commit,expectedCommit)
eq(git(o.src,'branch','--show-current').trim(),'main')
eq(dirty,reg.dirty,'checkout baseline')
const bytes=read(o.log+'/pin.json'),pin=sha(bytes)
const files=JSON.parse(bytes.toString().replace(/^\uFEFF/,''))
if(overlay?.schemaVersion>=4){
 const pending=cwd=>git(cwd,'status','--porcelain=v1','-z','--no-renames','--untracked-files=all')
   .split('\0').filter(Boolean).map(s=>s.slice(3))
 let mainPaths
 if(overlay.schemaVersion===5||overlay.schemaVersion===6){
   const main=fs.realpathSync.native(repo),copy=fs.realpathSync.native(o.src)
   assert.notEqual(main,copy,'independent main checkout required')
   for(const dir of [main,copy])
     eq(fs.realpathSync.native(git(dir,'rev-parse','--show-toplevel').trim()),dir,'working tree root')
   eq(git(main,'branch','--show-current').trim(),'main','source branch')
   eq(git(main,'rev-parse','HEAD').trim(),expectedCommit,'source baseline')
   mainPaths=pending(main)
 }
 verifyOverlay(reg,files,pending(o.src),mainPaths)
 // The CT plan can precede registration. Measurements cannot.
 const [where]=lines(o.log+'/planCT.log').at(-1).split(' ')
 eq(fs.readdirSync(o.work+'/'+where),['plan.json'],'CT evidence already started')
}
const identities=identity(o),preexisting=fs.readdirSync(o.work+'/evidence')
for(const [p,h] of Object.entries(protocol.inputs))eq(hash(o.src+'/'+p),h)
verifyPinnedFiles(files,repo,o.src)
eq(hash(o.log+'/pin.json'),pin,'pin changed while sealing')
assert(overlay&&Date.parse(at)>=Date.parse(overlay.registeredAt),'only current registrations can open new runs')
const checks=['base','oracle','seal','registration'].map(k=>[k,hash(root+'/rt-'+k+'.mjs')])
assert(!fs.existsSync(o.win)&&!fs.existsSync(o.probe))
assert(!fs.existsSync(o.log+'/current.log')&&!fs.existsSync(o.log+'/history.log'))
fs.mkdirSync(dir)
save(dir+'/seal.json',{at,planHash,pin,candidate,ctPlan,identities,preexisting,commit,dirty,edge:protocol.environment.version,checks})
console.log(at,hash(dir+'/seal.json'))
