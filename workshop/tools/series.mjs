// One invocation per mode pair keeps the declared seed and browser settings in the report.
import {spawnSync} from 'node:child_process'
import {readFileSync,mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
const levels=process.argv.slice(2)
if(!levels.length)throw Error('series.mjs <id>@<revision> ...')
mkdirSync('evidence',{recursive:true})
const dir=mkdtempSync('evidence/series-')
console.log(dir)
const list=[]
function run(id,rev,group,...args){
  const job=spawnSync(process.execPath,['--import','tsx','tools/replay.ts','--id',id,'--revision',rev,...args],{encoding:'utf8'})
  const output=job.stdout.trim()
  if(job.error) throw job.error
  const path=output.split(/\r?\n/)[0]
  const summary=JSON.parse(readFileSync(path+'/summary.json','utf8'))
  const cases=summary.cases
  const failed=cases.filter(c=>c.code).map(c=>[c.caseId,c.firstFailure])
  list.push({id,rev,group,path,exit:job.status,count:cases.length,failed,errors:summary.errors})
  writeFileSync(dir+'/index.json',JSON.stringify(list,null,2)+'\n')
  writeFileSync(dir+'/'+list.length+'.log',output+'\n'+job.stderr)
  console.log(id,group,path,cases.length,failed,summary.errors)
  if(job.status!==0) process.exitCode=1
}
for(const item of levels){
  const [id,rev='1']=item.split('@')
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(id)||!/^\d+$/.test(rev))throw Error(item)
  const level=JSON.parse(readFileSync('../production/levels/'+id+'/'+rev+'/level.json','utf8'))
  const random=level.objects.some(o=>o.behaviors?.some(b=>b.type==='wander'))
  run(id,rev,'negative','--case','author','--mode','both')
  for(let i=0;i<3;i++)run(id,rev,'normal-'+(i+1),'--case','solution','--mode','both','--seed',String(random?42+i:level.seed))
  run(id,rev,'offset','--case','solution','--mode','touch','--offset-x','4')
}
