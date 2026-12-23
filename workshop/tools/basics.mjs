// Development integration checks. No production levels are written or modified here.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {preview,browserReady} from './serve.mjs'
import {preflight} from './preflight.mjs'

const dir = 'evidence/basics-'+Date.now()
mkdirSync(dir,{recursive:true})
console.log(dir)
const browser = await chromium.launch({channel:'msedge'})
const servers = [preview('dist'),preview('dist-test')]
const [release,test] = await Promise.all(servers.map(async s=>{
  await browserReady(s)
  return 'http://127.0.0.1:'+s.address().port+'/'
}))
const results = {browser:browser.version(),cases:[]}
for(const build of ['dist','dist-test']){
  results[build] = execFileSync(process.execPath,['tools/hash.mjs',build,dir+'/'+build+'.tsv'],
    {encoding:'utf8',env:{...process.env,CHECK:'0'}}).split(' ')[0]
}
const read = p => p.evaluate(()=>window.observe())
const ready = p => p.waitForSelector('canvas[data-ready]',{timeout:12000})
const success = p => p.locator('dialog[open] h2').filter({hasText:'挑战成功'}).waitFor()
const item = (state,id) => state.frames.at(-1).objects.find(o=>o.id===id)
const button = (p,id,touch) => touch ? p.tap('#'+id) : p.click('#'+id)
const obj = (id,x,behaviors=[],y=.5,z=0) => ({
  id,prefab:'box@1',size:[1,1,1],position:[x,y,z],physics:{type:'kinematic'},behaviors
})
const fixture = (objects,winCondition,feedback={}) => ({
  id:'probe.m1',revision:1,schemaVersion:1,seed:42,
  scene:{template:'studio@1',gravity:[0,-9.81,0],title:'输入检测',task:'测试通用能力'},
  objects, zones:[],winCondition,onWin:[{type:'showSuccess',...feedback}]
})
const toggle = {type:'click',action:'toggle'}
const on = {type:'compare',target:'target',property:'on',op:'==',value:true}
async function load(p,level) {
  await p.route('**/levels/probe.m1/1/level.json',r=>r.fulfill({json:level}))
  await p.goto(test+'?id=probe.m1&v=1')
  await ready(p)
}
async function check(name,touch,run) {
  if(process.env.BROWSER_CASE && name!==process.env.BROWSER_CASE) return
  const p = await browser.newPage({viewport:touch?{width:390,height:844}:{width:1280,height:720},
    isMobile:touch,hasTouch:touch,serviceWorkers:'block'})
  p.setDefaultTimeout(8000)
  const record = {name,mode:touch?'touch':'mouse',errors:[],requests:[]}
  results.cases.push(record)
  const key = record.mode+'-'+name
  p.on('pageerror',e=>record.errors.push(String(e)))
  p.on('response',r=>record.requests.push([new URL(r.url()).pathname,r.status()]))
  try {
    await run(p,record)
    assert.deepEqual(record.errors,[])
    assert(!record.requests.some(([url])=>/solution|acceptance|evidence/.test(url)))
    record.ok=true
    console.log('OK',key)
  } catch(e) {
    record.failure=String(e)
    process.exitCode=1
    console.error('FAIL',key,e)
  } finally {
    await p.screenshot({path:dir+'/'+key+'.png'}).catch(()=>{})
    const state=await read(p).catch(()=>null)
    if(state) writeFileSync(dir+'/'+key+'.json',JSON.stringify(state))
    writeFileSync(dir+'/results.json',JSON.stringify(results,null,2))
    await p.close()
  }
}

async function pointer(p,touch) {
  const cdp=await p.context().newCDPSession(p)
  const send=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{
    type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y,id:1}]})
  return {
    async drag([x,y],dx){
      x+=4
      if(touch) await send('touchStart',x,y)
      else { await p.mouse.move(x,y); await p.mouse.down() }
      for(let i=1;i<=10;i++){
        await p.waitForTimeout(32)
        if(touch) await send('touchMove',x+dx*i/10,y)
        else await p.mouse.move(x+dx*i/10,y)
      }
    },
    cancel:()=>send('touchCancel'),
    up:()=>touch?send('touchEnd'):p.mouse.up(),
    tap:([x,y])=>touch?p.touchscreen.tap(x+4,y):p.mouse.click(x+4,y)
  }
}
try {
  for(const touch of [false,true]){
    await check('session',touch,async p=>{
      await p.goto(test+'?id=lab&v=1')
      await ready(p)
      const origin=await p.evaluate(()=>performance.timeOrigin)
      await button(p,'pause',touch)
      const paused=await read(p)
      await p.waitForTimeout(2050)
      assert.equal((await read(p)).tick,paused.tick)
      await button(p,'step',touch)
      assert.equal((await read(p)).tick,paused.tick+1)
      await button(p,'action',touch)
      await p.waitForTimeout(150)
      const resumed=await read(p)
      assert(resumed.tick>paused.tick+1 && resumed.tick-paused.tick<60)
      for(const revision of [2,1]){
        await p.locator('nav a').nth(revision-1).click()
        await ready(p)
        assert.equal((await read(p)).frames[0].objects.length,revision+1)
      }
      await button(p,'reset',touch)
      await ready(p)
      assert.equal(await p.evaluate(()=>performance.timeOrigin),origin)
      assert.equal((await read(p)).input.length,0)
    })
    await check('snap',touch,async(p,record)=>{
      const anchor=[1,.5,0]
      const mover=obj('mover',-1,[{type:'drag',plane:'XZ'},{type:'snap',position:anchor,radius:.35,lock:true}])
      await load(p,fixture([mover],{type:'hold',seconds:.5,child:{type:'at',target:'mover',position:anchor,tolerance:.01}}))
      const io=await pointer(p,touch)
      const initial=await read(p)
      if(touch){
        await io.drag(initial.screen.mover,initial.width*2)
        await io.cancel()
        await p.waitForTimeout(100)
        const canceled=item(await read(p),'mover')
        assert(!canceled.dragging && !canceled.locked)
        assert.equal(canceled.position[0],-1)
      }
      await io.drag(initial.screen.mover,initial.width*2)
      await p.waitForTimeout(600)
      const held=await read(p)
      assert(item(held,'mover').dragging && !held.presentation.active)
      await io.up()
      await success(p)
      const state=await read(p)
      const first=state.frames.find(f=>f.objects.find(o=>o.id==='mover').locked)
      const events=state.frames.filter(f=>f.events)
      assert.equal(events.length,1)
      record.heldSteps=events[0].tick-first.tick+1
      assert([30,31].includes(record.heldSteps))
      await button(p,'action',touch)
      await ready(p)
      assert(!item(await read(p),'mover').locked)
    })
    await check('escape-reset',touch,async p=>{
      const mover=obj('mover',0,[{type:'drag',plane:'XZ'}])
      // Each 0.435 m move must land beyond the previous rendered half-width, even at high FPS.
      mover.size=[.6,1,1]
      await load(p,fixture([mover],{type:'at',target:'mover',position:[0,2,0],tolerance:.1}))
      const io=await pointer(p,touch)
      const initial=await read(p)
      await button(p,'sound',touch)
      assert.equal(await p.getAttribute('#sound','aria-pressed'),'true')
      await io.drag(initial.screen.mover,initial.width*4.35)
      await io.up()
      await p.waitForFunction(()=>window.observe().frames.some(f=>f.objects[0].resetting))
      const after=await read(p)
      const reset=after.frames.find(f=>f.objects[0].resetting).objects[0]
      assert(reset.escapePosition[0]>4)
      assert(!reset.dragging && !after.presentation.active)
      assert(after.input.some(i=>i.capturedId==='mover'&&i.hitId!=='mover'))
      await button(p,'sound',touch)
      assert.equal(await p.getAttribute('#sound','aria-pressed'),'false')
      await io.drag(initial.screen.mover,initial.width)
      await io.up()
      await button(p,'reset',touch)
      await ready(p)
      const restarted=await read(p)
      assert.deepEqual(item(restarted,'mover').position,[0,.5,0])
      assert.deepEqual(restarted.input,[])
    })
    await check('toggle-motion',touch,async p=>{
      const direction=touch?-1:1
      const data=fixture([obj('target',0,[toggle])],on,{motion:{target:'target',to:[2*direction,.5,0],seconds:1.5,
        finish:{axis:'x',direction,line:direction}}})
      data.scene.camera='perspective'
      await load(p,data)
      const io=await pointer(p,touch)
      const start=await read(p)
      await io.tap([18,350])
      assert(!item(await read(p),'target').on)
      await io.tap(start.screen.target)
      await p.waitForFunction(()=>window.observe().presentation.active)
      await button(p,'pause',touch)
      const paused=await read(p)
      assert(item(paused,'target').on)
      assert.notDeepEqual(paused.visuals.target.emissive,start.visuals.target.emissive)
      await p.waitForTimeout(300)
      assert.equal((await read(p)).presentation.elapsed,paused.presentation.elapsed)
      await button(p,'action',touch)
      await io.tap(start.screen.target)
      await success(p)
      const done=await read(p)
      assert.equal(done.tick,paused.tick)
      assert.deepEqual(done.visuals.target.position,[2*direction,.5,0])
      const history=done.presentation.history
      const tail=f=>direction*(direction===1?f.bounds.min:f.bounds.max)[0]
      assert.equal(history[0].elapsed,0)
      assert(tail(history[0])<1 && tail(history.at(-2))>1)
      assert.equal(history.at(-1).elapsed,1.5)
      assert.deepEqual(history.filter(f=>f.pageShown),[history.at(-1)])
      assert(history.every((f,i)=>f.tick===done.tick && (!i || f.time>=history[i-1].time)))
      assert.deepEqual(done.pauses.map(p=>p.paused),[true,false])
      assert(done.input.every(i=>Number.isInteger(i.pointerId)&&i.pointerType===(touch?'touch':'mouse')))
      assert.equal(done.frames.filter(f=>f.events).length,1)
    })
    await check('occlusion',touch,async p=>{
      await load(p,fixture([obj('target',0,[toggle]),obj('front',0,[],1.8,1)],on))
      const state=await read(p)
      assert(!state.visible.target)
      const io=await pointer(p,touch)
      await io.tap(state.screen.target)
      await p.waitForTimeout(200)
      const after=await read(p)
      assert.equal(after.input[0].hitId,'front')
      assert(!item(after,'target').on && !after.presentation.active)
    })
    await check('moving-click',touch,async (p,record)=>{
      const target=obj('moving',0,[{type:'wander',min:[-1,.5,0],max:[1,.5,0],speed:.6},{type:'click',action:'eliminate'}])
      target.tags=['moving']
      await load(p,fixture([target],{type:'eliminated',tag:'moving',op:'==',value:1}))
      const io=await pointer(p,touch)
      await p.waitForTimeout(300)
      // Compare within one browser task, before dispatch and after removal.
      // Mutating a returned clone must not change either the next read or
      // the renderer-owned full evidence.
      async function checkWindow(visible){
        const {short,expected,again,delta,after}=await p.evaluate(()=>{
          if(window.observe.drawWindow!==true)throw Error('draw window unavailable')
          const full=window.observe(-1,-24)
          const frame=full.frames.at(-1),down=full.input.findLast(e=>e.type==='pointerdown')
          const expected={tick:full.tick,rendered:full.rendered,screen:full.screen,visible:full.visible,
            frames:[{tick:frame.tick,time:frame.time}],input:down?[{type:down.type,time:down.time}]:[],
            draws:full.draws.map(({seq,tick,time,startedAt,screen,visible})=>({seq,tick,time,startedAt,screen,visible}))}
          const short=window.observe(-3,-24)
          const copy=window.observe(-3,-24)
          copy.draws.at(-1).screen.moving[0]=-100
          copy.draws.at(-1).visible.moving=!copy.visible.moving
          copy.draws[0].tick=-1
          copy.frames[0].time=-1
          if(copy.input.length)copy.input[0].time=-1
          return {short,expected,again:window.observe(-3,-24),
            delta:window.observe(-3,full.rendered-1),after:window.observe(-1,-24).draws.at(-1).screen.moving}
        })
        assert.deepEqual(short,expected)
        assert(short.draws.every(d=>Number.isFinite(d.startedAt)&&d.startedAt<=d.time))
        assert.deepEqual(again,expected)
        assert.deepEqual(delta,{...expected,draws:expected.draws.slice(-1)})
        assert.deepEqual(after,expected.screen.moving)
        assert.equal(short.visible.moving,visible)
        assert.equal(short.input.length,visible?0:1)
        return {tick:short.tick,seq:short.rendered,rows:short.draws.length,visible}
      }
      record.drawWindows=[await checkWindow(true)]
      const start=await read(p)
      assert.notEqual(item(start,'moving').position[0],0)
      await io.tap(start.screen.moving)
      await io.tap(start.screen.moving)
      await success(p)
      record.drawWindows.push(await checkWindow(false))
      const state=await read(p)
      assert(!state.visible.moving)
      assert.equal(state.frames.flatMap(f=>f.inputs).filter(i=>i.type==='eliminate').length,1)
    })
  }
  await check('production-retry',false,async p=>{
    await p.route('**/levels/lab/1/level.json',r=>r.fulfill({status:404}),{times:1})
    await p.goto(release+'?id=lab&v=1')
    await p.waitForSelector('dialog[open]')
    assert.match(await p.innerText('dialog'),/重试/)
    await p.click('#action')
    await ready(p)
    assert.equal(await p.evaluate(()=>typeof window.observe),'undefined')
    await p.click('#pause')
    assert.equal(await p.locator('#step').count(),0)
  })
  await check('invalid-data',true,async p=>{
    await p.route('**/levels/lab/1/level.json',r=>r.fulfill({json:{schemaVersion:99}}))
    await p.goto(release+'?id=lab&v=1')
    await p.waitForSelector('dialog[open]')
    assert.match(await p.innerText('dialog'),/E_VERSION/)
    assert.equal(await p.locator('canvas[data-ready]').count(),0)
  })
  for(const mode of ['webgl','wasm']){
    await check(mode,false,async p=>{
      // Inject one startup fault only. Recovery must happen via the visible Retry button.
      if(mode==='webgl') await p.addInitScript(()=>{
        const original=HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext=function(name,...args){
          if(name!=='webgl2') return original.call(this,name,...args)
          HTMLCanvasElement.prototype.getContext=original
          return null
        }
      })
      else await p.addInitScript(()=>{
        const init=WebAssembly.instantiate
        WebAssembly.instantiate=async()=>{
          WebAssembly.instantiate=init
          throw Error('Simulated startup failure')
        }
      })
      await p.goto(release+'?id=lab&v=1')
      await p.waitForSelector('dialog[open]')
      assert.match(await p.innerText('dialog'),mode==='webgl'?/WebGL 2/:/WASM/)
      assert.equal(await p.locator('canvas[data-ready]').count(),0)
      await p.click('#action')
      await ready(p)
    })
  }
  await check('authoring',false,async p=>{
    const edit=(source,edits,dest)=>execFileSync(process.execPath,
      ['--import','tsx','contracts/author.ts','edit',source,'contracts/examples/'+edits+'.json',dest])
    const first=dir+'/added.json', second=dir+'/removed.json'
    edit('contracts/examples/level.json','edits',first)
    edit(first,'remove',second)
    for(const file of [first,second]){
      const level=JSON.parse(readFileSync(file,'utf8'))
      const address=level.id+'/'+level.revision
      await p.route('**/levels/'+address+'/level.json',r=>r.fulfill({json:level}))
      await p.goto(test+'?id='+level.id+'&v='+level.revision)
      await ready(p)
      const state=await read(p)
      assert(state.visible.sampleBook)
      assert.deepEqual(item(state,'sampleBook').size,[1,.2,1.4])
      if(file===first){
        assert(state.visible.copy)
        const copy=item(state,'copy')
        assert(copy.collider.size.every((length,i)=>Math.abs(length-[1.4,.4,1.8][i])<1e-5))
        assert.equal(copy.mass,3)
        assert.equal(item(state,'sampleBook').mass,1)
        assert(state.visuals.copy.colors.includes(0x13856c))
        assert(!state.visuals.sampleBook.colors.includes(0x13856c))
        await p.screenshot({path:dir+'/copy.png'})
      }else assert.equal(item(state,'copy'),undefined)
    }
  })
  await check('gallery',true,async(p,record)=>{
    await p.goto(release+'?id=gallery&v=1')
    await ready(p)
    const origin=await p.evaluate(()=>performance.timeOrigin)
    for(let revision=1;revision<=6;revision++){
      if(revision>1){
        await p.locator('nav a').nth(revision-1).tap()
        await ready(p)
      }
      const art=JSON.parse(readFileSync('../production/levels/gallery/'+revision+'/art.json','utf8'))
      assert.equal(await p.innerText('h1'),art.title)
      assert.equal(Number(await p.getAttribute('canvas','data-models')),art.assets.length)
      assert.equal(await p.evaluate(()=>performance.timeOrigin),origin)
      assert.equal(await p.evaluate(()=>typeof window.observe),'undefined')
      // Existing gallery objects spawn in the air. Use the original 1.6 s settling window.
      await p.waitForTimeout(1600)
      await p.screenshot({path:dir+'/gallery-'+revision+'.png'})
    }
    assert(record.requests.every(([,code])=>code===200))
    const io=await pointer(p,true)
    await io.drag([191,418],101)
    await p.waitForTimeout(650)
    assert.match(await p.innerText('#status'),/松开/)
    assert.equal(await p.locator('dialog[open]').count(),0)
    await io.up()
    await success(p)
  })
  await preflight({check,test,ready,read,load,obj,fixture,on,toggle,dir,pointer,success})
} finally {
  for(const server of servers) server.close()
  await browser.close()
}
assert(results.cases.length,'No matching browser case')
