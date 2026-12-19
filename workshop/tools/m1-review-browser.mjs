import {chromium} from 'playwright'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdtempSync} from 'node:fs'
import assert from 'node:assert/strict'
// Public UI only. Run on the portable yard candidate, never the observe build.
const dir=mkdtempSync('evidence/yard-')
console.log(dir)
const browser=await chromium.launch({channel:'msedge'})
try{
 const p=await browser.newPage({viewport:{width:360,height:800},hasTouch:true})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('request',r=>{if(/^http/.test(r.url()))errors.push(r.url())})
 await p.context().setOffline(true)
 await p.goto(pathToFileURL(resolve(process.argv[2]??'dist-portable/index.html')).href)
 const ready=async()=>{
   await p.waitForSelector('canvas[data-ready]',{timeout:10000})
   await p.waitForTimeout(240)
   assert.equal(await p.evaluate(()=>'observe' in window||!!document.querySelector('#physics-overlay,#step')),false)
 }
 const shot=async n=>p.screenshot({path:dir+'/'+n+'.png'})
 await ready()
 await shot('initial')
 assert.equal(await p.innerText('h1'),'清理铁轨')
 const route=[[4,1],[1,1],[3,3],[2,-2],[5,1],[1,-2],[4,-1],[6,-1],[7,-1],[0,2]]
 const cdp=await p.context().newCDPSession(p)
 const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:type==='End'?[]:[{x,y,id:1}]})
 for(const [width,height] of [[360,800],[1280,720]]){
  const mobile=width===360
  await p.setViewportSize({width,height});await p.waitForTimeout(300)
  const k=Math.min(width/9.45,Math.max(height-256,height*.56)/6.6,height/9.8,Math.max(height-297,height*.48)/7.05)
  const cars=[[5,1.5],[2,1.5],[1,2.5],[.5,1],[3,3],[3,0],[2,4],[4.5,4]]
  const drag=async(i,d)=>{
   const v=i<3
   const [c,r]=cars[i]
   const x=width/2+(-2.12+1.08*c)*k, y=height/2+((r-2)*1.23*.927-(v?.45:.08)*.375)*k
   const dx=v?0:d*k*1.08,dy=v?d*1.23*.927*k:0
   if(mobile)await touch('Start',x,y)
   else{await p.mouse.move(x,y);await p.mouse.down()}
   for(let j=1;j<=10;j++){
    if(mobile)await touch('Move',x+dx*j/10,y+dy*j/10)
    else await p.mouse.move(x+dx*j/10,y+dy*j/10)
    await p.waitForTimeout(28)
   }
   if(mobile)await touch('End')
   else await p.mouse.up()
   await p.waitForTimeout(125)
   console.log(width,i,d,await p.innerText('#status'))
  }
  await shot('start-'+width)
  if(mobile){
   // Interrupt an otherwise valid move with a second contact.
   const x=width/2+1.12*k,y=height/2+1.11*k
   await touch('Start',x,y)
   await touch('Move',x+k,y)
   await p.waitForTimeout(120)
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+k,y,id:1},{x:70,y:140,id:2}]})
   await touch('End')
   await p.waitForTimeout(240)
   assert.match(await p.innerText('#status'),/0 步$/)
   assert(await p.isDisabled('#undo-rail'))
  }
  if(!mobile){
   await p.mouse.move(width/2+.04*k,height/2-.78*k)
   await p.mouse.down();await p.waitForTimeout(680)
   await p.mouse.wheel(0,-720)
   await p.mouse.move(width/2+.04*k,height/2-3.2*k,{steps:10})
   await p.mouse.up();await p.waitForTimeout(320)
   assert.match(await p.innerText('#status'),/0 步/)
  }
  await drag(1,-3)
  assert.match(await p.innerText('#status'),/0 步/)
  await drag(4,1)
  await p.click('#undo-rail',{timeout:2000})
  await p.waitForTimeout(220)
  assert.match(await p.innerText('#status'),/0 步/)
  for(const [j,[i,d]] of route.entries()){
   await drag(i,d)
   cars[i][i<3?1:0]+=d
   await shot(width+'-step-'+(j+1))
   if(j<9)assert((await p.innerText('#status')).endsWith('·　'+(j+1)+' 步'))
  }
  await p.waitForSelector('dialog[open]',{timeout:10500})
  await shot('success-'+width)
  assert.match(await p.innerText('dialog'),/共 10 步/)
  assert(await p.isDisabled('#undo-rail'))
  await p.click('#action');await ready()
 }
 for(const wh of [[320,568],[568,320],[667,375],[844,390]]){
   await p.setViewportSize({width:wh[0],height:wh[1]});await p.waitForTimeout(240);await shot('start-'+wh[0])
 }
 for(const id of ['L03','L01','L02']){
   await p.click('nav a[href*="id='+id+'"]');await ready()
   assert.equal(await p.locator('#undo-rail').count(),Number(id==='L02'))
   assert.equal(await p.locator('#status').count(),1)
   assert.equal(await p.locator('nav a.active').getAttribute('href'),'?id='+id+'&v=6')
 }
 assert.deepEqual(errors,[])
 console.log('OK')
}finally{await browser.close()}
