// Run explicitly on a machine with Edge after installing workshop dependencies.
import {once} from 'node:events'
import assert from 'node:assert/strict'
import test from 'node:test'
import {chromium} from '../../workshop/node_modules/playwright/index.mjs'
import {serve} from './review.mjs'

test('render every approved model, search, filter and inspect the selected item',async t=>{
 const server=serve()
 t.after(()=>server.close())
 await once(server,'listening')
 const url='http://127.0.0.1:'+server.address().port
 const browser=await chromium.launch({channel:'msedge'})
 t.after(()=>browser.close())
 const page=await browser.newPage()
 const failures=[]
 page.on('pageerror',e=>failures.push(e.message))
 page.on('response',r=>{if(r.status()>=400&&r.url().endsWith('.glb'))failures.push(r.url())})
 const {assets}=await (await fetch(url+'/assets.json')).json()
 assert.equal((await fetch(url+'/objects/'+'0'.repeat(64)+'.glb')).status,404)
 assert.equal((await fetch(url+'/sources.json')).status,404)
 await page.goto(url)
 async function loaded(n){
  await page.waitForFunction(count=>{
   const images=[...document.querySelectorAll('.card img')]
   return count===images.length&&images.every(i=>i.alt||i.complete&&i.naturalWidth)
  },n)
  assert.equal(await page.locator('.card img:not([alt=""])').count(),0)
  assert.deepEqual(failures,[])
 }
 await loaded(18)
 await page.click('#first')
 const seen=[]
 while(seen.length<assets.length){
  await loaded(Math.min(18,assets.length-seen.length))
  seen.push(...await page.locator('.card').evaluateAll(cards=>cards.map(c=>c.title)))
  if(seen.length<assets.length)await page.click('#next')
 }
 assert.deepEqual(seen,assets.map(a=>a.id))
 assert(await page.isDisabled('#next'))
 t.diagnostic(browser.version()+' rendered '+seen.length+' models')
 await page.fill('input','TEDDY BEAR')
 await loaded(1)
 await page.click('.card')
 await page.waitForSelector('dialog[open] canvas[width="1024"]')
 assert.equal(await page.textContent('dialog b'),'cozy-kids-room-toys/teddy-bear@1')
 assert.equal(await page.getAttribute('dialog a','href'),'https://grab3d.com/models/toys/teddy-bear/')
 await page.click('#back')
 await page.selectOption('select','cozy-parts')
 assert.equal(await page.textContent('#count'),'0–0 / 0')
 await page.fill('input','cozy-parts/mug@1')
 await loaded(1)
 assert.equal(await page.getAttribute('.card','title'),'cozy-parts/mug@1')
})
