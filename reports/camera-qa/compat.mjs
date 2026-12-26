// CA01. Compare two independent controlled builds with identical real inputs.
// The fixtures are outside the scored CT sessions. No official file is changed.
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join,resolve,relative} from 'node:path'
import {randomUUID} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {execute,viewport} from '../../workshop/qa/ct-drive.mjs'
import {validate,canonical,compare} from '../../workshop/qa/ct-check.mjs'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {run,hash,store} from './browser.mjs'
import {plan} from './geometry.mjs'

const [baseline,candidate,destination,pattern='.*']=process.argv.slice(2)
const roots=[baseline,candidate].map(p=>resolve(p))
assert.notEqual(roots[0],roots[1])
const levels=resolve('../production/levels')
const read=path=>JSON.parse(readFileSync(path,'utf8'))
const data=(id,v,key)=>read(join(levels,id,String(v),key+'.json'))
const entries=[]
for(const name of readdirSync(levels,{withFileTypes:true})){
  if(!name.isDirectory())continue
  for(const revision of readdirSync(join(levels,name.name)).filter(d=>/^\d+$/.test(d))){
    const {id,revision:v}=data(name.name,revision,'level')
    assert.deepEqual([id,String(v)],[name.name,revision])
    entries.push({id,v,fixture:false})
  }
}
assert.equal(entries.length,plan.legacy.revisions)
for(const id of plan.legacy.oldPerspective)entries.push({id,v:6,fixture:true})
const matrix=entries.flatMap(({id,v,fixture})=>['mouse','touch'].map(mode=>{
  const name=[id,v,fixture?'perspective':'original',mode].join('-')
  const lesson=id==='interaction'
  const test=lesson?{kind:'author',id:'pick',observeMs:500,timeoutMs:2500,
    steps:[{type:'click',target:'cube-0',durationMs:0,timeoutMs:1000}],
    expected:{raw:{},tolerance:0,settlements:0}}:
    {...data(id,v,'solution'),id:'solve',kind:'solution',observeMs:0,expected:{raw:{},tolerance:0,settlements:1}}
  // The historical gallery and lab scripts contain screen pixels. Their
  // registered replay viewport is 390 × 844 for mouse as well as touch.
  const view=id==='gallery'||id==='lab'?{width:390,height:844}:viewport(mode)
  return {id,v,mode,fixture,name,test,view}
}))
assert.equal(new Set(matrix.map(t=>t.name)).size,56)
function digest(dir){
  const listing=readdirSync(dir,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>{
    const file=join(f.parentPath,f.name)
    return [relative(dir,file).replaceAll('\\','/'),hash(readFileSync(file))]
  }).sort()
  return hash(JSON.stringify(listing))
}
const files=roots.map(digest)
await run(destination,async({dir,browser,info})=>{
  const jobs=matrix.filter(row=>new RegExp(pattern).test(row.name))
  assert(jobs.length>0)
  store(dir,'plan.json',{roots,files,jobs})
  const servers=[]
  const epochs=new Set()
  try{
    for(const build of roots){
      const server=preview(build,0,undefined,undefined,undefined,levels)
      servers.push(server)
      await browserReady(server)
    }
    for(const {id,v,mode,fixture,name,test,view} of jobs){
      const level=data(id,v,'level')
      if(fixture)level.scene.camera='perspective'
      const row={name,pass:false,sides:[]}
      info.cases.push(row)
      const snapshots=[]
      for(const [i,server] of servers.entries()){
        const touch=mode==='touch'
        const job={key:id+'@'+v,variant:'B',session:randomUUID(),mode,seed:level.seed,offset:0,
          viewport:view.width+'x'+view.height,test}
        const t={schema:'ct-browser/1',session:job.session,job:hash(JSON.stringify(job)),
          frames:[],draws:[],input:[],commands:[],dispatch:[],waits:[],errors:[]}
        const side={name:i?'new':'base',pass:false}
        row.sides.push(side)
        const path=join(dir,name+'-'+side.name)
        const page=await browser.newPage({viewport:view,isMobile:touch,hasTouch:touch,serviceWorkers:'block'})
        page.on('pageerror',e=>t.errors.push(e.message))
        try{
          if(fixture)await page.route('**/levels/'+id+'/'+v+'/level.json',r=>r.fulfill({json:level}))
          await page.goto('http://127.0.0.1:'+server.address().port+'/?id='+id+'&v='+v)
          await page.waitForFunction(()=>window.ct&&window.observe(-2).ready,null,{timeout:12000})
          await execute(page,job,t)
          const png=await page.screenshot({path:path+'.png'})
          side.png=hash(png)
          assert(!epochs.has(t.initial.epoch))
          epochs.add(t.initial.epoch)
          validate(job,t,png)
          side.tick=t.last.tick
          side.draws=t.draws.length
          side.events=t.frames.at(-1).events
          side.hits=t.input.filter(e=>e.type==='pointerdown').map(e=>e.hitId)
          assert.equal(side.events,id==='interaction'?0:1)
          assert(side.hits.length&&side.hits[0]===test.steps.find(s=>s.target).target)
          snapshots.push(canonical(t))
          side.pass=true
        }catch(e){
          side.failure=e.stack
          await page.screenshot({path:path+'-failed.png'}).catch(()=>{})
        }finally{
          const bytes=gzipSync(JSON.stringify({level,job,t}))
          side.trace=hash(bytes)
          writeFileSync(path+'.json.gz',bytes,{flag:'wx'})
          await page.close()
        }
      }
      try{
        assert.equal(snapshots.length,2,row.sides.find(s=>!s.pass)?.failure)
        compare(...snapshots)
        row.pass=true
      }catch(error){row.failure=error.message}
      console.log(name,row.pass?'MATCH':row.failure?.slice(0,320))
      if(info.cases.filter(r=>!r.pass).length>=3)break
    }
    assert.deepEqual(roots.map(digest),files)
    assert.equal(info.cases.filter(r=>r.pass).length,jobs.length)
    assert.equal(epochs.size,2*jobs.length)
  }finally{
    servers.forEach(s=>s.close())
  }
})
