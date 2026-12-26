import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium,type Browser,type Page} from 'playwright'
import {serverFor,type Choice,type Doc} from './author-capture'
import {captureLayout} from './framing-audit'
import {auditVisualViews,visualPlanForViews,type VisualExpected,type VisualManifest,type VisualView} from './visual-views-audit'

type Options=Pick<VisualExpected,'players'|'objectIds'|'angles'|'bases'> & {attempt:string}
type Group=ReturnType<typeof visualPlanForViews>['groups'][number]
type Frame=Pick<VisualView,'camera'|'tick'|'colliderCount'> & {raw?:string,overlay?:string}
const digest=(value:Buffer|string)=>createHash('sha256').update(value).digest('hex')

async function pose(page:Page,doc:Doc){
  const result=await page.evaluate(()=>{
    const {raw,seed,tick,frames,visuals,projection,orbit,detail,gesture,paused,presentation,framing,viewReady}=Reflect.get(window,'observe')(-2)
    return {raw,seed,tick,frames,visuals,projection,orbit,detail,gesture,paused,presentation,framing,viewReady}
  })
  if(result.raw.id!==doc.info.id||result.raw.revision!==doc.info.revision||result.seed!==doc.info.seed||
     result.tick!==0||result.frames.length!==1||result.frames[0].tick!==0||result.presentation.active||
     doc.level.scene.framing&&(!result.viewReady||result.framing?.profile!==doc.level.scene.framing.profile))
    throw Error('E_VIEWS 观测身份或状态不符')
  return digest(JSON.stringify(result))
}

function save(dir:string,file:string,data:Buffer){
  writeFileSync(join(dir,file),data,{flag:'wx'})
  return {file,bytes:data.length,sha256:digest(data)}
}

async function pair(page:Page,shot:Group['shots'][number],dir:string,n:number){
  const {objectId,view,viewport}=shot
  const observed:Frame=await page.evaluate(arg=>Reflect.get(window,'captureVisual')(arg),shot)
  const {tick,camera,colliderCount,raw,overlay}=observed
  const stem='view-'+n
  const png=(url:string)=>{
    if(!url.startsWith('data:image/png;base64,'))throw Error('E_VIEWS 缺少 PNG')
    return Buffer.from(url.slice('data:image/png;base64,'.length),'base64')
  }
  // Whole scenes include the player's CSS and HUD. Isolated subjects are
  // lossless canvas readbacks, with the overlay drawn onto the very same pixels.
  const a=save(dir,stem+'.png',objectId===null?await page.screenshot():png(raw!))
  if(objectId===null)await page.evaluate(()=>{document.getElementById('visual-overlay')!.hidden=false})
  const b=save(dir,stem+'-overlay.png',objectId===null?await page.screenshot():png(overlay!))
  return {objectId,view,viewport,tick,camera,colliderCount,image:a,overlay:b}
}

async function captureGroup(browser:Browser,url:string,group:Group,doc:Doc,attempt:string,
                            views:VisualView[],states:VisualManifest['states']){
  const {viewport,shots}=group
  const page=await browser.newPage({viewport,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(20000)
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(String(error)))
  page.on('response',r=>{if(!r.ok())errors.push(r.status()+' '+new URL(r.url()).pathname)})
  try{
    const path='/levels/'+doc.info.id+'/'+doc.info.revision+'/'
    const loaded=new Map<string,Promise<Buffer>>()
    page.on('response',r=>{
      const name=new URL(r.url()).pathname
      if(name.startsWith(path))loaded.set(name.slice(path.length),r.body())
    })
    await page.goto(url+'&visualViews=1')
    await page.waitForFunction(()=>typeof Reflect.get(window,'captureVisual')==='function'||!!document.querySelector('dialog[open]'))
    if(await page.locator('dialog[open]').count())throw Error('E_LOAD '+await page.innerText('dialog[open]'))
    for(const {name,runtime} of doc.resources.files){
      if(runtime&&!(await loaded.get(name))?.equals(doc.data.get(name)!))throw Error('E_CHANGED '+name)
    }
    await page.evaluate(async()=>{
      await document.fonts.ready
      // Freeze only CSS transitions on this static page. The heading's final
      // visibility still follows the actual player's close-view rule.
      document.querySelector('main')!.style.transition='none'
    })
    const before=await pose(page,doc)
    for(const shot of shots){
      try{
        views.push(await pair(page,shot,attempt,views.length+1))
        if(errors.length)throw Error(errors.join(', '))
      }catch(error){
        throw Error('E_VIEWS '+(shot.objectId??'scene')+' '+shot.view+' '+viewport.width+'x'+viewport.height+' '+error)
      }
    }
    await page.evaluate(()=>Reflect.get(window,'captureVisual')(null))
    const after=await pose(page,doc)
    states.push({viewport,before,after})
    if(before!==after)throw Error('E_VIEWS 采集前后状态不符')
  }finally{await page.close()}
}

export async function captureVisualViews(s:Choice,doc:Doc,{attempt,players,objectIds,angles,bases}:Options){
  const path=join(attempt,'visual-views.json')
  const identity={key:s.key,hash:doc.info.hash,seed:doc.info.seed,kitHash:process.env.KIT_HASH!,players,objectIds,bases,
    ...captureLayout(doc)}
  const expected={...identity,scene:doc.level.scene,angles}
  const manifest:VisualManifest={...identity,schemaVersion:1,browser:'',status:'已采集',angles:[],views:[],states:[]}
  let groups:Group[]=[]
  try{
    const plan=visualPlanForViews(expected)
    groups=plan.groups
    manifest.angles=plan.angles
    if(!identity.kitHash||s.id!==doc.info.id||s.revision!==doc.info.revision)throw Error('E_VIEWS 版本不符')
    const browser=await chromium.launch(process.env.WORKSHOP_BROWSER_PATH?
      {executablePath:process.env.WORKSHOP_BROWSER_PATH}:{channel:'msedge'})
    try{
      manifest.browser=browser.version()
      const {server,url}=await serverFor(s,'dist-test')
      try{
        for(const group of groups)await captureGroup(browser,url,group,doc,attempt,manifest.views,manifest.states)
      }finally{server.close()}
    }finally{await browser.close()}
    for(const [name,data] of doc.data){
      if(!readFileSync(join(s.dir,name)).equals(data))throw Error('E_CHANGED '+name)
    }
    auditVisualViews(attempt,manifest,expected)
  }catch(error){
    const remaining=groups.flatMap(group=>group.shots).slice(manifest.views.length)
    const failure={...manifest,status:'未验',error:String(error),remaining}
    writeFileSync(path,JSON.stringify(failure,null,2)+'\n',{flag:'wx'})
    throw error
  }
  writeFileSync(path,JSON.stringify(manifest,null,2)+'\n',{flag:'wx'})
  return manifest
}
