import type {Page} from 'playwright'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import type {verifyDelivery} from './production'
import {assistLayout} from './layout-assist'
import {collectionLayout,matchesLens,referenceLens,samePose} from './framing-audit'
import {digest} from './intake-assets'
import type {HandoffTask} from './handoff'

type Doc=ReturnType<typeof verifyDelivery>
export function sizes(plan:HandoffTask['plan']){
  return [plan.touch,plan.mouse,...plan.layouts]
}

export const authorPlan={mouse:'1280x720',touch:'390x844',layouts:['360x800','430x932']} as const
export const authorSizes=[authorPlan.touch,authorPlan.mouse,...authorPlan.layouts]
type Cover={hash:string,kitHash:string,attempt:string,captures?:string}
type ReadCover=(name:string)=>Buffer|undefined
const staleCapture='E_STALE /capture 图片或检查记录与本次封面不符，请重新运行 cover'

// The first check must compare with what cover produced, not establish its
// own baseline. Bind names as well as bytes so roles and sizes cannot trade
// places. Older levels have no framing proof and retain their original marker.
export function readAuthorCover(doc:Doc,cover:Cover,get:ReadCover,audience:'internal'|'author'='internal'){
  const framed=!!doc.level.scene.framing
  const files:[string,string][]=[]
  function read(name:string){
    const bytes=get(name)
    if(!bytes?.length)throw Error('E_STALE /capture/'+name+' 请重新采集')
    if(framed)files.push([name,digest(bytes)])
    return bytes
  }
  if(!read('release.webp').equals(doc.data.get('preview.webp')!))throw Error('E_STALE /capture/release.webp')
  let touchOverlay:Buffer|undefined
  const records=authorSizes.map(size=>{
    const layout=read('layout-'+size+'.png'),overlay=read('overlay-'+size+'.png')
    if(size===authorPlan.touch)touchOverlay=overlay
    if(framed&&(layout.equals(overlay)||[layout,overlay].some(b=>
      b.length<24||b.toString('hex',0,8)!=='89504e470d0a1a0a'||b.readUInt32BE(16)+'x'+b.readUInt32BE(20)!==size)))
      throw Error('E_STALE /capture/'+size+' 请重新采集原图和叠图')
    const record=JSON.parse(read('inspection-'+size+'.json').toString('utf8').replace(/^\uFEFF/,''))
    auditInspection(doc,size,record,audience)
    return record
  })
  const observation=records[0].observation
  if(framed){
    // The short names are opened directly by authors. Validate them before
    // the first proposal can establish a baseline from the capture folder.
    const image=read('colliders.png'),state=read('colliders.json')
    read('requests.json')
    const {frames,projection}=observation
    let actual:unknown
    try{actual=JSON.parse(state.toString('utf8'))}catch{throw Error(staleCapture)}
    if(!touchOverlay?.equals(image)||!same(actual,{initial:frames[0],current:frames.at(-1),projection}))
      throw Error(staleCapture)
  }
  const captures=framed?digest(JSON.stringify([cover.kitHash,cover.hash,cover.attempt,files])):undefined
  return {captures,observation}
}

export function auditAuthorCover(doc:Doc,cover:Cover,get:ReadCover,audience:'internal'|'author'='internal'){
  const {captures,observation}=readAuthorCover(doc,cover,get,audience)
  if(doc.level.scene.framing&&cover.captures!==captures)
    throw Error(staleCapture)
  return observation
}

// Re-open each viewport from its initial camera. Neither previous resizes nor
// elapsed time in another view should decide which state is photographed.
export async function inspectView(page:Page,dir:string,doc:Doc,size:string,release:boolean){
  const [width,height]=size.split('x').map(Number)
  const current=page.viewportSize()
  if(current?.width!==width||current?.height!==height){
    await page.setViewportSize({width,height})
    await page.reload()
    await page.waitForSelector('canvas[data-ready]')
    await page.evaluate(()=>document.fonts.ready.then(()=>true))
  }
  if(release){
    // Avoid photographing an early falling frame on reload. Equal pixels
    // improve the pairing only. Physical stability comes from the trace.
    let image=await page.screenshot(),unchanged=0
    for(let i=0;i<12&&unchanged<3;i++){
      await page.waitForTimeout(100)
      const next=await page.screenshot()
      unchanged=next.equals(image)?unchanged+1:0
      image=next
    }
    writeFileSync(join(dir,'layout-'+size+'.png'),image,{flag:'wx'})
    return
  }
  await page.waitForFunction(([w,h])=>{
    const view=Reflect.get(window,'observe')()
    if(view.projection.width!==w||view.projection.height!==h||view.frames.length<32||view.viewReady===false)return false
    // Bound sampling for moving levels. The report separately verifies the
    // stability window and never treats this time bound as a pass.
    const first=view.frames.at(-31)
    return view.tick*view.dt>=3||view.frames.slice(-31).every((f:any)=>f.objects.every((v:any,i:number)=>{
      const ref=first.objects[i]
      return Math.hypot(...v.velocity)<=.05&&Math.hypot(...v.angularVelocity)<=.1&&
        Math.hypot(...v.position.map((x:number,j:number)=>x-ref.position[j]))<=.005&&
        Math.abs(v.orientation.reduce((s:number,x:number,j:number)=>s+x*ref.orientation[j],0))>=Math.cos(.005)
    }))
  },[width,height])
  const observation=await page.evaluate(()=>{
    const {frames,projection,visible,orbit,visuals,raw,seed,dt,tick,framing,viewReady}=Reflect.get(window,'observe')()
    const ui=Array.from(document.querySelectorAll<HTMLElement>('header button,header .brand,main h1, main p,footer #status,footer #track,footer a,.rail-controls button,dialog[open]')).flatMap(el=>{
      const {left,top,width,height}=el.getBoundingClientRect()
      return width&&height?[{control:el.matches('button,a'),label:el.getAttribute('aria-label')||el.innerText||el.id,left,top,width,height}]:[]
    })
    return {raw:{id:raw.id,revision:raw.revision},seed,dt,tick,frames:[frames[0],...frames.slice(-31)],projection,visible,orbit,visuals,ui,
      ...(framing?{framing,viewReady}:{}),
      viewport:{width:innerWidth,height:innerHeight}}
  })
  const report=assistLayout(doc,undefined,observation)
  await page.getByRole('button',{name:'显示碰撞'}).click()
  await page.waitForSelector('#physics-overlay:visible')
  const image=await page.screenshot({path:join(dir,'overlay-'+size+'.png')})
  writeFileSync(join(dir,'inspection-'+size+'.json'),JSON.stringify({observation,report})+'\n',{flag:'wx'})
  return {image,state:{initial:observation.frames[0],current:observation.frames.at(-1),projection:observation.projection}}
}

export function auditInspection(doc:Doc,size:string,record:any,audience:'internal'|'author'='internal'){
  const o=record?.observation,p=o?.projection
  const ids=doc.level.objects.map(i=>i.id)
  if(!doc.level.objects.some(i=>i.physics.type==='fixed'))ids.push('$base')
  ids.sort()
  const [width,height]=size.split('x').map(Number)
  if(doc.level.scene.framing){
    const reference=referenceLens(doc.level.scene,{width,height},collectionLayout(doc))
    const f=o?.framing
    if(o?.viewReady!==true||!samePose(o?.orbit,reference.initial)||!matchesLens(p?.matrix,reference.matrix)||
      f?.profile!==doc.level.scene.framing.profile||f.uniform!==false||f.displayFactor!==1||f.tick!==o.tick||
      f.near!==reference.near||f.far!==reference.far||f.zoom!==(reference.initial?.zoom??1)||
      !Number.isSafeInteger(f.generation)||f.generation<1||!Number.isSafeInteger(f.draw)||f.draw<1||
      f.pixelRatio!==1||!same(f.viewport,{width,height,left:0,top:0})||
      !same(f.safe,reference.safe)||!same(f.insets,reference.insets)||
      !matchesLens([f.scale,f.radius],[reference.scale,reference.radius])||
      !matchesLens(f.eye,reference.position)||!matchesLens(f.matrix,reference.matrix)||!inverseOf(f.inverse,p.matrix))
      throw Error('E_LAYOUT /inspection/'+size+'/projection 初始镜头不匹配，请重新采集')
  }
  if(!same(o?.viewport,{width,height})||p?.width!==width||p.height!==height||p.left!==0||p.top!==0||
    !Array.isArray(p.matrix)||p.matrix.length!==16||!p.matrix.every(Number.isFinite)||
    !Array.isArray(o.ui)||!o.ui.length||!Array.isArray(o.frames)||o.frames.length!==32||
    o.raw?.id!==doc.level.id||o.raw?.revision!==doc.level.revision||o.seed!==doc.level.seed||
    o.dt!==1/60||o.frames[31].tick!==o.tick||o.frames[0].tick!==0||!o.frames.every((f:any,i:number)=>
      Number.isSafeInteger(f.tick)&&(i===0||i===1&&f.tick>0||i>1&&f.tick===o.frames[i-1].tick+1)&&
      same(f.objects.map((v:any)=>v.id).sort(),ids))||
    !same(record.report,JSON.parse(JSON.stringify(assistLayout(doc,undefined,o,audience)))))
    throw Error('E_LAYOUT /inspection/'+size+' 请重新采集场景与碰撞对照')
}

function inverseOf(inverse:number[],matrix:number[]){
  if(!Array.isArray(inverse)||inverse.length!==16||!inverse.every(Number.isFinite))return false
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    let product=0
    for(let k=0;k<4;k++)product+=matrix[i+4*k]*inverse[k+4*j]
    if(!Number.isFinite(product)||Math.abs(product-(i===j?1:0))>1e-6)return false
  }
  return true
}
