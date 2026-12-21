// Integration-side supervisor. Runs inside the same bwrap namespace as the
// author command. Never ship the supervisor or an integration root in a kit.
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {accessSync,constants,lstatSync,mkdirSync,readFileSync,readdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {networkInterfaces} from 'node:os'

const hash=data=>createHash('sha256').update(data).digest('hex')
const record=(event,values)=>console.error(JSON.stringify({
  event,at:new Date().toISOString(),pid:process.pid,scope:'tool-only',independence:'blocked',...values
}))
function verify(){
  const files=[]
  function visit(dir){
    for(const name of readdirSync(dir)){
      const path=dir+'/'+name,stat=lstatSync(path)
      if(stat.isDirectory())visit(path)
      else{
        assert(stat.isFile()&&stat.nlink===1&&!/[\r\n\t]/.test(name),'E_PATH /public')
        if(path!=='/public/public.tsv')files.push(path)
      }
    }
  }
  visit('/public')
  const contents=files.sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))).map(path=>{
    const data=readFileSync(path)
    return hash(data)+'\t'+data.length+'\t'+path.slice('/public/'.length)+'\n'
  }).join('')
  const list=readFileSync('/public/public.tsv')
  assert(list.equals(Buffer.from(contents))&&hash(list)===process.env.WORKSHOP_KIT_HASH,'E_HASH /public')
  return hash(list)
}
function probe(role){
  assert.equal(process.cwd(),'/author')
  const mounts=readFileSync('/proc/self/mountinfo','utf8').split('\n').map(row=>row.split(' '))
  for(const [path,mode] of [['/public','ro'],['/runtime','ro'],['/author','rw']])
    assert(mounts.some(row=>row[4]===path&&row[5].split(',').includes(mode)),'E_MOUNT '+path)
  const interfaces=Object.keys(networkInterfaces())
  assert(interfaces.every(name=>name==='lo'),'E_NETWORK external interface')
  const denied=['/private','/other','/decisions','/source','/archive','/mnt/e']
  for(const path of denied)assert(!lstatSync(path,{throwIfNoEntry:false}),'E_SCOPE '+path)
  assert.throws(()=>accessSync('/public/task.json',constants.W_OK))
  accessSync('/public/task.json',constants.R_OK)
  const writes=['data','selfcheck','evidence']
  for(const name of writes){
    mkdirSync(name,{recursive:true})
    accessSync(name,constants.W_OK)
  }
  record('probe',{role,denied,writes,interfaces,readOnly:['/public','/runtime']})
}
if(process.argv[2]==='--probe-child')probe('child')
else{
  const digest=verify()
  const adapter=process.argv.length===4&&process.argv[2]==='node'&&process.argv[3]==='/author-channel.mjs'
    ?{channel:hash(readFileSync('/author-channel.mjs')),boundary:hash(readFileSync('/kit-boundary.mjs'))}:{}
  record('start',{digest,node:process.version,tool:process.argv[2],browser:process.env.WORKSHOP_BROWSER_PATH,...adapter})
  probe('parent')
  const child=spawnSync(process.execPath,['/session.mjs','--probe-child'],{stdio:'inherit'})
  assert.equal(child.status,0,'E_SCOPE child probe')
  const result=spawnSync(process.argv[2],process.argv.slice(3),{stdio:'inherit'})
  record('end',{digest:verify(),signal:result.signal,status:result.status})
  if(result.error)throw result.error
  process.exitCode=result.status??1
}
