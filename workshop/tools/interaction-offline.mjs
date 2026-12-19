import {chromium} from 'playwright'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const dir='evidence/offline-'+Date.now()
mkdirSync(dir,{recursive:true})
console.log(dir)
const browser=await chromium.launch({channel:'msedge'})
const results=[]
try{
 for(const name of ['index.html','interaction.html']){
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.context().setOffline(true)
  const ready=async()=>{
    await page.waitForSelector('canvas[data-ready]',{timeout:10000})
    assert.equal(await page.evaluate(()=>typeof window.observe),'undefined')
    assert.equal(await page.locator('#physics-overlay').count(),0)
  }
  const file=resolve('dist-portable',name)
  await page.goto(pathToFileURL(file).href)
  await ready()
  await page.mouse.move(150,250)
  await page.mouse.down()
  await page.mouse.move(310,320,{steps:15})
  await page.mouse.up()
  await page.mouse.wheel(0,-120)
  await page.waitForTimeout(220)
  await page.screenshot({path:dir+'/'+name+'.png'})
  await page.click('#view-reset')
  await page.click('#pause')
  await page.click('#action')
  await page.click('#reset')
  await ready()
  if(name==='index.html'){
    for(const id of ['L02','L03','L01']){
      await page.click('nav a[href="?id='+id+'&v=3"]')
      await ready()
      assert.equal(await page.locator('nav a.active').getAttribute('href'),'?id='+id+'&v=3')
      assert.equal(await page.locator('#view-reset').count(),id==='L03'?0:1)
    }
  }else{
    // Real mouse, original camera. Drop two cubes over the centre one.
    const scale=Math.min(1280/9.45,(720-256)/6.6,720/9.8)
    const y=h=>360+scale*(12*.08-10*(h-.4))/Math.sqrt(244)
    for(const i of [1,2]){
      const x=640+(i===1?-1:1)*scale*1.53
      await page.mouse.move(x,y(.43))
      await page.mouse.down()
      await page.waitForTimeout(760)
      for(let j=1;j<=36;j++){
        await page.mouse.move(x+(640-x)*j/36,y(.43+(2.235-.43)*j/36))
        await page.waitForTimeout(16)
      }
      await page.waitForTimeout(160)
      await page.mouse.up()
      await page.waitForTimeout(550)
    }
    await page.waitForSelector('dialog[open]',{timeout:4500})
    assert.match(await page.locator('dialog').innerText(),/挑战成功/)
    await page.click('#action')
    await ready()
  }
  assert.deepEqual(network,[])
  assert.deepEqual(errors,[])
  results.push({name,sha256:createHash('sha256').update(readFileSync(file)).digest('hex'),network,errors})
  writeFileSync(dir+'/results.json',JSON.stringify(results,null,2))
  console.log(name,'OK')
  await page.close()
 }
}finally{await browser.close()}
