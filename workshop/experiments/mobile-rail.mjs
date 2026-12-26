// Native browser touch exercise on a trusted existing rail fixture.
// Run from a built workshop. Inputs are read from production, never copied
// into the author kit. Use a fresh private evidence directory for each run.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {preview,browserReady} from '../tools/serve.mjs'

const [key,out]=process.argv.slice(2)
assert(out&&/^[a-zA-Z0-9][\w.-]{0,95}@[1-9]\d*$/.test(key))
const [id,v]=key.split('@')
const read=name=>JSON.parse(readFileSync(join('../production/levels',id,v,name+'.json'),'utf8'))
const level=read('level'),solution=read('solution')
assert(level.scene.orbit&&level.onWin[0].motion)
mkdirSync(out)
const server=preview('dist-test')
await browserReady(server)
const browser=await chromium.launch({channel:'msedge'}).catch(error=>{server.close();throw error})
const evidence={key,browser:browser.version(),runs:[]}
const save=()=>writeFileSync(join(out,'mobile.json'),JSON.stringify(evidence,null,2))
try{
  for(const [width,height] of [[390,844],[360,800],[430,932]]){
    const run={width,height,errors:[],input:[],frames:[]}
    evidence.runs.push(run)
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    const cdp=await page.context().newCDPSession(page)
    page.setDefaultTimeout(16000)
    page.on('pageerror',e=>run.errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400)run.errors.push([new URL(r.url()).pathname,r.status()])})
    const shot=name=>page.screenshot({path:join(out,width+'-'+name+'.png')})
    const send=async(type,...points)=>{
      assert(points.every(([x,y])=>x>=0&&x<width&&y>=0&&y<height),'input outside viewport')
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1}))})
      run.input.push({type,points})
    }
    const state=()=>page.evaluate(()=>{
      const z=window.observe(-2)
      return {orbit:z.orbit,screen:z.screen,projection:z.projection,hit:z.input.at(-1)?.hitId,
        status:document.querySelector('#status').textContent,show:z.presentation.active}
    })
    const ready=()=>page.waitForFunction(()=>window.observe?.(-2)?.ready&&document.querySelector('canvas[data-ready]'))
    const restart=async(selector)=>{
      // A no-op tap has the same orbit as a fresh game before rotation.
      // Require one actual level reload, a new ready generation and a clean UI.
      const check={selector,previous:await page.evaluate(()=>window.observe(-2).readyAt),requests:0}
      ;(run.restarts??=[]).push(check)
      const track=r=>{if(new URL(r.url()).pathname===`/levels/${id}/${v}/level.json`)check.requests++}
      page.on('request',track)
      try{
        await page.locator(selector).tap()
        await page.waitForFunction(previous=>(window.observe?.(-2)?.readyAt??0)>previous&&
          document.querySelector('canvas[data-ready]'),check.previous)
        await page.waitForTimeout(250)
        check.current=await page.evaluate(()=>window.observe(-2).readyAt)
        assert(check.current>check.previous)
        assert.equal(check.requests,1)
        assert.equal(await page.locator('dialog[open]').count(),0)
        assert.deepEqual((await state()).orbit,run.initial.orbit)
        assert.equal((await state()).status,run.initial.status)
        assert(await page.locator('#undo-rail').isDisabled())
      }finally{page.off('request',track)}
    }
    const project=([x,y,z],{matrix:m,width:w,height:h,left,top})=>{
      const row=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]
      return [left+w*(1+row(0)/row(3))/2,top+h*(1-row(1)/row(3))/2]
    }
    try{
      await page.goto('http://127.0.0.1:'+server.address().port+'/?id='+id+'&v='+v)
      await ready()
      await page.waitForTimeout(400)
      run.initial=await state()
      assert.equal(await page.locator('#view-reset').count(),0)
      await shot('start')
      const before=await page.evaluate(()=>window.observe(-2).readyAt)
      const box=await page.locator('#reset').boundingBox()
      const resetPoint=[box.x+box.width/2,box.y+box.height/2]
      await send('touchStart',resetPoint)
      await send('touchCancel')
      await send('touchStart',resetPoint)
      await send('touchMove',[resetPoint[0]-80,resetPoint[1]+72])
      await send('touchEnd')
      await send('touchStart',resetPoint)
      await send('touchStart',resetPoint,[20,210])
      await send('touchEnd')
      await page.waitForTimeout(380)
      assert.equal(await page.evaluate(()=>window.observe(-2).readyAt),before)
      run.noFalseRestart=true
      const blocked=read('acceptance').cases.find(c=>c.id==='blocked-car').steps
      const crossing=blocked[0].target
      const dest=blocked[1].world
      const attempt=async(target,point)=>{
        const before=await state()
        await send('touchStart',before.screen[target])
        assert.equal((await state()).hit,target)
        await send('touchMove',project(point,before.projection))
        await send('touchEnd')
        await page.waitForTimeout(130)
        return (await state()).status
      }
      run.blocked=await attempt(crossing,dest)
      await shot('blocked')
      assert.match(run.blocked,/受阻/)
      assert(await page.locator('#undo-rail').isDisabled())
      await restart('#reset')
      const first=solution.steps.find(s=>s.type==='down').target
      const item=level.objects.find(o=>o.id===first)
      const axis=item.physics.translations[0]?0:2
      const point=item.position.slice()
      point[axis]+=item.behaviors.find(b=>b.rail).rail[2]*.23
      for(let i=0;i<3;i++)await attempt(first,point)
      assert(await page.locator('#undo-rail').isDisabled())
      const near=[8,Math.round(height*.33)]
      await send('touchStart',near)
      await send('touchMove',[46,near[1]+22])
      await send('touchEnd')
      run.rotated=await state()
      assert.notEqual(run.rotated.orbit.yaw,run.initial.orbit.yaw)
      await send('touchStart',near)
      await send('touchStart',near,[158,near[1]])
      await send('touchMove',near,[172,near[1]])
      await send('touchEnd')
      run.scaled=await state()
      assert(run.scaled.orbit.zoom>run.rotated.orbit.zoom)
      await page.setViewportSize({width:height,height:width})
      await page.waitForFunction(w=>window.observe(-2).projection.width===w,height)
      await shot('landscape')
      assert.deepEqual((await state()).orbit,run.scaled.orbit)
      await page.setViewportSize({width,height})
      await page.waitForFunction(w=>window.observe(-2).projection.width===w,width)
      await page.waitForTimeout(230)
      assert.deepEqual((await state()).orbit,run.scaled.orbit)
      for(const step of solution.steps){
        const z=await state()
        if(step.type==='down'){
          await send('touchStart',z.screen[step.target])
          assert.equal((await state()).hit,step.target)
        }else if(step.type==='move'){
          const [x,y]=run.input.at(-1).points[0]
          const [a,b]=project(step.world,z.projection)
          for(let i=1;i<=9;i++){
            await send('touchMove',[x+(a-x)*i/9,y+(b-y)*i/9])
            await page.waitForTimeout(step.durationMs/9)
          }
        }else if(step.type==='up')await send('touchEnd')
        else assert.equal(step.type,'wait')
        if(step.type==='wait'&&step===solution.steps.at(-1)){
          const start=Date.now()
          await page.waitForFunction(()=>{
            const p=window.observe(-2).presentation
            return p.active&&p.elapsed>.25
          })
          await shot('motion')
          assert.equal(await page.locator('dialog[open]').count(),0)
          await page.waitForTimeout(Math.max(0,step.durationMs-(Date.now()-start)))
        }else if(step.type!=='move')await page.waitForTimeout(step.durationMs)
      }
      await page.waitForFunction(()=>window.observe(-2).presentation.active)
      await page.waitForSelector('dialog[open]')
      run.message=await page.locator('dialog').innerText()
      await shot('won')
      assert.match(run.message,/挑战成功/)
      if(key==='L02@6')assert.match(run.message,/共\s*10\s*步/)
      const last=await state()
      assert.equal(last.orbit.yaw,run.scaled.orbit.yaw)
      assert.equal(last.orbit.pitch,run.scaled.orbit.pitch)
      assert(last.orbit.zoom<=run.scaled.orbit.zoom)
      run.final=last
      run.frames=await page.evaluate(()=>{
        const {presentation,draws}=window.observe()
        const poses=presentation.history.filter(p=>!p.pageShown)
        const views=draws.slice(-poses.length)
        return presentation.history.map((pose,i)=>({...pose,projection:views[i]?.projection}))
      })
      assert(run.frames.length>1&&run.frames.at(-1).pageShown)
      assert(run.frames.filter(f=>f.pageShown).length===1)
      // A change in scale cannot change the two screen axes. Compare each
      // draw, including intermediate frames, against the pre-win orientation.
      let previous=1
      for(const {projection:p,position,pageShown} of run.frames){
        if(pageShown)continue
        const before=run.scaled.projection.matrix
        const length=(m,i)=>Math.hypot(m[i],m[i+4],m[i+8])
        const ratio=length(p.matrix,0)/length(before,0)
        assert(ratio>0&&ratio<=previous+1e-6)
        previous=ratio
        for(const i of [0,1,4,5,8,9])assert(Math.abs(p.matrix[i]-before[i]*ratio)<1e-6)
        const [x,y]=project(position,p)
        assert(x>=0&&x<=width&&y>=0&&y<=height)
      }
      await restart('#action')
      assert.deepEqual(run.errors,[])
      run.ok=true
    }catch(e){
      run.failure=e.stack
      await shot('failure').catch(()=>{})
      console.error(width,e.message.slice(0,180))
      process.exitCode=1
    }finally{save();await page.close()}
    console.log(width,!!run.ok)
  }
}finally{save();await browser.close();server.close()}
