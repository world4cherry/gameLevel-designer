// From workshop, after desk:build:
// node --import tsx workbench/repair-browser.mjs <two-round gallery rehearsal>
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {chromium} from 'playwright'
import {startDesk} from './server.ts'
import {opinionFields} from './shared/types.ts'

assert.equal(process.argv.length,3,'请提供两轮 gallery 返修演练目录')
const root=resolve(process.argv[2])
const read=name=>readFileSync(resolve(root,name),'utf8').replace(/^\uFEFF/,'')
const rounds=['new','repair','again'].map((name,i)=>{
  const {id:approved}=JSON.parse(read('decision-'+name+'/result.json'))
  const run=read('matrix-'+name+'.log').split(/\r?\n/)[0].trim()
  assert.match(approved,/^[a-f0-9]{64}$/)
  assert.match(run,/^evidence[\\/]suite-[\w-]+$/)
  return {approved,runs:[run],key:'gallery@'+(101+i)}
})
const {reason,reissue}=JSON.parse(read('reissue.json'))
assert.ok(reason?.trim()&&reissue)
const out=mkdtempSync(resolve(root,'desk-browser-'))
console.log(out)
const home=resolve(out,'test-home')
for(const name of ['rehearsal','archive']){
  cpSync(resolve(root,'review-home',name),resolve(home,name),{recursive:true})
}
const evidence={checks:[],errors:[],batches:[],source:'仅演练副本，体验为合成手记，未使用独立回执'}
const mark=name=>{console.log(name);evidence.checks.push(name)}
const save=()=>writeFileSync(resolve(out,'results.json'),JSON.stringify(evidence,null,2))
let browser,desk,page
const test=id=>page.getByTestId(id)
const shot=name=>page.screenshot({path:resolve(out,name+'.png'),fullPage:true})
async function openPage(key){
  const p=await browser.newPage({viewport:{width:1440,height:940}})
  p.setDefaultTimeout(30_000)
  p.on('pageerror',err=>evidence.errors.push(String(err)))
  await p.goto(desk.origin+'/desk/?key='+encodeURIComponent(key))
  await p.frameLocator('iframe').locator('canvas[data-ready="1"]').waitFor()
  await p.locator('.loading').waitFor({state:'hidden'})
  assert.equal(new URL(p.url()).searchParams.get('key'),key)
  return p
}
async function visit(i,extra={}){
  await page?.close()
  desk?.close()
  const {key,approved,runs}=rounds[i]
  desk=await startDesk({registry:resolve(root,'registry'),home,port:0,mode:'演练',qa:[],approved,runs,...extra})
  const state=desk.db.state()
  assert.equal(state.warning,undefined)
  const row=desk.db.item(key)
  assert.ok(!state.entries.some(e=>e.key===rounds[i-1].key))
  assert.equal(row.selfchecks.at(-1).result,'通过')
  assert.equal(row.author.at(-1).result,'通过')
  assert.equal(row.independent.at(-1).result,'阻塞')
  assert.equal(row.comparison.id,rounds[i-1].approved)
  assert.equal(row.comparison.key,rounds[i-1].key)
  assert.equal(row.comparison.reviews.length,1)
  evidence.batches.push({approved,key,batch:row.batch,status:row.status,run:runs[0],reissue:extra.reissue})
  page=await openPage(key)
  return row
}
async function download(id){
  const button=test(id)
  if(id==='export-previous')await button.locator('xpath=ancestor::details[1]/summary').click()
  const [file]=await Promise.all([page.waitForEvent('download'),button.click()])
  const json=JSON.parse(readFileSync(await file.path(),'utf8'))
  assert.equal(json.mode,'演练')
  return json.record
}
async function player(id,key){
  const link=id==='archive'?page.locator('details[open] > a[href^="/api/archive"]').first():test(id)
  const [p]=await Promise.all([page.waitForEvent('popup'),link.click()])
  try{
    await p.locator('canvas[data-ready="1"]').waitFor()
    const url=new URL(p.url())
    assert.equal(url.pathname,'/')
    assert.equal(url.searchParams.get('id')+'@'+url.searchParams.get('v'),key)
    assert.equal(await p.evaluate(()=>typeof window.observe),'undefined')
    if(id!=='blind-play')assert.notEqual(url.origin,desk.origin)
    assert.equal(await p.locator('.review,.catalog').count(),0)
  }finally{await p.close()}
}
async function compare(row){
  const {parent,repair,order}=row.submission.handoff
  const old=row.comparison.reviews[0]
  assert.equal(parent.batch,old.batch)
  assert.equal(parent.event,old.requestId)
  assert.equal(parent.approval,old.submission.id)
  assert.equal(parent.hash,old.submission.delivery)
  assert.equal(old.action,'退回')
  await page.getByRole('button',{name:'查看返修对照'}).click()
  const pair=await test('comparison').textContent()
  for(const value of [old.key,row.key,old.comment,old.requestId,'作者自检','集成复测','独立复验','人工意见'])
    assert.ok(pair.includes(value),value)
  const notes=test('repair-item')
  assert.ok(order.items.length)
  assert.equal(await notes.count(),order.items.length)
  for(const [i,r] of repair.items.entries()){
    const display=await notes.nth(i).textContent()
    for(const value of [order.items[i].symptom,r.id,r.cause,r.change,r.verification,...r.files])
      assert.ok(display.includes(value),value)
  }
  const changes=page.locator('.panel .change')
  await changes.first().waitFor({state:'attached'})
  const diff=desk.c.diff(old.key,row.key).filter(c=>c.kind!=='未变')
  assert.ok(diff.some(c=>c.before!==c.after&&!c.path.startsWith('版本')))
  const actual=await changes.allTextContents()
  for(const c of diff)assert.ok(actual.some(s=>[c.path,c.before,c.after].every(text=>s.includes(text))))
  await shot('pair-'+row.key)
  await notes.first().locator('summary').click()
  await notes.first().scrollIntoViewIfNeeded()
  await shot('response-'+row.key)
  await notes.first().locator('summary').click()
  await player('old-play',old.key)
  assert.deepEqual(await download('export-previous'),old)
  await player('archive',old.key)
  await test('overview').click()
  mark('paired-return-diff-archive-export-'+row.key)
}
const fill=(p,name,value)=>p.locator('[name="'+name+'"]').fill(value)
async function draft(p,comment){
  await p.getByTestId('return').click()
  await fill(p,'operator','演练人员')
  await fill(p,'comment',comment)
  for(const name of ['steps','expected','actual'])await fill(p,name,'演练复查 '+name)
  await p.getByTestId('notes').locator('summary').click()
  for(const topic of opinionFields)await fill(p,topic,'合成手记 · '+topic)
  for(const [name,value] of Object.entries({device:'演练设备',operations:'3',attempts:'1',undo:'0',seconds:'34.5'}))
    await fill(p,name,value)
}
try{
  browser=await chromium.launch({channel:'msedge'})
  const first=await visit(1)
  assert.equal(first.status,'已退回')
  assert.equal(await test('sign').count(),0)
  assert.deepEqual(await download('export'),first.reviews[0])
  await compare(first)
  const row=await visit(2)
  assert.equal(row.status,'待验收')
  assert.ok(await test('sign').isDisabled())
  assert.ok((await page.locator('.actions').textContent()).includes('独立复验未完整通过'))
  assert.deepEqual(row.comparison.reviews,[first.reviews[0]])
  await player('blind-play',row.key)
  await compare(row)
  await draft(page,'取消操作')
  page.once('dialog',d=>d.accept())
  await page.getByRole('button',{name:'取消',exact:true}).click()
  await page.locator('dialog[open]').waitFor({state:'hidden'})
  assert.equal(desk.db.item(row.key).reviews.length,0)
  mark('no-hint-player-cancel-no-decision')
  const stale=await openPage(row.key)
  await draft(stale,'旧窗口保留意见')
  await draft(page,'合成退回意见')
  await test('submit-decision').click()
  await page.locator('.locked').waitFor()
  const [conflict]=await Promise.all([
    stale.waitForResponse(response=>response.url()===desk.origin+'/api/decision'),
    stale.getByTestId('submit-decision').click()
  ])
  assert.equal(conflict.status(),409)
  await stale.locator('dialog [role=alert]').filter({hasText:'未提交的意见'}).waitFor()
  assert.equal(await stale.locator('[name="comment"]').inputValue(),'旧窗口保留意见')
  assert.equal(await stale.locator('[name="挑战"]').inputValue(),'合成手记 · 挑战')
  await stale.close()
  await page.reload()
  await test('experience').locator('summary').click()
  const notes=await test('experience').innerText()
  for(const value of ['未知','34.5','负责人手记','合成手记 · 挑战'])assert.ok(notes.includes(value))
  await shot('experience')
  const returned=await download('export')
  assert.equal(returned.action,'退回')
  assert.equal(returned.previous,first.batch)
  assert.equal(returned.comment,'合成退回意见')
  assert.deepEqual(returned.roles,{selfcheck:'通过',integration:'通过',independent:'阻塞'})
  assert.deepEqual(returned.experience,{key:row.key,source:'负责人手记',device:'演练设备',
    operations:3,attempts:1,undo:0,reset:null,seconds:34.5,
    opinions:Object.fromEntries(opinionFields.map(topic=>[topic,'合成手记 · '+topic]))})
  mark('stale-window-guard-reload-experience-export')
  const next=await visit(2,{reason,reissue})
  assert.notEqual(next.batch,row.batch)
  assert.equal(next.status,'待验收')
  assert.equal(next.reviews.length,0)
  assert.equal(next.author.at(-1).run,row.author.at(-1).run)
  assert.equal(next.author.at(-1).reissue.originalHash,row.author.at(-1).reportHash)
  assert.ok(await test('sign').isDisabled())
  assert.deepEqual(await download('export-previous'),returned)
  await test('reports').click()
  const reports=await page.locator('.panel').textContent()
  for(const text of [reason,'结论对照',row.author.at(-1).reportHash,next.author.at(-1).reportHash])
    assert.ok(reports.includes(text),text)
  await shot('reissue')
  mark('reissue-same-run-new-batch-history-only')
  assert.deepEqual(evidence.errors,[])
}catch(err){
  evidence.failure=String(err.stack)
  if(page&&!page.isClosed())await shot('failure').catch(()=>{})
  throw err
}finally{
  save()
  await browser?.close()
  desk?.close()
}
