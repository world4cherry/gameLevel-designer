import type {Page} from 'playwright'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import type {verifyDelivery} from './production'
import {assistLayout} from './layout-assist'
import type {HandoffTask} from './handoff'

type Doc=ReturnType<typeof verifyDelivery>
export function sizes(plan:HandoffTask['plan']){
  return [plan.touch,plan.mouse,...plan.layouts]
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
    if(view.projection.width!==w||view.projection.height!==h||view.frames.length<32)return false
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
    const {frames,projection,visible,orbit,visuals,raw,seed,dt,tick}=Reflect.get(window,'observe')()
    const ui=Array.from(document.querySelectorAll<HTMLElement>('header button,header .brand,main h1, main p,footer #status,footer #track,footer a,.rail-controls button,dialog[open]')).flatMap(el=>{
      const {left,top,width,height}=el.getBoundingClientRect()
      return width&&height?[{control:el.matches('button,a'),label:el.getAttribute('aria-label')||el.innerText||el.id,left,top,width,height}]:[]
    })
    return {raw:{id:raw.id,revision:raw.revision},seed,dt,tick,frames:[frames[0],...frames.slice(-31)],projection,visible,orbit,visuals,ui,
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
