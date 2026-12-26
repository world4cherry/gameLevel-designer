// Internal QA only. Use an extracted, verified author kit and its composed
// rail projects. This does not evaluate solutions or mark a design as signed.
import {chromium} from 'playwright'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {preview,browserReady} from '../tools/serve.mjs'

const args=process.argv.slice(2)
const held=args[0]==='--short-tap'
const fast=held||args[0]==='--immediate'
const [kit,archive,out,...keys]=fast?args.slice(1):args
assert(kit&&out&&keys.length&&keys.every(k=>/^[A-Za-z0-9][\w.-]{0,95}@[1-9]\d*$/.test(k)))
mkdirSync(out)
const digest=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const run={kit:digest(join(kit,'CONTENTS.sha256')),archived:archive!=='-',resetDelayMs:fast?0:600,contactMs:held?85:null,cases:[]}
const save=()=>writeFileSync(join(out,'run.json'),JSON.stringify(run,null,2))
const browser=await chromium.launch({channel:'msedge'})
run.browser=browser.version()

// Synchronous, cancelled DOM probes on a disposable observation page. Keep
// occluders. Never count an object behind another hit or under a UI control.
function sample(ids){
  const canvas=document.querySelector('canvas')
  const initial=window.observe(-2)
  const locations=new Map()
  const control=Array.from(document.querySelectorAll('button,nav a')).filter(e=>e.checkVisibility()).map(e=>{
    const {x,y,width,height}=e.getBoundingClientRect()
    return {id:e.id||e.textContent,x,y,width,height}
  })
  const offsets=[0,-6,6,-12,12,-18,18,-22,22,-28,28,-36,36]
  const groups=ids.map(id=>{
    const [x,y]=initial.screen[id]
    const points=[]
    for(const dx of offsets)for(const dy of offsets){
      const a=Math.round(x)+dx,b=Math.round(y)+dy,key=a+','+b
      points.push({dx,dy,key})
      if(locations.has(key))continue
      const p={x:a,y:b}
      locations.set(key,p)
      if(a<0||b<0||a>=innerWidth||b>=innerHeight){p.skip='outside';continue}
      if(document.elementFromPoint(a,b)!==canvas){p.skip='ui';continue}
      const init={clientX:a,clientY:b,pointerType:'touch',isPrimary:true,button:0,pointerId:99999}
      canvas.dispatchEvent(new PointerEvent('pointerdown',init))
      canvas.dispatchEvent(new PointerEvent('pointercancel',init))
    }
    return {id,x,y,points}
  })
  const after=window.observe(-1,0,initial.raw.received)
  if(after.tick!==initial.tick)throw Error('probe span')
  for(const event of after.input)if(event.type==='pointerdown'){
    const p=locations.get(event.x+','+event.y)
    p.hit=event.hitId
    p.drag=event.gesture==='drag'
    p.front=event.ray?.hits[0]?.id??null
  }
  if([...locations.values()].some(p=>!p.skip&&p.hit===undefined))throw Error('missing ray samples')
  const objects=groups.map(({id,x,y,points})=>{
    const at=p=>locations.get(p.key)
    const hits=points.filter(p=>at(p).drag&&at(p).hit===id&&at(p).front===id)
    // A sparse, centred footprint is a prompt for human review, not proof
    // of a continuous 44px square, or of the absence of other legal grips.
    const footprint=points.filter(p=>Math.hypot(p.dx,p.dy)<=22)
    const centre=at(points[0])
    return {id,x,y,centre,hits:hits.length,probe44:footprint.every(p=>hits.includes(p)),
      nearest:hits.length?at(hits.sort((a,b)=>Math.hypot(a.dx,a.dy)-Math.hypot(b.dx,b.dy))[0]):null,
      edge:Math.min(x,y,innerWidth-x,innerHeight-y)<22,
      missing:points.filter(p=>!hits.includes(p)).map(p=>[p.dx,p.dy,at(p).skip??at(p).hit])}
  })
  return {tick:initial.tick,orbit:initial.orbit,control,objects,rays:locations.size}
}

async function native(page,row){
  const state=()=>page.evaluate(()=>{const z=window.observe(-2)
    return {orbit:z.orbit,input:z.input.at(-1),tick:z.tick,gesture:z.gesture,projection:z.projection}})
  const cdp=await page.context().newCDPSession(page)
  const send=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,
    touchPoints:points.map(([x,y],i)=>({id:i+1,x,y}))})
  const drag=row.surface.objects.find(o=>o.nearest)
  assert(drag,'review missing all grips')
  await page.reload()
  await page.waitForSelector('canvas[data-ready]')
  await page.waitForTimeout(350)
  const {x,y}=drag.nearest
  await send('touchStart',[x,y])
  row.down=await state()
  assert.equal(row.down.input?.hitId,drag.id)
  await send('touchCancel')
  const a=[18,240],b=[168,240]
  await send('touchStart',a)
  await send('touchMove',[72,270])
  await send('touchEnd')
  row.rotated=await state()
  assert.notEqual(row.rotated.orbit.yaw,row.surface.orbit.yaw)
  await send('touchStart',a)
  await send('touchStart',a,b)
  await send('touchMove',a,[214,240])
  await send('touchEnd')
  row.pinch=await state()
  assert(row.pinch.orbit.zoom>row.rotated.orbit.zoom)
  await page.setViewportSize({width:844,height:390})
  await page.waitForFunction(()=>window.observe(-2).projection.width===844)
  row.landscape=await state()
  assert.deepEqual(row.landscape.orbit,row.pinch.orbit)
  await page.screenshot({path:join(out,row.key+'-landscape.png')})
  await page.setViewportSize({width:390,height:844})
  await page.waitForFunction(()=>window.observe(-2).projection.width===390)
  assert.deepEqual((await state()).orbit,row.pinch.orbit)
  // Capture the first painted portrait frame before issuing a native tap.
  await page.screenshot({path:join(out,row.key+'-portrait.png')})
  row.beforeReset=await page.locator('#reset').boundingBox()
  await page.evaluate(()=>{
    window.resetEvents=[]
    for(const name of ['pointerdown','pointerup','pointercancel','touchstart','touchend','touchcancel','click'])document.addEventListener(name,e=>{
      window.resetEvents.push([name,e.target.id,e.clientX,e.clientY,performance.now()])
    },true)
  })
  // Allow the OS pinch and orientation sequence to finish before the next gesture.
  row.reloads=0
  const track=r=>{if(new URL(r.url()).pathname.endsWith('/level.json'))row.reloads++}
  page.on('request',track)
  row.gapStart=await page.evaluate(()=>performance.now())
  if(!fast)await page.waitForTimeout(600)
  if(held){
    const box=row.beforeReset
    await send('touchStart',[box.x+box.width/2,box.y+box.height/2])
    await page.waitForTimeout(85)
    await send('touchEnd')
  }else await page.locator('#reset').tap()
  await page.waitForFunction(()=>window.observe?.(-2)?.orbit?.yaw===0&&document.querySelector('canvas[data-ready]'))
  await page.waitForTimeout(380)
  page.off('request',track)
  row.dispatch=await page.evaluate(()=>window.resetEvents)
  assert.equal(row.reloads,1)
  assert.equal(row.dispatch.filter(([name,id])=>name==='click'&&id==='reset').length,1)
  row.reset=await state()
  assert.deepEqual(row.reset.orbit,row.surface.orbit)
  if(fast)return
  const hidden=row.surface.objects.filter(o=>o.centre.hit!==o.id).map(o=>o.id)
  row.alternatives=[]
  if(!hidden.length)return
  // Keep the real roof and inspect both directions, even when the first
  // view already exposes a contact. The gesture starts on open background.
  for(const direction of [1,-1]){
    await page.reload()
    await page.waitForSelector('canvas[data-ready]')
    await page.waitForTimeout(350)
    const start=direction===1?26:364
    await send('touchStart',[start,245])
    for(let k=1;k<=8;k++)await send('touchMove',[start+direction*31*k,245-15*k])
    await send('touchEnd')
    await page.waitForTimeout(250)
    await page.screenshot({path:join(out,row.key+'-side'+direction+'.png')})
    const surface=await page.evaluate(sample,hidden)
    assert(Math.abs(surface.orbit.yaw)>60)
    row.alternatives.push(surface)
  }
}

try{
  for(const key of keys){
    const [id,v]=key.split('@'),revision=Number(v)
    const levels=resolve(archive==='-'?kit:archive,'projects',id,'data/levels')
    const base=join(levels,id,v)
    if(archive!=='-'){
      for(const file of ['level.json','layout.json']){
        assert.equal(digest(join(base,file)),digest(join(kit,'projects',id,'data/levels',id,v,file)))
      }
    }
    for(const model of JSON.parse(readFileSync(join(base,'art.json'),'utf8')).assets){
      assert.match(model.sha256,/^[a-f0-9]{64}$/)
      assert.equal(digest(resolve(levels,'../models',model.sha256+'.glb')),model.sha256)
    }
    const level=JSON.parse(readFileSync(join(base,'level.json'),'utf8'))
    const ids=level.objects.filter(o=>o.behaviors?.some(b=>b.type==='drag'&&b.rail)).map(o=>o.id)
    assert(ids.length&&level.scene.orbit&&level.id===id&&level.revision===revision)
    const nav={schemaVersion:1,defaultKey:key,entries:[{id,revision,label:id}]}
    const server=preview(resolve(kit,'runtime/dist-test'),0,undefined,undefined,nav,levels)
    await browserReady(server)
    try{
      for(const [width,height] of [[1280,720],[390,844],[360,800],[430,932]]){
        if(fast&&width!==390)continue
        const page=await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'})
        const row={key,width,height,source:digest(join(base,'level.json')),art:digest(join(base,'art.json')),errors:[]}
        run.cases.push(row)
        page.setDefaultTimeout(18000)
        page.on('pageerror',e=>row.errors.push(e.message))
        page.on('response',r=>{if(r.status()>=400)row.errors.push([r.status(),new URL(r.url()).pathname])})
        try{
          await page.goto('http://127.0.0.1:'+server.address().port+'/')
          await page.waitForSelector('canvas[data-ready]')
          await page.waitForTimeout(350)
          assert.equal(await page.locator('#view-reset').count(),0)
          await page.screenshot({path:join(out,key+'-'+width+'.png')})
          row.surface=await page.evaluate(sample,ids)
          if(width===390)await native(page,row)
          assert.deepEqual(row.errors,[])
          console.log(key,width,'centred 44px to review',row.surface.objects.filter(o=>!o.probe44).length)
        }catch(e){
          row.failure=e.stack
          row.debug=await page.evaluate(()=>({events:window.resetEvents,ready:!!document.querySelector('canvas[data-ready]'),
            text:document.body.innerText,orbit:window.observe?.(-2)?.orbit,view:window.observe?.(-2)?.projection?.width})).catch(()=>null)
          await page.screenshot({path:join(out,key+'-'+width+'-failure.png')}).catch(()=>{})
          console.error(key,width,e.message.slice(0,150))
          process.exitCode=1
        }finally{save();await page.close()}
      }
    }finally{server.close()}
  }
}finally{save();await browser.close()}
