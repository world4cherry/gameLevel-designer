// Offline verification against the file the reviewer receives. No observability
// build is opened here. Play static puzzles with the inputs the browser recorded
// on that viewport. Locate bees from actually rendered pixels in the live player.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {run,hash,sizes,sample} from './browser.mjs'
import {controls} from './actions.mjs'

const [html,traces,destination,pattern='.*']=process.argv.slice(2)
const file=resolve(html)
const start=async p=>p.evaluate(()=>{
  const canvas=document.querySelector('canvas')
  const active=document.querySelector('nav .active')
  return {id:document.body.dataset.level,lens:document.body.dataset.cam,active:active?.textContent,
    data:canvas.dataset.ready,status:document.querySelector('#status').textContent,
    private:['observe','captureVisual','controlled','ct','measureDesk'].filter(k=>k in window),
    controls:document.querySelectorAll('#physics-overlay,#step,#visual-overlay,#view-reset').length}
})

// Compare two images, remove stationary yellow art, then take the centre of
// the densest moving yellow patch in the currently rendered frame.
// No simulated clock, screen injection, target IDs or movement prediction.
async function livePixel(p){
  return p.evaluate(async()=>{
    const source=document.querySelector('canvas')
    const {width:w,height:h}=source
    const c=document.createElement('canvas');c.width=w;c.height=h
    const ctx=c.getContext('2d',{willReadFrequently:true})
    const pixels=()=>new Promise(resolve=>requestAnimationFrame(()=>{
      ctx.clearRect(0,0,w,h);ctx.drawImage(source,0,0)
      resolve(ctx.getImageData(0,0,w,h).data)
    }))
    const a=await pixels()
    await new Promise(resolve=>setTimeout(resolve,220))
    const b=await pixels()
    const pts=[]
    for(let i=0;i<b.length;i+=4){
      if(b[i+3]<150||b[i]<180||b[i+1]<130||b[i+1]>230||b[i+2]>134||b[i+1]-b[i+2]<60)continue
      const diff=Math.abs(b[i]-a[i])+Math.abs(b[i+1]-a[i+1])+Math.abs(b[i+2]-a[i+2])+Math.abs(b[i+3]-a[i+3])
      if(diff>36)pts.push([(i/4)%w,Math.floor(i/(4*w))])
    }
    if(pts.length<8)return {yellow:pts.length}
    const r=Math.max(12,Math.min(w,h)*.079)
    let best=[]
    for(let j=0;j<pts.length;j+=4){
      const [x,y]=pts[j]
      const group=pts.filter(([u,v])=>(x-u)**2+(y-v)**2<r*r)
      if(group.length>best.length)best=group
    }
    const area=source.getBoundingClientRect()
    const center=k=>best.reduce((s,v)=>s+v[k],0)/best.length
    return {yellow:pts.length,size:best.length,xy:[area.left+center(0)*area.width/w,area.top+center(1)*area.height/h]}
  })
}

await run(destination,async({open,dir,info})=>{
  info.sha256=hash(readFileSync(file))
  for(const id of ['L01','L02','L03'])for(const code of ['A','B','C'])for(const [width,height] of sizes.slice(0,2)){
    const key=[id,code,'same',width,0,'solve'].join('-')
    if(!new RegExp(pattern).test(key))continue
    const touch=width<500
    const {page,errors}=await open({id,code,file,width,height,touch})
    const result={key,errors,inputs:[]}
    info.cases.push(result)
    const {event,send,tap,button}=await controls(page,touch,result.inputs)
    try{
      const before=result.start=await start(page)
      assert.equal(before.id,id)
      assert.equal(before.lens,code)
      assert.deepEqual(before.private,[])
      assert.equal(before.controls,0)
      assert(before.active.includes(sample(id).scene.title))
      if(id==='L03'){
        result.locators=[]
        for(let n=0;n<2;n++){
          const q=await livePixel(page)
          result.locators.push(q)
          assert(q.xy,'no moving target')
          await tap(q.xy)
          await page.waitForTimeout(380)
          if(!n)assert.match((await start(page)).status,/1\s*\/\s*2/)
        }
      }else{
        const expected=JSON.parse(readFileSync(join(traces,key+'.json')))
        assert(expected.pass&&expected.touch===touch&&expected.id===id)
        for(const {type,points,xy} of expected.inputs){
          if(touch)await send(type,points)
          else await event(type,xy)
          if(type==='down'||type==='Start')await page.waitForTimeout(id==='L01'?760:38)
          if(type==='move'||type==='Move')await page.waitForTimeout(id==='L01'?40:35)
          if(type==='up'||type==='End')await page.waitForTimeout(id==='L01'?235:135)
        }
      }
      await page.waitForFunction(()=>document.querySelector('dialog[open]'),null,{timeout:5400})
      result.win=await page.locator('dialog').textContent()
      assert(result.win.includes(sample(id).onWin[0].message))
      await page.screenshot({path:join(dir,key+'-finish.png')})
      await button('#action')
      await page.waitForSelector('canvas[data-ready]')
      await page.waitForTimeout(240)
      const after=result.restart=await start(page)
      assert.equal(before.lens,after.lens)
      assert.equal(before.status,after.status)
      assert.deepEqual(errors,[])
      result.pass=true
    }catch(e){
      result.failure=e.stack
      console.log(key,e.message.slice(0,240))
      await page.screenshot({path:join(dir,key+'-failure.png')})
    }finally{await page.close()}
    console.log(key,result.pass?'PASS':'FAIL')
  }
  assert(info.cases.length>0&&info.cases.every(c=>c.pass))
})
