import {createHash} from 'node:crypto'
import {readFileSync as read,writeFileSync as write,cpSync as cp,mkdtempSync,readdirSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
// QA only. Run on the same tested extraction, outside any Git worktree.
assert(process.argv.length===3,'node check-author-player.mjs <tested author directory>')
const root=resolve(process.argv[2])
const home=resolve(root,'..')
const {chromium}=await import(pathToFileURL(join(root,'node_modules/playwright/index.mjs')))
const {preview}=await import(pathToFileURL(join(root,'tools/play.mjs')))
const hash=data=>createHash('sha256').update(data).digest('hex')
const detached=mkdtempSync(join(home,'独立交付-'))
const transcript=JSON.parse(read(root+'-cli.json'))
console.log(detached)
const results={root,runtime:readdirSync(join(root,'runtime/dist/assets')).map(n=>hash(read(join(root,'runtime/dist/assets',n)))),runs:[]}
const browser=await chromium.launch({channel:'msedge'})
try{
for(const [id,revision] of [['lab',1],['gallery',1]]){
  const key=id+'@'+revision, path='levels/'+id+'/'+revision
  const project=join(root,'projects',id),dir=join(project,'data',path)
  const art=existsSync(join(dir,'art.json')) ? JSON.parse(read(join(dir,'art.json'))) : undefined
  const o={root,id,revision}
  const p=await preview(o)
  const run={id,revision,player:[],requests:0,nofiles:0,events:[],errors:[],sizes:[]}
  results.runs.push(run)
  console.log(key,p.url)
  const page=await browser.newPage({viewport:{width:960,height:820}})
  page.setDefaultTimeout(14000)
  page.on('pageerror',e=>run.errors.push(String(e)))
  // GLB textures use browser-owned Blob URLs. Bind them to the actual
  // preview/site origin, or to the specific exported offline document.
  const origins=new Set()
  const allowLocal=url=>{
    const u=new URL(url)
    assert.equal(u.protocol,'http:')
    assert.equal(u.hostname,'127.0.0.1')
    origins.add(u.origin)
  }
  allowLocal(p.url)
  allowLocal(p.gameUrl)
  let file
  function allowed(url,parent){
    const u=new URL(url)
    if(u.protocol==='blob:'){
      if(!/^blob:(?:null|http:\/\/127\.0\.0\.1:\d+)\/[a-f0-9-]{36}$/.test(url)||!parent)return false
      const owner=new URL(parent)
      return u.origin==='null'?owner.protocol==='file:'&&owner.pathname===file:
        origins.has(u.origin)&&owner.origin===u.origin
    }
    return u.protocol==='file:'?u.host===''&&u.pathname===file:
      u.protocol==='http:'&&origins.has(u.origin)
  }
  assert(!allowed('https://example.org/',p.url))
  assert(!allowed('blob:null/00000000-0000-0000-0000-000000000000',p.url))
  assert(!allowed('blob:'+new URL(p.url).origin+'/00000000-0000-0000-0000-000000000000','https://example.org/'))
  run.localBlobs=0
  page.on('request',r=>{
    run.requests++
    const url=r.url(),blob=url.startsWith('blob:')
    if(!allowed(url,blob?r.frame().url():undefined))run.errors.push('foreign URL '+url)
    else if(blob)run.localBlobs++
  })
  page.on('response',r=>{ if(!r.ok())run.errors.push(r.status()+' '+r.url()) })
  const ready=async frame=>{
    await frame.locator('canvas[data-ready]').waitFor()
    assert.equal(await frame.locator('nav a').count(),1)
    assert.equal(await frame.locator('nav a').getAttribute('href'),'?id='+id+'&v='+revision)
    assert.equal(await frame.locator('#step,#physics-overlay,#view-reset').count(),0)
    assert.equal(await frame.locator('body').evaluate(()=>'observe' in window),false)
    return frame.locator('h1').innerText()
  }
  const scope=async base=>{
    for(const name of ['solution.json','acceptance.json','layout.json','resources.json','preview.webp']){
      assert.equal((await fetch(base+path+'/'+name)).status,404)
      run.nofiles++
    }
    for(const name of ['start.mjs','selfcheck','evidence','api/state','manifest.json']){
      assert.equal((await fetch(base+name)).status,404)
      run.nofiles++
    }
    const allowed = [path+'/level.json']
    if(art)allowed.push(path+'/art.json',...art.assets.map(a=>'models/'+a.sha256+'.glb'))
    for(const name of allowed){
      const r=await fetch(base+name)
      assert.equal(r.status,200)
      assert.deepEqual(Buffer.from(await r.arrayBuffer()),read(join(project,'data',name)))
    }
    run.publicBytes=allowed.length
  }
  async function win(label){
    await page.waitForTimeout(1850)
    await page.mouse.move(195,422)
    await page.mouse.down()
    for(let i=1;i<=25;i++){
      await page.mouse.move(195+4.2*i,422)
      await page.waitForTimeout(18)
    }
    await page.mouse.up()
    await page.waitForTimeout(1700)
    await page.screenshot({path:join(detached,id+'-'+label+'.png')})
    await page.locator('dialog[open]').waitFor({timeout:2500})
    assert.equal(await page.locator('dialog h2').innerText(),'挑战成功！')
    await page.locator('#action').click()
    await ready(page)
    run.events.push(label)
  }
  let server
  try{
    await page.goto(p.url)
    const frame=page.frameLocator('iframe')
    let text=await ready(frame)
    for(const size of ['390 × 844','360 × 800','430 × 932','1280 × 720']){
      await page.selectOption('select',size)
      await page.waitForTimeout(250)
      await ready(frame)
      assert.equal(await frame.locator('body').evaluate(()=>innerWidth+' × '+innerHeight),size)
      run.sizes.push(size)
    }
    await page.screenshot({path:join(detached,id+'.png')})
    await page.click('#reset')
    await ready(frame)
    await page.click('#reload')
    await ready(frame)
    run.player.push(['preview',text])
    await scope(p.gameUrl)
    const event=transcript.find(e=>e.command[0]==='export'&&e.result?.key===key&&e.exit===0)
    const directory=join(detached,id)
    cp(event.result.directory,directory,{recursive:true})
    const game={directory,html:join(directory,'game.html'),site:join(directory,'site'),start:join(directory,'start.mjs'),hash:event.result.hash}
    for(const n of ['index.html',...readdirSync(join(root,'runtime/dist/assets')).map(n=>'assets/'+n)])
      assert.deepEqual(read(join(game.site,n)),read(join(root,'runtime/dist',n)))
    assert.equal(hash(read(join(game.directory,'manifest.json'))),game.hash)
    const manifest=JSON.parse(read(join(game.directory,'manifest.json')))
    for(const row of manifest.files)assert.equal(hash(read(join(game.directory,row.path))),row.sha256)
    run.output=game
    await page.setViewportSize({width:390,height:844})
    await page.goto(p.gameUrl)
    await ready(page)
    await win('preview')
    const offline=pathToFileURL(game.html).href
    file=new URL(offline).pathname
    await page.goto(offline)
    const title=await ready(page)
    await win('offline')
    assert.equal(title,text)
    await page.locator('#reset').click()
    await ready(page)
    await page.locator('nav a').click()
    await ready(page)
    run.player.push(['offline',title])
    server=spawn(process.execPath,[game.start],{stdio:['ignore','pipe','inherit']})
    const [port]=await once(server.stdout,'data')
    const site=port.toString().trim()
    allowLocal(site)
    await scope(site)
    await page.goto(site)
    assert.equal(await ready(page),text)
    await win('site')
    await page.locator('nav a').click()
    await ready(page)
    run.player.push(['site',text])
    assert.deepEqual(run.errors,[])
    console.log(run.player,run.sizes,run.requests,run.nofiles)
  }finally{
    server?.kill()
    p.close()
    await page.close()
  }
}
results.ok=true
}finally{
  write(join(detached,'results.json'),JSON.stringify(results,null,2))
  await browser.close()
}
