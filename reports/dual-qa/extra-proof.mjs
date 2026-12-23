// Cross-check the additional browser fixtures. They never increase the scored case count.
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
const eq=assert.deepEqual
const read=p=>JSON.parse(readFileSync(p))
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
export function checkExtra(work,log,plan){
  const [relative,...lines]=readFileSync(join(log,'extra.log'),'utf8').trim().split(/\r?\n/)
  assert.match(relative,/^evidence\/ct-extra-[\w-]+$/)
  const dir=join(work,relative),source=join(dir,'plan.json'),summary=join(dir,'summary.json')
  const batch=read(source),result=read(summary)
  eq(batch.browser,plan.browser,'extra browser drift')
  eq(batch.build,plan.source.build)
  const ids=['clock','hold-499','hold-500','hold-501','jitter','resize','orbit','cancel','rail','blank-repeat',
    ...[42,43,44].flatMap(seed=>['straight','before-turn','after-turn'].map(x=>seed+'-'+x)),'occlusion']
  const names=['mouse','touch'].flatMap(mode=>ids.map(id=>mode+'-'+id))
  eq(lines,names.map(x=>x+' PASS'))
  eq(batch.plan.map(x=>x.mode+'-'+x.id),names)
  eq([result.build,result.expected,result.passed,result.results.length],[batch.build,40,40,40])
  const traces=batch.plan.map(({level,mode,id,seed},i)=>{
    const file=join(dir,names[i]+'.json'),trace=read(file)
    eq([trace.level,trace.mode,trace.id,trace.seed],[level,mode,id,seed])
    eq([trace.browser,trace.build,trace.errors],[plan.browser,batch.build,[]])
    eq(trace.result,{name:names[i],pass:true})
    eq(result.results[i],trace.result)
    return hash(file)
  })
  eq(new Set(traces).size,40)
  return {source:hash(source),summary:hash(summary),traces}
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [work,log,path,pin]=process.argv.slice(2)
  const file=join(work,path,'plan.json')
  eq(hash(file),pin)
  console.log(JSON.stringify(checkExtra(work,log,read(file))))
}
