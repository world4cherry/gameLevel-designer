// Operator-only integration probe for an already composed scratch project.
// node --import tsx tools/visual-views-probe.ts <unpacked kit> <id@revision>
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync,readdirSync} from 'node:fs'
import type {Server} from 'node:http'
import {resolve,join} from 'node:path'
import {chromium} from 'playwright'
import {auditVisualViews,visualBases} from './visual-views-audit'
import {captureLayout} from './framing-audit'
import {selection} from './author-capture'
import {measure,settings,subjects} from './author-quality'
import {verifyDelivery} from './production'
import {digest} from './intake-assets'

const [root,key]=process.argv.slice(2)
assert(root&&key,'expected <unpacked kit> <id@revision>')
const {id,v,nav}=selection(key)
const cwd=resolve(root),project=join(cwd,'projects',id),work=join(project,'selfcheck')
const runtime=join(cwd,'runtime'),levels=join(project,'data/levels')
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
const players=read(join(runtime,'kit.json')).players
for(const mode of ['dist','dist-test']){
  const assets=join(runtime,mode,'assets')
  const scripts=readdirSync(assets).filter(x=>x.endsWith('.js')).map(x=>readFileSync(join(assets,x),'utf8')).join('')
  for(const marker of ['captureVisual','visualViews','visual-overlay','E_VIEWS','visualSource','physics-overlay','observe:']){
    assert.equal(scripts.includes(marker),mode==='dist-test',mode+' '+marker)
  }
}
const doc=verifyDelivery(join(levels,id,v),{catalog:join(runtime,'catalog'),draft:true})
const {plan}=settings(project,key,doc)
const quality=measure(doc,plan,players),objectIds=subjects(quality,plan)
const before=new Set(readdirSync(work))
const run=spawnSync(process.execPath,['tools/level.mjs','views',key],{cwd,encoding:'utf8'})
if(run.error)throw run.error
assert.equal(run.status,0,run.stderr)
const result=JSON.parse(run.stdout)
const added=readdirSync(work).filter(id=>!before.has(id))
assert.equal(added.length,1)
const dir=join(work,added[0]),path=join(dir,'visual-views.json')
assert.equal(digest(readFileSync(path)),result.viewHash)
const manifest=auditVisualViews(dir,read(path),{key,hash:doc.info.hash,seed:doc.info.seed,
  kitHash:read(join(dir,'result.json')).kitHash,players,objectIds,scene:doc.level.scene,
  bases:visualBases(quality.objects,doc.level),...captureLayout(doc)})
assert.equal(manifest.views.length,result.views)
const modulePath='./serve.mjs'
const {preview,browserReady}=await import(modulePath)
const browser=await chromium.launch(process.env.WORKSHOP_BROWSER_PATH?
  {executablePath:process.env.WORKSHOP_BROWSER_PATH}:{channel:'msedge'})
try{
  for(const mode of ['dist','dist-test']){
    const server:Server=preview(join(runtime,mode),0,undefined,undefined,nav,levels)
    try{
      await browserReady(server)
      const address=server.address()
      assert(address&&typeof address!=='string')
      const page=await browser.newPage({serviceWorkers:'block'})
      const query=mode==='dist'?'&visualViews=1':''
      await page.goto('http://127.0.0.1:'+address.port+'/?id='+id+'&v='+v+'&nav=1'+query)
      await page.waitForSelector('canvas[data-ready]',{timeout:20000})
      const state=await page.evaluate(()=>({
        observe:'observe' in window,capture:'captureVisual' in window,
        overlay:!!document.querySelector('#visual-overlay')
      }))
      assert.deepEqual(state,{observe:mode==='dist-test',capture:false,overlay:false})
      await page.close()
    }finally{server.close()}
  }
}finally{await browser.close()}
console.log(JSON.stringify({key,attempt:added[0],models:doc.models.size,subjects:objectIds,views:result.views,
  browser:manifest.browser,viewHash:result.viewHash,states:manifest.states,angles:manifest.angles,
  releaseIsolated:true,normalObserverIsolated:true},null,2))
