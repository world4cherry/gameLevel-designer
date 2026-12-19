// Generate covers from the release build and check that the public UI loads without a test interface.
import {chromium} from 'playwright'
import {preview} from './serve.mjs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
const server=preview('dist')
await once(server,'listening')
const out='evidence/screens-'+Date.now()
mkdirSync(out,{recursive:true})
console.log(out)
const browser=await chromium.launch({channel:'msedge'})
try{
 const page=await browser.newPage()
 const cdp=await page.context().newCDPSession(page)
 const errors=[]
 page.on('pageerror',err=>errors.push(String(err)))
 page.on('response',r=>{if(!r.ok()||/acceptance|solution|evidence/.test(r.url()))errors.push(r.url())})
 for(const arg of process.argv.slice(2)){
  if(arg==='--write') continue
  const [id,v='1']=arg.split('@')
  assert(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id)&&/^\d+$/.test(v))
  await page.goto('http://127.0.0.1:'+server.address().port+'/?id='+id+'&v='+v)
  await page.waitForSelector('canvas[data-ready],dialog[open]')
  assert.equal(await page.locator('dialog[open]').count(),0,await page.innerText('body'))
  assert.equal(await page.evaluate(()=>typeof window.observe),'undefined')
  const collection=await page.locator('body.collection').count()
  const sizes=[[1280,720],[360,800],[430,932],[390,844]]
  if(collection)sizes.push([320,568],[320,480],[568,320],[667,375],[844,390])
  for(const [width,height] of sizes){
   await page.setViewportSize({width,height})
   await page.waitForTimeout(350)
   const size=width===320?width+'x'+height:width
   await page.screenshot({path:out+'/'+id+'-'+size+'.png'})
   const ok=await page.evaluate(()=>Array.from(document.querySelectorAll('nav a,header button,h1,main p,#status,#undo-rail')).every(el=>{
    const r=el.getBoundingClientRect()
    return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight
   }))
   assert(ok,'clipped controls '+id+' '+width)
   if(collection){
    const issues=await page.evaluate(()=>{
     const textRects=node=>{
      const range=document.createRange()
      range.selectNodeContents(node)
      return Array.from(range.getClientRects()).filter(r=>r.width>0)
     }
     const issues=[]
     const brand=document.querySelector('.brand')
     if(textRects(brand.lastChild).length>1)issues.push('wrapped brand')
     const labels=Array.from(document.querySelectorAll('main small,main h1,main p')).flatMap(textRects)
     for(const ctrl of document.querySelectorAll('header button,.brand')){
      const r=ctrl.getBoundingClientRect()
      if(labels.some(t=>t.right>r.left&&t.left<r.right&&t.bottom>r.top&&t.top<r.bottom)){
       issues.push('text overlaps '+(ctrl.id||ctrl.className))
      }
     }
     return issues
    })
    assert.deepEqual(issues,[],id+' '+width+'x'+height+' '+issues.join(', '))
   }
   if(width===390&&process.argv.includes('--write')){
    const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:94})
    writeFileSync('../production/levels/'+id+'/'+v+'/preview.webp',Buffer.from(data,'base64'),{flag:'wx'})
   }
  }
  console.log(id,v,'OK')
 }
 assert.deepEqual(errors,[])
}finally{await browser.close();server.close()}
