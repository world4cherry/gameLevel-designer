import {mkdtempSync,writeFileSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {deepStrictEqual as equal,ok} from 'node:assert/strict'
import {chromium} from 'playwright'
import {bounded,cleanupMs} from '../tools/replay-deadline.ts'
import {preview,browserReady} from '../tools/serve.mjs'
import {file,sha} from '../workbench/catalog/manifest.ts'
import {ctSummary} from '../workbench/catalog/ct-export.ts'
import {hash,read,seal,levels} from './ct-plan.mjs'
import {execute,viewport,collect} from './ct-drive.mjs'
import {canonical,compare,validate} from './ct-check.mjs'

const [command,path,pin,filter,...extra]=process.argv.slice(2)
const save=(p,data)=>writeFileSync(p,data,{flag:'wx'})
const stamp=(p,data)=>save(p,JSON.stringify(data,null,2)+'\n')
const prefix=i=>path+'/'+String(i+1).padStart(3,'0')
function plan(){
  ok(!extra.length&&/^\d+(\.\d+){3}$/.test(pin))
  const data=seal(path,pin,filter)
  const dir=mkdtempSync('evidence/ct-')
  stamp(dir+'/plan.json',data)
  console.log(dir,sha(file(dir+'/plan.json')))
}
function verify(){
  ok(!extra.length&&!filter&&/^evidence\/ct-[\w-]+$/.test(path))
  equal(sha(file(path+'/plan.json')),pin,'E_CT_PIN')
  const data=read(path+'/plan.json')
  const fresh=seal(data.source.build,data.browser,data.scope==='current'?undefined:data.scope)
  const normalize=({batch,jobs,...rest})=>({...rest,jobs:jobs.map(({session,...r})=>r)})
  equal(normalize(data),normalize(JSON.parse(JSON.stringify(fresh))),'E_CT_IDENTITY')
  equal(new Set(data.jobs.map(j=>j.session)).size,data.jobs.length)
  return data
}
async function run(){
  const data=verify()
  stamp(path+'/started.json',{pin,start:new Date()})
  const server=preview(data.source.build,0,undefined,undefined,data.nav,levels)
  await browserReady(server)
  let browser
  try{
    browser=await chromium.launch({channel:'msedge'})
    equal(browser.version(),data.browser)
    const results=[]
    let index=0
    async function worker(){
      while(index<data.jobs.length){
        const i=index++,job=data.jobs[i],p=prefix(i)
        const [id,v]=job.key.split('@')
        const touch=job.mode==='touch'
        const page=await bounded(browser.newPage({viewport:viewport(job.mode),hasTouch:touch,isMobile:touch,serviceWorkers:'block'}),
          performance.now()+30000,'E_CT_LOAD')
        const t={schema:data.source.schema,pin,session:job.session,job:hash(job),start:new Date().toISOString(),
          frames:[],draws:[],input:[],commands:[],dispatch:[],waits:[],errors:[]}
        page.on('pageerror',e=>t.errors.push(String(e)))
        const timer=setTimeout(()=>{t.errors.push('E_CT_WATCHDOG');void page.close().catch(()=>{})},90000)
        let png
        try{
          const name='/levels/'+id+'/'+v+'/level.json'
          await page.route('**'+name,route=>route.fulfill({json:{...read(levels+'/'+id+'/'+v+'/level.json'),seed:job.seed}}))
          await page.goto('http://127.0.0.1:'+server.address().port+'/?id='+id+'&v='+v)
          await page.waitForSelector('canvas[data-ready]',{timeout:8000})
          await execute(page,job,t)
          png=await page.screenshot({timeout:5000})
          validate(job,t,png)
          t.renderer=await page.evaluate(()=>{
            const gl=document.querySelector('canvas').getContext('webgl2')
            const ext=gl.getExtension('WEBGL_debug_renderer_info')
            return String(gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER))
          })
        }catch(e){
          t.errors.push(String(e.stack).slice(0,1000))
          await collect(page,t).catch(()=>{})
          png??=await page.screenshot({timeout:2000}).catch(()=>undefined)
          process.exitCode=1
        }finally{
          clearTimeout(timer)
          await bounded(page.close(),performance.now()+cleanupMs,'E_CT_CLOSE').catch(e=>{t.errors.push(String(e));process.exitCode=1})
        }
        t.end=new Date().toISOString()
        const raw=gzipSync(JSON.stringify(t),{level:2})
        save(p+'.json.gz',raw)
        if(png)save(p+'.png',png)
        results[i]={session:job.session,trace:sha(raw),png:png&&sha(png),errors:t.errors}
        console.log(i+1,job.key,job.group,job.mode,job.caseId,job.variant,t.tick,t.errors[0]??'OK')
      }
    }
    await worker()
    verify()
    stamp(path+'/index.json',{pin,results})
    console.log(sha(file(path+'/index.json')))
  }finally{
    server.close()
    if(browser)await bounded(browser.close(),performance.now()+cleanupMs,'E_CT_CLOSE')
  }
}
function report(){
  const data=verify(),index=read(path+'/index.json')
  equal(index.pin,pin)
  equal(index.results.length,data.jobs.length)
  const epochs=new Set(),raws=new Set(),rows=[]
  let first,renderer,priorEnd
  const failures=[]
  for(const [i,job] of data.jobs.entries()){
    const p=prefix(i)
    if(i%3===0)first=undefined
    try{
    const raw=file(p+'.json.gz'),png=file(p+'.png')
    const result={session:job.session,trace:sha(raw),png:sha(png),errors:[]}
    const t=JSON.parse(gunzipSync(raw))
    equal(t.pin,pin)
    ok(Date.parse(t.start)<=Date.parse(t.end)&&(!priorEnd||priorEnd<=Date.parse(t.start)),'E_CT_CONCURRENT')
    priorEnd=Date.parse(t.end)
    if(t.errors?.length)throw Error(t.errors[0])
    equal(result,index.results[i],p)
    renderer??=t.renderer
    ok(t.renderer&&t.renderer===renderer,'E_CT_RENDERER')
    validate(job,t,png)
    const timeline=hash([t.frames.map(f=>f.time),t.input.map(e=>e.receivedAt),t.draws.map(d=>d.startedAt)])
    ok(!epochs.has(t.initial.epoch)&&!raws.has(timeline),'E_CT_DUPLICATE '+p)
    epochs.add(t.initial.epoch)
    raws.add(timeline)
    const state=canonical(t)
    if(i%3===0)first=state
    else{
      ok(first,'E_CT_REFERENCE')
      if(hash(first)!==hash(state))compare(first,state,p)
    }
    rows.push({...job,proof:hash(result)})
    }catch(error){
      const detail=String(error).slice(0,1500)
      const code=detail.match(/\bE_[A-Z0-9_]{1,48}\b/)?.[0]??'E_CT_CHECK'
      failures.push({slot:i+1,session:job.session,code,detail})
      rows.push({...job,proof:hash([pin,job.session,index.results[i],detail]),result:'失败',code})
    }
  }
  if(failures.length){
    stamp(path+'/failures.json',failures)
    console.error(failures.length,failures[0])
    process.exitCode=1
  }
  const summary=ctSummary(data.source,pin,rows,data.contents)
  stamp(path+'/summary.json',summary)
  console.log(rows.length,sha(file(path+'/summary.json')))
}
if(command==='plan')plan()
else if(command==='run')await run()
else if(command==='report')report()
else throw Error('ct plan <build> <browser-version> [key] | ct run|report <directory> <pin>')
