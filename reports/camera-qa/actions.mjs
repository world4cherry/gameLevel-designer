import {point,sample} from './browser.mjs'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {writeFileSync} from 'node:fs'

export const state=page=>page.evaluate(()=>{
  const z=window.observe(-2)
  const status=document.querySelector('#status').textContent
  const {projection,orbit,grab,framing,viewReady,readyAt,gesture,visible,screen,tick,resources,raw,guide}=z
  return {projection,orbit,grab,framing,viewReady,readyAt,gesture,visible,screen,tick,resources,
    raw:raw.id,guide,status,paused:z.paused,last:z.input.at(-1),show:z.presentation.active,
    pos:Object.fromEntries(Object.entries(z.visuals).map(([k,v])=>[k,v.position]))}
})
export async function trace(page,file){
  // Only post-run reads. Keep original input evidence and per-draw positions.
  const bytes=await page.evaluate(()=>{
    const {raw,input,frames,draws,presentation,readyAt,pauses}=window.observe()
    return JSON.stringify({raw,input,frames:frames.map(({time,tick,objects,events,inZone})=>
      [time,tick,objects.map(o=>[o.id,o.position,o.rotation,o.alive,o.dragging,o.locked]),events,inZone]),
      draws:draws.map(({seq,tick,time,screen,visible,status,eliminated})=>({seq,tick,time,screen,visible,status,eliminated})),
      presentation,readyAt,pauses})
  })
  writeFileSync(file,gzipSync(bytes),{flag:'wx'})
}
export async function controls(page,touch,inputs){
  const cdp=await page.context().newCDPSession(page)
  const send=async(type,points)=>{
    inputs.push({type,points})
    await cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1}))})
  }
  const event=async(type,xy)=>{
    if(xy){
      const {width,height}=page.viewportSize()
      assert(xy[0]>0&&xy[0]<width&&xy[1]>0&&xy[1]<height,'offscreen '+xy)
    }
    if(touch)return send(({down:'Start',move:'Move',up:'End',cancel:'Cancel'})[type],xy?[xy]:[])
    inputs.push({type,xy})
    if(type==='down'){await page.mouse.move(...xy);await page.mouse.down()}
    if(type==='move')await page.mouse.move(...xy)
    if(type==='up')await page.mouse.up()
  }
  const tap=async xy=>{
    inputs.push({type:'tap',xy})
    if(touch)await page.touchscreen.tap(...xy)
    else await page.mouse.click(...xy)
  }
  const button=selector=>touch?page.locator(selector).tap():page.locator(selector).click()
  const swipe=async(a,b,n,ms)=>{
    for(let i=1;i<=n;i++){
      await event('move',a.map((v,k)=>v+(b[k]-v)*i/n))
      if(ms)await page.waitForTimeout(ms/n)
    }
  }
  const reset=async(selector='#reset')=>{
    const before=await state(page)
    await button(selector)
    await page.waitForFunction(t=>window.observe?.(-2)?.readyAt>t&&document.querySelector('canvas[data-ready]'),before.readyAt)
    await page.waitForTimeout(180)
  }
  return {event,tap,swipe,button,reset,send}
}

export async function perform(page,{id,touch,steps,actions,inputs},control){
  const {event,tap,swipe}=control
  let start,anchor,at,previous,target
  const objects=sample(id).objects
  for(const step of steps){
    if(step.type==='wait'){await page.waitForTimeout(step.durationMs);continue}
    if(step.type==='click'){
      // Current rendered target, without future trajectory extrapolation.
      const v=await page.evaluate(()=>{
        const z=window.observe(-3,-1)
        return {tick:z.tick,screen:z.screen,visible:z.visible}
      })
      if(step.target)assert(v.visible[step.target],step.target+' not visible')
      const xy=step.repeat?previous:step.world?point((await state(page)).projection,step.world):v.screen[step.target]
      await tap(xy)
      const down=await page.evaluate(()=>window.observe(-3,-1))
      const after=await state(page)
      actions.push({step,v,xy,down:down.input,after})
      if(step.target){
        const hit=await page.evaluate(()=>window.observe(-1,-1).input.filter(s=>s.type==='pointerdown').at(-1)?.hitId)
        assert.equal(hit,step.target)
      }
      previous=xy
      continue
    }
    if(step.type==='down'){
      start=await state(page)
      target=step.target
      assert(start.viewReady&&start.visible[target],target+' center not reachable')
      at=start.screen[target]
      if(target.startsWith('pen-')){
        // Test an off-centre grasp along the crayon shaft, not a screen-space fudge.
        const radians=objects.find(o=>o.id===target).rotation[2]*Math.PI/180
        const [x,y,z]=start.pos[target]
        at=point(start.projection,[x-.22*Math.sin(radians),y,z+.22*Math.cos(radians)])
      }
      await event('down',at)
      if(step.durationMs)await page.waitForTimeout(step.durationMs)
      if(!step.durationMs)await page.waitForTimeout(38)
      const down=await state(page)
      actions.push({step,at,start,down})
      assert.equal(down.last?.hitId,target,'initial pickup '+target)
      assert.equal(down.grab?.id,target,'anchor '+target)
      assert.equal(down.last.pointerType,touch?'touch':'mouse')
      anchor=down.grab.world.map((v,i)=>v-down.pos[target][i])
      if(id==='L01'){
        assert.equal(down.gesture,'carry')
        assert(Math.hypot(...[0,2].map(i=>down.pos[target][i]-start.pos[target][i]))<.01,'vertical lift drift')
        if(target.startsWith('pen-'))assert(Math.abs(down.grab.local[1])>.06,'central grip')
      }
    }else if(step.type==='move'){
      // Aim the point held by the hand at the requested destination on the
      // original grasp plane. For the two raised openings target their visible lip.
      const aim=step.world.map((v,i)=>(i===1?start.pos[target][1]:v)+anchor[i])
      if(target.startsWith('pen-')){
        const snap=objects.find(o=>o.id===target).behaviors.find(b=>b.type==='snap')
        // Only translate the exact authored reference drop. A future wrong-drop
        // negative case must keep its own endpoint, even when it names a crayon.
        const steps=sample(id,'solution').steps
        const startIndex=steps.findIndex(s=>s.type==='down'&&s.target===target)
        const reference=steps[startIndex+1]
        assert(startIndex>=0&&reference.type==='move'&&reference.world)
        if(reference.world.every((v,i)=>v===step.world[i]))
          aim.splice(0,3,snap.position[0],snap.aimHeight,snap.position[2])
      }
      const end=point(start.projection,aim)
      await swipe(at,end,id==='L01'?20:9,step.durationMs)
      at=end
      const moved=await state(page)
      actions.push({step,aim,end,moved})
      assert.equal(moved.grab?.id,target,'lost drag')
    }else{
      assert.equal(step.type,'up')
      await event('up')
      if(id==='L01')await page.waitForTimeout(230)
      actions.push({step,released:await state(page)})
    }
  }
}
