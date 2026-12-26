// Reopen the local HTML without network. Operate the same selectors the reader sees.
import {join,resolve,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {run,sizes} from './browser.mjs'
const [from,destination]=process.argv.slice(2)
const source=resolve(from)
const cases=JSON.parse(readFileSync(join(source,'results.json'))).cases
const names=new Set(cases.flatMap(r=>[r.raw.path,r.overlay.path]))
assert.equal(names.size,384)
await run(destination,async({browser,info,dir})=>{
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:940},reducedMotion:'reduce'})
  const seen=new Set()
  page.on('pageerror',e=>info.errors.push(e.message))
  page.on('request',r=>{if(!r.url().startsWith('file:'))info.errors.push(r.url())})
  await page.goto(pathToFileURL(join(source,'三关画面对照.html')).href)
  const proof=async(id,width,group,yaw)=>{
    for(const which of ['raw','overlay']){
      await page.locator('#overlay').setChecked(which==='overlay')
      const photos=await page.locator('#images img').evaluateAll(async list=>Promise.all(list.map(async img=>{
        await img.decode()
        return {name:img.src,link:img.parentElement.href,width:img.naturalWidth,height:img.naturalHeight}
      })))
      const rows=cases.filter(r=>r.id===id&&r.width===width&&r.group===group&&
        (id==='L03'||group!=='main'||r.shot.angle.yaw===yaw))
      assert.equal(photos.length,group==='main'?4:3)
      assert.equal(photos.length,rows.length)
      for(const [i,photo] of photos.entries()){
        assert.equal(photo.name,photo.link)
        const path=fileURLToPath(photo.name)
        const name=basename(path)
        assert.equal(path,join(source,rows[i][which].path))
        assert(names.has(name)&&!seen.has(name))
        seen.add(name)
        assert.deepEqual([photo.width,photo.height],[width,rows[i].height])
      }
      info.cases.push({id,width,group,yaw,which,photos})
    }
  }
  for(const id of ['L01','L02','L03']){
    await page.locator('[data-level="'+id+'"]').click()
    for(const [width] of sizes){
      await page.selectOption('#size',String(width))
      if(id==='L03'){
        assert(!await page.locator('#angles').isVisible())
        await proof(id,width,'main',null)
      }else{
        await page.selectOption('#extra','main',{force:true})
        for(const yaw of [0,-45,-90,-180]){
          await page.locator('[data-pose="'+yaw+'"]').click()
          await proof(id,width,'main',yaw)
        }
        if(width===1280||width===360)for(const group of ['low','high','in','out']){
          await page.selectOption('#extra',group)
          await proof(id,width,group,null)
        }
      }
    }
  }
  assert.deepEqual(seen,names)
  await page.locator('#blind').check()
  assert.doesNotMatch(await page.locator('#images').innerText(),/透视|正交/)
  await page.locator('[data-level="L01"]').click()
  await page.locator('[data-pose="-45"]').click()
  await page.locator('#overlay').uncheck()
  for(const width of [1440,390,360]){
    await page.setViewportSize({width,height:900})
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
    await page.screenshot({path:join(dir,'reader-'+width+'.png'),fullPage:true})
    assert(overflow<=0,'horizontal overflow '+overflow)
  }
  assert.deepEqual(info.errors,[])
  console.log(seen.size,'original PNGs opened offline, color and overlay')
})
