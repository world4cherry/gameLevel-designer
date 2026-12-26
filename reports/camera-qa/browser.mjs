// Local test host. Use the real built players and immutable sample assets.
// The only response substituted in a new-lens test is the Level JSON.
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {trial} from '../../workshop/experiments/lens-comparison/cases.mjs'

const workshop=fileURLToPath(new URL('../../workshop/',import.meta.url))
const {chromium}=createRequire(join(workshop,'package.json'))('playwright')
export const sizes=[[1280,720],[390,844],[360,800],[430,932]]
export const hash=x=>createHash('sha256').update(x).digest('hex')
export const sample=(id,which='level')=>JSON.parse(readFileSync(resolve(workshop,'../production/levels',id,'6',which+'.json')))
export const store=(dir,name,value)=>writeFileSync(join(dir,name),JSON.stringify(value),{flag:'wx'})
export function point({matrix:m,left,top,width,height},[x,y,z]){
  const v=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12],w=v(3)
  assert(w>0&&Math.abs(v(2))<=w,'goal outside depth')
  return [left+(1+v(0)/w)*width/2,top+(1-v(1)/w)*height/2]
}
export async function run(folder,execute,work=workshop){
  assert(folder)
  const dir=resolve(folder)
  mkdirSync(dir)
  const servers=new Map()
  const browser=await chromium.launch({channel:'msedge'})
  const info={start:new Date().toISOString(),browser:browser.version(),cases:[],errors:[]}
  const open=async({id,code,width,height,touch=false,dpr=1,build='dist-test',file,fit='same',visual=false,seed})=>{
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr,
      serviceWorkers:'block',isMobile:touch,hasTouch:touch,offline:!!file,reducedMotion:'reduce'})
    page.setDefaultTimeout(13500)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(!r.ok())errors.push(r.status()+' '+r.url())})
    page.on('request',r=>{if(file&&/^https?:/.test(r.url()))errors.push('external '+r.url())})
    const query='?id='+id+'&v=6'+(visual?'&visualViews=1':'')
    if(file){
      await page.goto(pathToFileURL(file).href+query+'&cam='+code+'&fit='+fit)
    }else{
      const key=JSON.stringify([build,seed===undefined?null:id])
      if(!servers.has(key)){
        const nav=seed===undefined?undefined:{schemaVersion:1,entries:sample(id,'art').navigation,defaultKey:'L01@6'}
        const server=preview(resolve(work,build),0,undefined,undefined,nav,resolve(work,'../production/levels'))
        servers.set(key,server)
        await browserReady(server)
      }
      const base='http://127.0.0.1:'+servers.get(key).address().port
      if(code!=='legacy'){
        const level=trial(sample(id),code)
        if(seed!==undefined)level.seed=seed
        await page.route(base+'/levels/'+id+'/6/level.json',route=>route.fulfill({json:level}))
      }
      await page.goto(base+'/'+query)
    }
    await page.waitForFunction(vis=>document.querySelector('dialog[open]')||
      (vis?window.captureVisual:document.querySelector('canvas[data-ready]')),visual)
    if(await page.locator('dialog[open]').count())throw Error(await page.innerText('dialog[open]'))
    await page.evaluate(()=>document.fonts.ready)
    assert.deepEqual(errors,[])
    return {page,errors}
  }
  try{
    await execute({browser,dir,info,open})
  }catch(e){
    info.errors.push(e.stack)
    throw e
  }finally{
    info.end=new Date().toISOString()
    store(dir,'results.json',info)
    await browser.close()
    for(const server of servers.values())server.close()
  }
}
