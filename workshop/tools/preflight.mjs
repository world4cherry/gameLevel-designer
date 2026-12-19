import assert from 'node:assert/strict'

// Count registrations in the actual browser, including those removed through AbortSignal.
async function listeners(cdp) {
  const counts={}
  for(const expression of ['window','document','document.querySelector("canvas")','document.querySelector("#pause")']){
    const {result:{objectId}}=await cdp.send('Runtime.evaluate',{expression})
    const {listeners}=await cdp.send('DOMDebugger.getEventListeners',{objectId,depth:1})
    for(const {type} of listeners){
      const key=expression+'/'+type
      counts[key]=(counts[key]??0)+1
    }
    await cdp.send('Runtime.releaseObject',{objectId})
  }
  return counts
}

export async function preflight({check,test,ready,read,load,obj,fixture,on,toggle,dir,pointer,success}){
  for(const touch of [false,true]) await check('surface-snap',touch,async(p,record)=>{
    const floor={...obj('surface',0,[],-.25),size:[8,.5,7],physics:{type:'fixed'}}
    const anchor=[1,.1,0]
    const book={id:'item',prefab:'book@1',position:[-1,.1,0],rotation:[0,30,0],
      physics:{type:'dynamic'},behaviors:[{type:'drag',plane:'XZ',lift:touch?.2:0},
        {type:'snap',position:anchor,radius:.3,rotation:[0,0,0],lock:true}]}
    await load(p,fixture([floor,book],{type:'hold',seconds:.5,child:{type:'at',target:'item',position:anchor,tolerance:0}}))
    await p.waitForFunction(()=>window.observe().tick>=120)
    const before=await read(p),io=await pointer(p,touch)
    await io.drag(before.screen.item,before.width*2)
    await io.up()
    await success(p)
    const {frames}=await read(p)
    const last=frames.at(-1).objects[1]
    assert(last.locked&&!last.dragging)
    assert.deepEqual(last.rotation,[0,0,0])
    record.firstLock=frames.find(f=>f.objects[1].locked).tick
    record.firstEvent=frames.find(f=>f.events).tick
    assert.equal(record.firstEvent-record.firstLock,29)
  })
  await check('sound',false,async(p,record)=>{
    const cdp=await p.context().newCDPSession(p)
    const nodes=[]
    cdp.on('WebAudio.audioNodeCreated',({node})=>nodes.push(node.nodeType))
    await cdp.send('WebAudio.enable')
    await load(p,fixture([obj('target',0,[toggle])],on))
    const count=()=>nodes.filter(n=>n.includes('Oscillator')).length
    assert.equal(count(),0)
    await p.click('#sound')
    await p.waitForTimeout(400)
    record.enabled=count()
    assert(record.enabled>0)
    await p.click('#sound')
    await p.mouse.click(...(await read(p)).screen.target)
    await success(p)
    record.muted=count()
    assert.equal(record.muted,record.enabled)
    assert.equal(await p.getAttribute('#sound','aria-pressed'),'false')
  })
  await check('lifecycle',false,async(p,record)=>{
    await p.goto(test+'?id=lab&v=1')
    await ready(p)
    const cdp=await p.context().newCDPSession(p)
    const origin=await p.evaluate(()=>performance.timeOrigin)
    record.listeners=await listeners(cdp)
    assert.equal(record.listeners['document.querySelector("canvas")/pointerdown'],1)
    record.samples=[]
    const baseline=new Map()
    async function verify(v){
      await ready(p)
      // Ready counts draws. The first physics step populates Rapier's query
      // pipeline, so the drops' shadow meshes can still be absent at tick 0.
      await p.waitForFunction(()=>window.observe().tick>0,undefined,{timeout:3000})
      const {frames,resources,input,pauses,presentation,tick,supports}=await read(p)
      assert.equal(Object.keys(supports).length,v)
      record.samples.push({v,tick,...resources})
      if(!baseline.has(v)) baseline.set(v,resources)
      assert.deepEqual(resources,baseline.get(v))
      assert.equal(frames[0].objects.length,v+1)
      assert.equal(input.length+pauses.length+presentation.history.length,0)
      assert.equal(await p.evaluate(()=>performance.timeOrigin),origin)
      assert.deepEqual(await listeners(cdp),record.listeners)
      assert.equal(await p.locator('dialog[open],#particles i').count(),0)
    }
    await verify(1)
    for(let i=0;i<20;i++){
      const v=2-i%2
      await p.locator('nav a').nth(v-1).click()
      await verify(v)
      await p.click('#reset')
      await verify(v)
    }
  })
  await check('interrupted-load',true,async p=>{
    await p.goto(test)
    await ready(p)
    let release,started
    const held=new Promise(resolve=>{release=resolve})
    const pending=new Promise(resolve=>{started=resolve})
    await p.route('**/levels/lab/2/level.json',async route=>{
      started()
      await held
      await route.fulfill({json:{schemaVersion:99}}).catch(()=>{})
    },{times:1})
    try {
      await p.locator('nav a').last().tap()
      await Promise.race([pending,p.waitForTimeout(2000).then(()=>{throw Error('request did not start')})])
      await p.tap('#reset')
      await ready(p)
    } finally {release()}
    await p.waitForTimeout(300)
    assert.equal((await read(p)).frames[0].objects.length,3)
    assert.equal(await p.locator('dialog[open]').count(),0)
    await p.goBack()
    await ready(p)
    assert.equal((await read(p)).frames[0].objects.length,2)
  })
  await check('model-retry',true,async p=>{
    await p.route('**/models/*.glb',r=>r.fulfill({body:'invalid'}),{times:1})
    await p.goto(test+'?id=gallery&v=1')
    await p.waitForSelector('dialog[open]')
    assert.match(await p.innerText('dialog'),/模型校验失败/)
    await p.tap('#action')
    await ready(p)
    const first=await read(p)
    await p.tap('#reset')
    await ready(p)
    assert.deepEqual((await read(p)).resources,first.resources)
    assert.equal(await p.locator('dialog[open]').count(),0)
  })
  await check('short-motion',false,async p=>{
    const motion={target:'target',to:[1.1,.5,0],seconds:.4,finish:{axis:'x',direction:1,line:1}}
    await load(p,fixture([obj('target',0,[toggle])],on,{motion}))
    await p.mouse.click(...(await read(p)).screen.target)
    await p.waitForSelector('dialog[open]')
    assert.match(await p.innerText('dialog'),/尾端未越过终点/)
    assert.equal(await p.locator('canvas[data-ready]').count(),0)
  })
  await check('viewport',true,async(p,record)=>{
    await p.goto(test)
    await ready(p)
    record.sizes=[]
    for(const [width,height] of [[360,800],[390,844],[430,932],[1280,720]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      const metrics=await p.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect()
        const contained=['#sound','#pause','#reset','main','footer','nav'].every(s=>{
          const r=rect(s)
          return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight
        })
        return {contained,innerWidth,canvas:rect('canvas').width,visual:visualViewport.width,
          scroll:scrollX+scrollY,visible:window.observe().visible.orb,
          gap:rect('.bar').left-rect('.brand').right}
      })
      record.sizes.push({width,height,...metrics})
      await p.screenshot({path:dir+'/viewport-'+width+'.png'})
      assert(metrics.contained&&metrics.visible&&metrics.scroll===0&&metrics.gap>=0&&metrics.canvas===width,
        JSON.stringify(metrics))
    }
  })
}
