import {execFileSync} from 'node:child_process'
import {dir,o,hash,assert,eq,protocol,planHash,fs,save,identity,root,repo,json,overlay,candidate,ctPlan} from './rt-base.mjs'
const git=(...args)=>execFileSync('git',args,{cwd:o.src}).toString().trim()
const at=new Date().toISOString(),commit=git('rev-parse','HEAD'),dirty=!!git('status','--porcelain')
import {expectedCommit} from './rt-base.mjs'
eq(commit,expectedCommit)
eq(git('branch','--show-current'),'main')
assert(dirty)
const identities=identity(o),preexisting=fs.readdirSync(o.work+'/evidence')
for(const [p,h] of Object.entries(protocol.inputs))eq(hash(o.src+'/'+p),h)
for(const x of json(o.log+'/pin.json')){
 eq(hash(o.src+'/'+x.name),x.sha.toLowerCase())
 eq(hash(repo+'/'+x.name),x.sha.toLowerCase())
}
const pin=hash(o.log+'/pin.json')
assert(overlay&&Date.parse(at)>=Date.parse(overlay.registeredAt),'only current registrations can open new runs')
const checks=['base','oracle','seal','registration'].map(k=>[k,hash(root+'/rt-'+k+'.mjs')])
assert(!fs.existsSync(o.win)&&!fs.existsSync(o.probe))
assert(!fs.existsSync(o.log+'/current.log')&&!fs.existsSync(o.log+'/history.log'))
fs.mkdirSync(dir)
save(dir+'/seal.json',{at,planHash,pin,candidate,ctPlan,identities,preexisting,commit,dirty,edge:protocol.environment.version,checks})
console.log(at,hash(dir+'/seal.json'))
