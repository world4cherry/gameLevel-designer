// Open the public file exactly as delivered, without a query string or server.
import {readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {run,hash,sample} from './browser.mjs'

const [source,out]=process.argv.slice(2)
const file=resolve(source)
await run(out,async({dir,browser,info})=>{
  info.sha256=hash(readFileSync(file))
  for(const [width,height,touch] of [[1280,720,false],[390,844,true]]){
    const page=await browser.newPage({offline:true,viewport:{width,height},serviceWorkers:'block',
      hasTouch:touch,isMobile:touch,reducedMotion:'reduce'})
    const button=s=>touch?page.locator(s).tap():page.locator(s).click()
    page.on('pageerror',e=>info.errors.push(e.message))
    page.on('request',r=>{
      const u=new URL(r.url())
      if(!['blob:','data:'].includes(u.protocol)&&(u.protocol!=='file:'||fileURLToPath(u)!==file))
        info.errors.push(r.url().slice(0,160))
    })
    try{
      await page.goto(pathToFileURL(file).href)
      for(const [i,id] of ['L01','L02','L03'].entries()){
        if(i){
          if(touch)await button('nav a:nth-child('+(i+1)+')')
          else await page.keyboard.press(String(i+1))
        }
        await page.waitForFunction(id=>document.body.dataset.level===id&&document.querySelector('canvas[data-ready]'),id,{timeout:13500})
        assert.equal(fileURLToPath(page.url()),file)
        assert.equal(await page.getAttribute('body','data-cam'),'C')
        assert(await page.isChecked('#uniform'))
        assert.equal(await page.locator('nav .active').innerText().then(s=>s.trim()),sample(id).scene.title)
        assert(await page.locator('body[data-blind]').count())
        assert(!await page.locator('dialog[open],#physics-overlay,#view-reset,#step').count())
        assert(await page.evaluate(()=>!['observe','controlled','captureVisual','ct','measureDesk'].some(k=>k in window)))
        if(id!=='L03')await button('[data-yaw="-45"]')
        const distinct=new Set()
        for(const code of ['A','B','C']){
          if(touch)await button('[data-lens='+code+']')
          else await page.keyboard.press(code)
          await page.waitForFunction(code=>document.body.dataset.cam===code,code,{timeout:3000})
          await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))))
          const key=[id,code,width].join('-')
          assert.equal(await page.getAttribute('[data-lens='+code+']','aria-pressed'),'true')
          if(id!=='L03')assert.equal(await page.getAttribute('[data-yaw="-45"]','aria-pressed'),'true')
          const image=await page.screenshot({path:join(dir,key+'.png')})
          const pixels=await page.locator('canvas').first().screenshot()
          distinct.add(hash(pixels))
          info.cases.push({key,sha256:hash(image),pixels:hash(pixels),status:await page.locator('#status').innerText()})
        }
        assert.equal(distinct.size,3)
        await button('#names')
        assert.match(await page.locator('.choices').innerText(),/正交[\s\S]+弱透视[\s\S]+自然透视/)
        await button('#names')
        console.log(id,width,'A/B/C ok')
      }
      assert.deepEqual(info.errors,[])
    }finally{await page.close()}
  }
  assert.equal(info.cases.length,18)
  assert.equal(hash(readFileSync(file)),info.sha256)
})
