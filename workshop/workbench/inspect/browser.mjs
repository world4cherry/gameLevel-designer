// A09.3 exercises controls via the browser. The read-only observer is a
// display consistency oracle here, never the independent T01/T02 verdict.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function inspectCheck(page,out){
  const evidence={}
  const player=page.getByTestId('player')
  const panel=page.locator('.ri[data-tick]')
  const controls=panel.locator('.ri-controls')
  const button=(name)=>controls.getByRole('button',{name,exact:true})
  const tab=(name)=>panel.locator('.ri-switch').getByRole('button',{name,exact:true})
  const shot=name=>page.screenshot({path:join(out,'inspect-'+name+'.png')})
  const game=async()=>await (await player.elementHandle()).contentFrame()
  const mode=async id=>{
    let message=''
    page.once('dialog',async d=>{message=d.message(); await d.accept()})
    await page.getByTestId(id).click()
    assert.match(message,/重新开始/)
  }
  const ready=async(id,v)=>{
    await page.waitForFunction(([id,v])=>{
      const doc=document.querySelector('iframe')?.contentDocument
      const s=doc?.defaultView?.observe?.(-2)
      return s?.diagnostics.id===id && s.diagnostics.revision===v && s.tick>=8 &&
        document.querySelector('.ri[data-tick]') && !document.querySelector('.loading')
    },[id,v])
    return game()
  }
  const target=async ([x,y])=>player.evaluate((frame,[x,y])=>{
    const r=frame.getBoundingClientRect()
    return [r.left+r.width*x/frame.contentWindow.innerWidth,r.top+r.height*y/frame.contentWindow.innerHeight]
  },[x,y])
  const drag=async(a,b)=>{
    await page.mouse.move(...await target(a))
    await page.mouse.down()
    try {
      for(let i=1;i<=12;i++){
        await page.mouse.move(...await target(a.map((v,k)=>v+(b[k]-v)*i/12)))
        await page.waitForTimeout(24)
      }
    }finally{await page.mouse.up()}
  }
  const save=()=>writeFileSync(join(out,'inspect.json'),JSON.stringify(evidence,null,2))
  try{
    await mode('diagnose')
    const desk=await ready('L01',6)
    await panel.getByLabel('按标签筛选').selectOption('book')
    await panel.getByLabel('检查对象').selectOption('book-red')
    await button('碰撞体').click()
    await desk.locator('#physics-overlay').waitFor({state:'visible'})
    const first=await desk.evaluate(()=>window.observe(-2))
    assert.equal(first.frames.length,1)
    assert.deepEqual(first.draws,[])
    const [x,y]=first.screen['book-red']
    await drag([x,y],[x-36,y-19])
    await drag([15,240],[97,270])
    await page.mouse.wheel(0,-70)
    await page.waitForTimeout(250)
    evidence.samples=await panel.evaluate(node=>new Promise(resolve=>{
      const log=[]
      const observer=new MutationObserver(()=>{
        log.push({at:performance.now(),tick:Number(node.dataset.tick)})
      })
      observer.observe(node,{attributes:true,attributeFilter:['data-tick']})
      setTimeout(()=>{observer.disconnect();resolve(log)},1600)
    }))
    assert.ok(evidence.samples.length>=4)
    evidence.maxMs=Math.max(...evidence.samples.slice(1).map((s,i)=>s.at-evidence.samples[i].at))
    assert.ok(evidence.maxMs<=500)
    await button('暂停').click()
    const paused=await desk.evaluate(()=>window.observe(-2))
    assert.ok(paused.paused && Math.abs(paused.orbit.yaw)>1)
    assert.ok(paused.input.length<=1)
    assert.equal(Number(await panel.getAttribute('data-tick')),paused.tick)
    const obj=s=>s.frames[0].objects.find(o=>o.id==='book-red')
    assert.ok(Math.hypot(...obj(paused).position.map((p,i)=>p-obj(first).position[i]))>.01)
    const coords=a=>a.map(v=>+v.toFixed(4)).join(' · ')
    const text=await panel.innerText()
    for(const vector of [obj(paused).position,obj(paused).rotation,paused.screen['book-red']]) assert.ok(text.includes(coords(vector)))
    assert.match(text,/m\/s/)
    await panel.locator('summary').click()
    assert.ok((await panel.innerText()).includes(coords(obj(paused).colliders[0].size)))
    evidence.desk={tick:paused.tick,orbit:paused.orbit,initial:obj(first),final:obj(paused),screen:paused.screen['book-red']}
    await shot('paused')
    await button('继续').click()
    await shot('rotated')

    await page.getByTestId('level-L02@6').click()
    const train=await ready('L02',6)
    await button('检测区').click()
    await button('碰撞体').click()
    await train.locator('#inspection-overlay').waitFor()
    const layers=await train.evaluate(()=>['physics-overlay','inspection-overlay'].map(id=>{
      const c=document.getElementById(id)
      return {id,input:getComputedStyle(c).pointerEvents,painted:c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x>0)}
    }))
    assert.ok(layers.every(l=>l.input==='none' && l.painted))
    await tab('检测区').click()
    const area=await panel.locator('.ri-zone').innerText()
    for(const name of ['track','rock','crate','log']) assert.ok(area.includes(name))
    await tab('规则树').click()
    assert.match(await panel.innerText(),/区内数量 track/)
    const check=await train.evaluate(()=>window.observe(-2).diagnostics.blockers.find(x=>x.type==='countInZone'))
    assert.equal(check.actual,3)
    assert.equal(check.expected.value,0)
    assert.ok((await panel.innerText()).includes(check.reason))
    evidence.train={layers,area,check}
    await shot('zones')
    await button('碰撞体').click()
    await train.locator('#physics-overlay').waitFor({state:'hidden'})
    await train.locator('#inspection-overlay').waitFor()
    await button('检测区').click()
    await train.locator('#inspection-overlay').waitFor({state:'detached'})

    await page.getByLabel('目录分组').selectOption('lab')
    await page.getByTestId('level-lab@1').click()
    const lab=await ready('lab',1)
    await lab.waitForFunction(()=>window.observe(-2).tick>=90)
    const initial=await lab.evaluate(()=>window.observe(-2))
    const [u,v]=initial.screen.orb
    await drag([u,v],[u+2.6*initial.width,v])
    await lab.waitForFunction(()=>window.observe(-2).frames[0].elapsed>0)
    await button('暂停').click()
    const read=()=>lab.evaluate(()=>{
      const s=window.observe(-2)
      return {tick:s.tick,elapsed:s.detail.actual,total:s.detail.expected,paused:s.paused,
        position:s.frames[0].objects.find(o=>o.id==='orb').position}
    })
    const before=await read()
    assert.ok(before.paused && before.elapsed>0 && before.elapsed<before.total)
    await page.waitForTimeout(2050)
    assert.deepEqual(await read(),before)
    await button('单步').click()
    const after=await read()
    assert.equal(after.tick,before.tick+1)
    assert.equal(after.elapsed,before.elapsed+1)
    assert.equal(Number(await panel.getAttribute('data-tick')),after.tick)
    await shot('single')
    await button('继续').click()
    await lab.waitForFunction(tick=>window.observe(-2).tick>tick,after.tick)
    const resumed=await lab.evaluate(()=>{
      const s=window.observe(-1), p=s.pauses.at(-1)
      return {elapsed:(s.tick-p.tick)*s.dt*1000,real:s.frames[0].time-p.time}
    })
    assert.ok(resumed.elapsed<=resumed.real+20)
    evidence.hold={before,after,resumed}

    await page.getByLabel('目录分组').selectOption('current')
    await page.getByTestId('level-L01@6').click()
    await ready('L01',6)
    // Simulate a detached observer on this test page only. No game code or
    // host files are changed. An old readout must not survive the reload.
    const route=/\/diagnose\/\?id=L01&v=6$/
    const unavailable=r=>r.fulfill({status:200,contentType:'text/html',body:'<canvas data-ready="1"></canvas>'})
    await page.route(route,unavailable)
    try{
      await page.getByTestId('reset').click()
      await page.getByText(/诊断不可用或数据已过期/).waitFor()
      assert.equal(await panel.count(),0)
      evidence.stale=true
      await shot('stale')
    }finally{await page.unroute(route,unavailable)}
    await mode('play')
    await page.frameLocator('iframe').locator('canvas[data-ready]').waitFor()
    assert.equal(await (await game()).evaluate(()=>typeof window.observe),'undefined')
    assert.equal(await panel.count(),0)
    evidence.release=true
    return evidence
  }catch(error){
    evidence.error=String(error)
    await shot('failure').catch(()=>{})
    throw error
  }finally{save()}
}
