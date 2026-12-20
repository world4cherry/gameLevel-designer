// Verify the assembled current site in isolation, including its actual links.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {chromium} from 'playwright'

const dir=process.argv[2]
assert(dir,'site-check.mjs <current build directory containing site and site.tsv>')
const site=resolve(dir,'site')
const digest=execFileSync(process.execPath,['tools/hash.mjs',site,dir+'/site.tsv'],
  {env:{...process.env,CHECK:'1'},encoding:'utf8'}).split(' ')[0]
const allowed=new Set(readFileSync(dir+'/site.tsv','utf8').trim().split('\n').map(row=>'/'+row.split('\t')[2]))
const nav=JSON.parse(readFileSync(resolve(site,'navigation.json'),'utf8'))
const current=nav.entries.map(e=>e.id+'@'+e.revision)
assert(current.length&&new Set(current).size===current.length&&current.includes(nav.defaultKey))

const routes=current.map(key=>key.split('@')).map(([id,v])=>'?id='+id+'&v='+v)
process.env.LEVELS=resolve(site,'levels')
const {preview}=await import('./serve.mjs')
const out=mkdtempSync('evidence/site-')
console.log(out)
const record={digest,visits:[],requests:[],errors:[],ok:false}
const server=preview(site)
let browser
try{
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  for(const path of allowed){
    const response=await fetch(origin+(path==='/index.html'?'/':path))
    assert.equal(response.status,200,path)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),readFileSync(resolve(site,path.slice(1))),path)
    if(path==='/index.html'||path.startsWith('/assets/'))
      assert.deepEqual(readFileSync(resolve(site,path.slice(1))),readFileSync(resolve('dist',path.slice(1))),path)
  }
  for(const path of ['/api/state','/diagnose/','/levels/'+current[0].replace('@','/')+'/solution.json'])
    assert.equal((await fetch(origin+path)).status,404)
  browser=await chromium.launch({channel:'msedge'})
  const page=await browser.newPage({serviceWorkers:'block'})
  page.on('pageerror',e=>record.errors.push(e.message))
  page.on('request',req=>{
    const url=new URL(req.url())
    record.requests.push(url.pathname)
    if(url.origin!==origin||!allowed.has(url.pathname==='/'?'/index.html':url.pathname))record.errors.push(url.pathname)
  })
  page.on('response',r=>{if(!r.ok())record.errors.push(r.status()+' '+r.url())})
  for(const [index,route] of [...routes,routes[0]].entries()){
    if(!index)await page.goto(origin+'/'+route)
    else await page.locator('nav a[href="'+route+'"]').click()
    await page.waitForSelector('canvas[data-ready]')
    assert.equal(page.url(),origin+'/'+route)
    assert.equal(await page.evaluate(()=>'observe' in window||!!document.querySelector('#physics-overlay,#step')),false)
    const links=await page.locator('nav a').evaluateAll(nodes=>nodes.map(node=>node.search))
    assert.deepEqual(links.slice().sort(),routes.slice().sort())
    const [id,version]=current[index%current.length].split('@')
    const level=JSON.parse(readFileSync(site+'/levels/'+id+'/'+version+'/level.json','utf8'))
    assert.equal(await page.locator('h1').textContent(),level.scene.title)
    record.visits.push({route,title:level.scene.title,links})
    await page.screenshot({path:out+'/'+index+'.png'})
  }
  assert.deepEqual(record.errors,[])
  record.ok=true
  console.log(digest,record.visits.length,'visits',record.requests.length,'requests OK')
} catch(error){
  record.errors.push(String(error))
  throw error
} finally{
  writeFileSync(out+'/results.json',JSON.stringify(record,null,2)+'\n')
  await browser?.close()
  server.close()
}
