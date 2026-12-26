// Both the controlled operator and standalone author capture the same player
// bytes and observations. Selection policy and provenance stay at the call site.
import {type Server} from 'node:http'
import {readFileSync,statfsSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {deliveryUsage,type verifyDelivery,type DeliveryBudget} from './production'
import {auditCatalog} from './intake-assets'
import {inspectView} from './kit-inspection'

const kit=fileURLToPath(new URL('../',import.meta.url))
const save=(file:string,value:unknown)=>writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const attempt=process.env.ATTEMPT!
const launch=()=>chromium.launch(process.env.WORKSHOP_BROWSER_PATH?
  {executablePath:process.env.WORKSHOP_BROWSER_PATH}:{channel:'msedge'})
export type Doc=ReturnType<typeof verifyDelivery>

export function selection(key:string){
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}@[1-9][0-9]{0,9}$/.test(key))
    throw Error('E_ARGS /selection expected id@revision, got '+key)
  const [id,v]=key.split('@')
  const revision=Number(v),dir=resolve('data/levels',id,v)
  const nav={schemaVersion:1,defaultKey:key,entries:[{id,revision,label:id}]}
  return {key,id,v,revision,dir,nav}
}
export type Choice=ReturnType<typeof selection>
export async function serverFor(s:Choice,build:string){
  const modulePath='./serve.mjs'
  const {preview,browserReady}=await import(modulePath)
  const server:Server=preview(join(kit,build),0,undefined,undefined,s.nav)
  await browserReady(server)
  const address=server.address()
  if(!address||typeof address==='string')throw Error('E_SERVER no preview port')
  const base='http://127.0.0.1:'+address.port
  const url=base+'/?id='+s.id+'&v='+s.v+'&nav=1'
  return {server,base,url,browserReady}
}

export async function preflight(staticOnly:boolean,catalog:string,installationBytes:number,
  budget:DeliveryBudget,players:Record<string,string>){
  if(Number(process.versions.node.split('.')[0])<24)throw Error('E_NODE requires Node 24')
  const disk=statfsSync('.'),available=disk.bavail*disk.bsize
  if(available<=0)throw Error('E_DISK available='+available+' free space before recording evidence')
  const usage=deliveryUsage([],installationBytes,budget)
  const audit=auditCatalog(catalog)
  let browserVersion='未启动'
  if(!staticOnly){
    const browser=await launch()
    browserVersion=browser.version()
    await browser.close()
  }
  return {kitHash:process.env.KIT_HASH,usage,audit,available,browserVersion,players}
}

// Omitting the inspection plan preserves the original single-view operator preview.
export async function captureViews(s:Choice,doc:Doc,verify:(s:Choice,draft?:boolean)=>Doc,
  plan?:{touch:string,viewports:string[]}){
  const browser=await launch()
  const prefix='/levels/'+s.id+'/'+s.v+'/'
  const evidence:object[]=[]
  let screenshot:Buffer|undefined
  try{
    for(const build of ['dist','dist-test']){
      const release=build==='dist'
      const {server,base,url}=await serverFor(s,build)
      try{
        const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'})
        page.setDefaultTimeout(15000)
        const errors:string[]=[],requests:string[]=[]
        page.on('pageerror',e=>errors.push(String(e)))
        page.on('response',r=>{
          requests.push(new URL(r.url()).pathname)
          if(!r.ok())errors.push(r.status()+' '+r.url())
        })
        const note={build,url,requests,errors}
        evidence.push(note)
        const expected=new Map<string,Buffer>([['/',readFileSync(join(kit,build,'index.html'))],
          ['/navigation.json',Buffer.from(JSON.stringify(s.nav))]])
        for(const {name,runtime} of doc.resources.files)if(runtime)expected.set(prefix+name,doc.data.get(name)!)
        for(const [name,bytes] of doc.models)expected.set('/models/'+name,bytes)
        for(const [path,b] of expected){
          const response=await fetch(base+path)
          if(!response.ok||!Buffer.from(await response.arrayBuffer()).equals(b))throw Error('E_HTTP '+path)
        }
        for(const path of ['solution.json','acceptance.json','layout.json','resources.json','preview.webp'])
          if((await fetch(base+prefix+path)).status!==404)throw Error('E_EXPOSURE '+path)
        await page.goto(url+(release?'':'&colliders=1'))
        await page.waitForSelector('canvas[data-ready],dialog[open]')
        if(await page.locator('dialog[open]').count())throw Error('E_LOAD '+await page.innerText('body'))
        await page.evaluate(async()=>{
          await document.fonts.ready
          const c=document.createElement('canvas').getContext('2d')!
          c.font='24px sans-serif'
          // Keep the browser callback self-contained when this tool runs via tsx.
          const [first,second]=['游','戏'].map(text=>{
            c.clearRect(0,0,60,60)
            c.fillText(text,4,32)
            return c.canvas.toDataURL()
          })
          if(first===second)throw Error('E_FONT 中文字体缺失，请配置本地中文字体')
        })
        await page.waitForTimeout(1200)
        for(const path of expected.keys())if(!requests.includes(path))throw Error('E_REQUEST '+path+' not loaded by '+build)
        if(release){
          if(await page.evaluate(()=>typeof Reflect.get(window,'observe'))!=='undefined')throw Error('E_RELEASE observe')
          const cdp=await page.context().newCDPSession(page)
          screenshot=Buffer.from((await cdp.send('Page.captureScreenshot',{format:'webp',quality:94})).data,'base64')
          writeFileSync(join(attempt,'release.webp'),screenshot,{flag:'wx'})
          if(plan)for(const size of plan.viewports)await inspectView(page,attempt,doc,size,true)
        }else if(plan){
          for(const size of plan.viewports){
            const view=await inspectView(page,attempt,doc,size,false)
            if(size===plan.touch&&view){
              save(join(attempt,'colliders.json'),view.state)
              writeFileSync(join(attempt,'colliders.png'),view.image,{flag:'wx'})
            }
          }
        }else{
          const state=await page.evaluate(()=>{
            const observed=Reflect.get(window,'observe')()
            return {initial:observed.frames[0],current:observed.frames.at(-1),projection:observed.projection}
          })
          if(!state.initial?.objects?.length)throw Error('E_TRACE /frames/0/objects')
          save(join(attempt,'colliders.json'),state)
          await page.getByRole('button',{name:'显示碰撞'}).click()
          await page.waitForSelector('#physics-overlay:visible')
          await page.screenshot({path:join(attempt,'colliders.png')})
        }
        await page.close()
        if(errors.length)throw Error('E_BROWSER '+errors.join(', '))
      }finally{server.close()}
    }
  }finally{save(join(attempt,'requests.json'),evidence);await browser.close()}
  if(!screenshot||verify(s,true).info.hash!==doc.info.hash)throw Error('E_CHANGED /draft retry in a fresh revision')
  writeFileSync(join(s.dir,'preview.webp'),screenshot,{flag:'wx'})
  save(join(s.dir,'resources.json'),verify(s,true).resources)
  return verify(s)
}
