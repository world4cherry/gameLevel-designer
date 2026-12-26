// Isolated display check on the actual local workbench. The three temporary
// scene JSON responses are browser fixtures, never versions or sign-off data.
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {startDesk} from '../../workshop/workbench/server.ts'
import {trial,profiles} from '../../workshop/experiments/lens-comparison/cases.mjs'
import {run,store,sample,point} from './browser.mjs'
function vertices(c){
  const [x,y,z,w]=c.orientation
  const pos=([a,b,d])=>{
    const m=y*d-z*b,n=z*a-x*d,o=x*b-y*a
    return [a+2*(w*m+y*o-z*n),b+2*(w*n+z*m-x*o),d+2*(w*o+x*n-y*m)].map((v,j)=>v+c.position[j])
  }
  if(c.shape==='box')return Array.from({length:8},(_,i)=>pos(c.size.map((v,j)=>v*((i>>j)&1?.5:-.5))))
  assert.equal(c.shape,'ball')
  return [0,1,2].flatMap(j=>[-1,1].map(m=>pos([0,1,2].map(i=>i===j?m*c.size[0]/2:0))))
}
await run(process.argv[2],async({dir,browser,info})=>{
  const desk=await startDesk({home:join(dir,'private-home'),mode:'演练',qa:[],runs:[],drafts:[],port:0})
  try{
    for(const code of ['A','B','C']){
      const errors=[]
      const page=await browser.newPage({viewport:{width:1500,height:920},serviceWorkers:'block'})
      page.setDefaultTimeout(12000)
      page.on('pageerror',e=>errors.push(e.message))
      page.on('dialog',d=>d.accept())
      await page.route(/\/levels\/L0[123]\/6\/level\.json$/,route=>{
        const id=route.request().url().split('/').at(-3)
        return route.fulfill({json:trial(sample(id),code)})
      })
      // Record the lines actually sent to each 2D context without changing them.
      await page.addInitScript(()=>{
        const proto=CanvasRenderingContext2D.prototype
        for(const method of ['clearRect','lineTo','moveTo']){
          const fn=proto[method]
          proto[method]=function(...args){
            if(['physics-overlay','inspection-overlay'].includes(this.canvas.id)){
              if(method==='clearRect')this.canvas.segments=[]
              else this.canvas.segments?.push(args)
            }
            return fn.apply(this,args)
          }
        }
      })
      const t=name=>page.getByTestId(name)
      const control=name=>page.locator('.ri-controls').getByRole('button',{name,exact:true})
      const frame=async id=>{
        await page.waitForFunction(id=>{
          const w=document.querySelector('iframe')?.contentWindow
          return w?.document.querySelector('canvas[data-ready]')&&w?.observe?.(-2)?.raw?.id===id&&
            document.querySelector('.ri[data-tick]')&&!document.querySelector('.loading')
        },id)
        return (await t('player').elementHandle()).contentFrame()
      }
      try{
        await page.goto(desk.origin+'/desk/')
        await page.waitForFunction(()=>document.querySelector('iframe')?.contentDocument?.querySelector('canvas[data-ready]'))
        await t('diagnose').click()
        for(const id of ['L01','L02','L03']){
          if(id!=='L01')await t('level-'+id+'@6').click()
          const f=await frame(id)
          await control('碰撞体').click()
          const overlay=id==='L03'?'inspection-overlay':'physics-overlay'
          await f.locator('#'+overlay).waitFor({state:'visible'})
          if(id==='L03')await control('暂停').click()
          for(const width of [1500,1240]){
            await page.setViewportSize({width,height:width===1500?920:754})
            await page.waitForTimeout(650)
            const captured=await t('player').evaluate((frame,overlay)=>{
              const w=frame.contentWindow
              const z=w.observe(-2),c=w.document.getElementById(overlay)
              return {profile:z.framing.profile,tick:z.tick,projection:z.projection,
                objects:z.frames[0].objects,rect:frame.getBoundingClientRect().toJSON(),
                inner:[w.innerWidth,w.innerHeight],layer:c.getBoundingClientRect().toJSON(),lines:c.segments}
            },overlay)
            const key=[id,code,width].join('-')
            store(dir,key+'.json',captured)
            await page.screenshot({path:join(dir,key+'.png')})
            const {profile,objects,projection,inner,rect,layer,lines}=captured
            assert.equal(profile,profiles[code])
            assert.deepEqual([layer.left,layer.top,layer.width,layer.height],[0,0,...inner])
            assert(rect.left>0&&rect.top>0&&lines.length)
            const scale=[rect.width/inner[0],rect.height/inner[1]]
            const target=objects.find(o=>o.id===({L01:'book-red',L02:'rock',L03:'fly-left'})[id])
            const errorsPx=vertices(target.colliders[0]).map(p=>{
              const [a,b]=point(projection,p)
              return Math.min(...lines.map(([x,y])=>Math.hypot((x-a)*scale[0],(y-b)*scale[1])))
            })
            const error=Math.max(...errorsPx)
            info.cases.push({key,tick:captured.tick,error,scale})
            console.log(key,error)
            assert(error<=1)
          }
          // Force a real iframe resize, in addition to outer-container scaling.
          // Pause cannot make an old canvas, projection or collider overlay valid.
          if(id!=='L03')await control('暂停').click()
          await f.waitForFunction(()=>window.observe(-2).paused)
          const snap=()=>f.evaluate(overlay=>{
            const z=window.observe(-2),c=document.getElementById(overlay)
            return {ready:z.viewReady,tick:z.tick,rendered:z.rendered,paused:z.paused,width:innerWidth,
              ink:!!(c&&!c.hidden&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(n=>n!==0))}
          },overlay)
          const freeze=await snap()
          assert(freeze.ready&&freeze.ink)
          const original=await t('player').evaluate(frame=>{
            const w=frame.style.width
            frame.style.setProperty('width',(frame.contentWindow.innerWidth-40)+'px','important')
            return w
          })
          await page.getByText(/当前投影已过期/).waitFor()
          await page.waitForTimeout(320)
          const resized=await snap()
          assert.equal(resized.width,freeze.width-40)
          assert.equal(resized.tick,freeze.tick)
          assert(!resized.ready&&resized.paused&&!resized.ink)
          assert.equal(await page.locator('.ri[data-tick]').count(),0)
          await page.screenshot({path:join(dir,id+'-'+code+'-invalid.png')})
          await t('player').evaluate((frame,w)=>frame.style.width=w,original)
          await page.waitForTimeout(290)
          const restored=await snap()
          assert.equal(restored.width,freeze.width)
          assert(!restored.ready&&!restored.ink&&restored.paused&&restored.rendered===freeze.rendered)
          assert.equal(await f.evaluate(()=>window.observe(-3,-1).draws.length),0)
          assert.equal(await page.locator('.ri[data-tick]').count(),0)
          await page.getByText(/当前投影已过期/).waitFor()
          await control('单步').click()
          await f.waitForFunction(t=>window.observe(-2).tick>t,freeze.tick)
          await page.locator('.ri[data-tick]').waitFor()
          await page.waitForTimeout(220)
          const step=await snap()
          assert(step.paused&&step.tick===freeze.tick+1&&step.ready&&step.ink)
          await control('继续').click()
          await f.waitForFunction(t=>window.observe(-2).tick>t,step.tick)
          const live=await snap()
          assert(!live.paused&&live.ready&&live.ink)
          ;(info.pause??=[]).push({code,id,freeze,resized,restored,step,live})
          await page.setViewportSize({width:1500,height:920})
        }
        assert.deepEqual(errors,[])
      }finally{await page.close()}
    }
  }finally{desk.close()}
  assert.equal(info.cases.length,18)
  assert.equal(info.pause.length,9)
})
