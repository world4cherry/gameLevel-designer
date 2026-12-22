import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {mkdtempSync,writeFileSync,existsSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {startBatchDesk} from '../workbench/batch/server.ts'

const [stage,path]=process.argv.slice(2)
assert.ok(['original','repair','verify'].includes(stage)&&path)
const dir=resolve(path),out=mkdtempSync(join(dir,'desk-'+stage+'-'))
const options={config:join(dir,'desk.json'),home:join(dir,'desk-home'),mode:'演练'}
const desk=await startBatchDesk(options,0)
const url=desk.origin+'/api/batch-'
let browser,page
const report=[]
try{
  browser=await chromium.launch({channel:'msedge'})
  page=await browser.newPage({viewport:{width:1420,height:930}})
  page.setDefaultTimeout(45000)
  const id=name=>page.getByTestId('batch-'+name)
  const state=async()=>await (await page.request.get(url+'state')).json()
  const capture=async name=>{
    await page.screenshot({path:join(out,name+'.png'),fullPage:true})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  const post=async(data,status=409)=>{
    const r=await page.request.post(url+'change',{data,headers:{Origin:desk.origin,'X-Workbench':'1'}})
    assert.equal(r.status(),status)
  }
  const act=async(action,note)=>{
    console.log(action,new Date().toISOString())
    await id(action).click()
    if(note)await id('note').fill(note)
    const wait=page.waitForResponse(r=>r.url()===url+'change',{timeout:900000})
    await id('confirm').click()
    const resp=await wait,next=await resp.json()
    assert.equal(resp.status(),200,next.error)
    await id('busy').waitFor({state:'hidden'})
    report.push({action,status:next.batches.map(b=>[b.id,b.status,b.pause,b.rows.map(r=>r.status)]),events:next.events.length})
    console.log(report.at(-1))
    return next
  }
  await page.goto(desk.url)
  await id('select').waitFor()
  let s=await state()
  assert.equal(s.mode,'演练')
  assert.equal((await page.request.get(url+'state',{headers:{Origin:'https://example.org'}})).status(),403)
  assert.equal((await page.request.get(desk.origin+'/desk.json')).status(),404)
  assert.equal((await page.request.get(url+'image?proof=none')).status(),409)
  assert.equal((await page.request.post(url+'change',{data:{}})).status(),409)
  assert.ok(s.batches.every(b=>!b.problem),JSON.stringify(s.batches.map(b=>b.problem)))
  const first=s.batches[0]
  assert.deepEqual(first.rows.map(r=>r.key),['lab@1','lab@2'])
  if(stage==='original'){
    if(first.canRun){
      await post({action:'approve',token:s.token,batch:first.id,key:'lab@1'})
      await id('limit').fill('1')
      await id('run').click()
      await id('cancel').click()
      assert.equal((await state()).token,s.token)
      s=await act('run')
    }
    if(s.batches[0].rows[1].status==='pending'){
      assert.equal(s.batches[0].pause,'limit')
      assert.equal(s.batches[0].rows[0].status,'passed')
      await capture('paused')
      await id('limit').fill('')
      s=await act('resume')
    }
    const [one,two]=s.batches[0].rows
    assert.deepEqual([one.status,two.status],['passed','failed'])
    assert.equal(one.history.length,1)
    assert.equal(two.cases.filter(c=>c.status==='failed').length,2)
    await id('item-lab@2').click()
    await id('cases').click()
    await capture('failures')
    if(two.decision==='pending'){
      assert.ok(await id('approve').isDisabled())
      await post({action:'approve',token:s.token,batch:first.id,key:two.key})
      await id('return').click()
      assert.ok(await id('confirm').isDisabled())
      await id('cancel').click()
      assert.equal((await state()).token,s.token)
      const stale=s.token
      s=await act('return','自动演练 · 双端意图与实际移动结果不符，请新建修订后重交')
      await post({action:'reopen',note:'旧页',batch:first.id,key:two.key,token:stale})
    }
    assert.equal(s.batches[0].rows[1].decision,'returned')
    const event=page.waitForEvent('download')
    await id('feedback').click()
    const download=await event,dest=join(dir,'run','feedback.json')
    await download.saveAs(join(out,'feedback.json'))
    const buf=readFileSync(join(out,'feedback.json'))
    if(existsSync(dest))assert.deepEqual(buf,readFileSync(dest))
    else writeFileSync(dest,buf,{flag:'wx'})
  }
  if(stage!=='original'){
    assert.equal(s.batches.length,2)
    assert.equal(first.rows[1].decision,'returned')
    assert.deepEqual(first.rows[1].actions,[])
    const old=first.rows[1].events[0]
    assert.equal(old.action,'return')
    await id('select').selectOption('repair')
    if(stage==='repair'&&s.batches[1].canRun)s=await act('run')
    const [row]=s.batches[1].rows
    assert.equal(row.key,'lab@3')
    assert.deepEqual(row.previous,{batch:'original',key:'lab@2'})
    assert.deepEqual([row.status,row.history.length,row.cases.length,row.images.length,row.objects.length],['passed',1,8,4,2])
    assert.ok(row.cases.every(c=>c.status==='passed'))
    assert.equal(await id('select').inputValue(),'repair')
    await page.waitForFunction(()=>document.images.length===8&&Array.from(document.images).every(i=>i.naturalWidth>0))
    await capture('pictures')
    await id('objects').click()
    await capture('objects')
    await id('version').click()
    await id('previous').click()
    assert.equal(await id('select').inputValue(),'original')
    assert.equal(await id('item-lab@2').getAttribute('aria-pressed'),'true')
    await id('select').selectOption('repair')
    if(stage==='repair'){
      if(s.events.length===1)s=await act('approve','自动演练 · 复核功能记录')
      if(s.events.length===2)s=await act('reopen','自动演练 · 检查重开保留复核历史')
      if(s.events.length===3)s=await act('approve','自动演练 · 重开后复核')
    }
    assert.deepEqual(s.events[0],old)
    assert.deepEqual(s.events.map(e=>e.action),['return','approve','reopen','approve'])
    assert.deepEqual(s.batches[1].rows[0].axes,{technical:'passed',functional:'passed',art:'review',
      experience:'pending',device:'pending',release:'blocked'})
    await id('history').click()
    await capture('decisions')
    for(const [width,height] of [[1280,720],[390,844],[360,800],[430,932]]){
      await page.setViewportSize({width,height})
      await capture('history-'+width)
    }
    assert.equal((await state()).token,s.token)
    report.push({action:'check',old:old.proof,events:s.events.length,retained:true})
  }
  writeFileSync(join(out,'result.json'),JSON.stringify({stage,edge:browser.version(),report,state:s},null,2))
  console.log(out)
}catch(e){
  console.error((await page?.locator('body').innerText())?.slice(0,700))
  throw e
}finally{
  await browser?.close()
  desk.close()
}
