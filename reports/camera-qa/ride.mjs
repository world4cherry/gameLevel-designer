// Run from workshop, with the private observation build in a new evidence root:
// node --import tsx ../reports/camera-qa/ride.mjs ABSOLUTE_OBSERVE_HTML NEW_DIRECTORY
// The standalone public experience has no observer. The game clock, input
// handlers, camera, WebGL draws, and win condition are never replaced here.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync as read,writeFileSync as write} from 'node:fs'
import {isAbsolute,join} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {plan,registration,sha} from './geometry.mjs'
import {verify,witness} from './ride-proof.mjs'

const {chromium}=createRequire(new URL('../../workshop/package.json',import.meta.url))('playwright')
const [html,out]=process.argv.slice(2)
assert(html&&out&&isAbsolute(html)&&isAbsolute(out),'expected absolute observe.html and new evidence directory')
const fixture=name=>JSON.parse(read(new URL('../../production/levels/L02/6/'+name+'.json',import.meta.url)))
const source=read(html)
const model=witness(source.toString(),fixture('level'),fixture('art'))
const {steps}=fixture('solution')
assert.equal(steps.length,40)
assert.equal(steps.at(-4).target,'rock')
const desktop=[[1280,720]]
const matrix=plan.profiles.flatMap(({key})=>[
  {key,name:'oblique',yaw:-45,zoom:1,uniform:true,windows:desktop},
  {key,name:'depart',yaw:-90,zoom:1.8,uniform:false,windows:desktop},
  {key,name:'approach',yaw:90,zoom:1.8,uniform:false,windows:desktop},
  {key,name:'rotate',yaw:-45,zoom:1.8,uniform:true,windows:[[390,844],[844,390],[390,844]],touch:true}
])
mkdirSync(out)
const save=(file,data)=>write(join(out,file),JSON.stringify(data)+'\n',{flag:'wx'})
const pin={date:new Date().toISOString(),registration,html:sha(source),node:process.version,matrix,
  files:Object.fromEntries(['ride.mjs','ride-proof.mjs','geometry.mjs','stress-plan.json'].map(f=>[f,sha(read(new URL(f,import.meta.url)))]))}
save('start.json',pin)

// This rAF reader starts before the last move. An independent count from the
// player history must account for every sample, including the first and last.
function startRecorder(){
  const ledger={samples:[]}
  function sample(now){
    const z=window.observe(-2)
    const {left,top,width,height}=document.querySelector('.play canvas').getBoundingClientRect()
    const {active,elapsed}=z.presentation
    const item={now,active,elapsed,rect:{left,top,width,height},size:[innerWidth,innerHeight],
      framing:z.framing,orbit:z.orbit,rendered:z.rendered,position:z.visuals.train.position,
      ready:z.viewReady,dialog:!!document.querySelector('dialog[open]')}
    if(active)ledger.samples.push(item)
    else ledger.before=item
    if(!item.dialog)requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
  return ledger
}

function collect(ledger){
  const z=window.observe()
  const history=z.presentation.history
  const draws=z.draws.slice(1-history.length).map(({seq,tick,time,projection,screen})=>
    ({seq,tick,time,projection,screen:{train:screen.train}}))
  return {...ledger,history,draws,input:z.input,
    events:z.frames.filter(f=>f.events).map(({tick,events})=>({tick,events}))}
}

function snapshot(){
  const z=window.observe(-2)
  return {orbit:z.orbit,framing:z.framing,projection:z.projection,visible:z.visible,screen:z.screen,
    status:document.querySelector('#status').textContent,active:z.presentation.active,ready:z.viewReady,
    input:z.input.at(-1)?.hitId,level:z.raw.id,cam:document.body.dataset.cam,
    undoDisabled:document.querySelector('#undo-rail').disabled,
    viewReset:!!document.querySelector('#view-reset'),controlled:typeof window.ct!=='undefined'}
}

function project([x,y,z],{matrix:m,left,top,width,height}){
  const row=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]
  return [left+width*(1+row(0)/row(3))/2,top+height*(1-row(1)/row(3))/2]
}

async function play(page,run,shot,record){
  const state=()=>page.evaluate(snapshot)
  const tap=selector=>run.touch?page.locator(selector).tap():page.locator(selector).click()
  const cdp=await page.context().newCDPSession(page)
  const touch=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{
    type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1}))
  })
  const url=pathToFileURL(html)
  url.search=new URLSearchParams({id:'L02',v:'6',cam:run.key,fit:run.uniform?'same':'own'}).toString()
  await page.goto(url.href)
  await page.waitForFunction(()=>window.observe?.(-2)?.ready&&document.querySelector('canvas[data-ready]'))
  const first=run.initial=await state()
  assert(!first.controlled&&!first.viewReset&&first.undoDisabled&&first.ready&&!first.active)
  assert.equal(first.level,'L02')
  assert.equal(first.cam,run.key)
  assert.deepEqual(first.orbit,{yaw:0,pitch:68,zoom:1})

  async function pose(){
    const {left,top,width}=first.projection
    if(run.yaw===90){
      // Positive yaw has no shortcut. Drag empty canvas, retaining pitch.
      const x=left+width-16,y=top+16
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x-90/.32,y,{steps:12})
      await page.mouse.up()
    }else await tap('[data-yaw="'+run.yaw+'"]')
    if(run.zoom>1){
      if(run.touch){
        const a=[left+14,top+14]
        await touch('touchStart',a)
        await touch('touchStart',a,[a[0]+60,a[1]])
        await touch('touchMove',a,[a[0]+145,a[1]])
        await touch('touchEnd')
      }else{
        await page.mouse.move(left+16,top+16)
        await page.mouse.wheel(0,-580)
      }
    }
    await page.waitForFunction(zoom=>{
      const z=window.observe(-2)
      return z.viewReady&&z.orbit.zoom===zoom
    },run.zoom)
    // A legitimate end-stop hint can replace the move counter briefly.
    await page.waitForFunction(()=>/\D9\s*步/.test(document.querySelector('#status').textContent),null,{timeout:3000})
    const before=run.lastMove=await state()
    run.orbit=before.orbit
    // A desktop pointer can be rounded to the nearest CSS pixel. After this
    // point the actual selected orientation must remain absolutely unchanged.
    assert(Math.abs(run.orbit.yaw-run.yaw)<=(run.yaw===90 ? .32 : 1e-7),'wrong requested angle')
    assert.equal(run.orbit.pitch,68)
    assert.match(before.status,/\D9\s*步/)
    assert(!before.active)
    await shot('before')
    record.handle=await page.evaluateHandle(startRecorder)
  }

  for(let i=0;i<steps.length;i+=4){
    if(i===steps.length-4)await pose()
    const [down,move,up,wait]=steps.slice(i,i+4)
    assert.deepEqual([down.type,move.type,up.type,wait.type],['down','move','up','wait'])
    const z=await state()
    assert(z.ready&&!z.active)
    const [x,y]=z.screen[down.target],[a,b]=project(move.world,z.projection)
    const {left,top,width,height}=z.projection
    run.moves.push({target:down.target,from:[x,y],to:[a,b]})
    for(const [u,v] of [[x,y],[a,b]])
      assert(u>=left&&u<left+width&&v>=top&&v<top+height,'drag outside canvas '+down.target)
    if(run.touch)await touch('touchStart',[x,y])
    else{await page.mouse.move(x,y);await page.mouse.down()}
    assert.equal((await state()).input,down.target,'first hit')
    for(let j=1;j<=9;j++){
      const p=[x+(a-x)*j/9,y+(b-y)*j/9]
      if(run.touch)await touch('touchMove',p)
      else await page.mouse.move(...p)
      await page.waitForTimeout(move.durationMs/9)
    }
    if(run.touch)await touch('touchEnd')
    else await page.mouse.up()
    if(i<steps.length-4)await page.waitForTimeout(wait.durationMs)
  }

  const until=t=>page.waitForFunction(({handle,t})=>handle.samples.at(-1)?.elapsed>=t,{handle:record.handle,t})
  await until(.22)
  // Camera selection must not take over a victory shot.
  await page.keyboard.press(run.key==='A'?'b':'a')
  await until(.4)
  await shot('start')
  if(run.touch){
    await until(1)
    await page.setViewportSize({width:844,height:390})
    await until(1.6)
    await shot('landscape')
    await until(2.2)
    await page.setViewportSize({width:390,height:844})
  }else{
    await until(1.8)
    await shot('middle')
  }
  await until(3.05)
  await shot('end')
  await page.waitForFunction(handle=>handle.samples.at(-1)?.dialog,record.handle)
  run.dialog=await page.locator('dialog[open]').innerText()
  await shot('won')
  record.data=await page.evaluate(collect,record.handle)
  assert.match(run.dialog,/挑战成功/)
  assert.match(run.dialog,/铁轨已清空，列车安全通过/)
  assert.match(run.dialog,/共\s*10\s*步/)
  const final=run.final=await state()
  assert(final.active&&final.undoDisabled&&!final.viewReset&&final.cam===run.key)
  assert.deepEqual(final.orbit,run.orbit)
  const downs=record.data.input.filter(e=>e.type==='pointerdown'&&e.gesture==='drag')
  assert.deepEqual(downs.map(e=>e.hitId),run.moves.map(m=>m.target))
  assert(downs.every(e=>e.pointerType===(run.touch?'touch':'mouse')))
  const {checks,summary}=verify(model,run,record.data)
  record.data.checks=checks
  run.result=summary

  await tap('#action')
  await page.waitForFunction(before=>{
    const z=window.observe?.(-2)
    return z?.ready&&z.framing.generation>before
  },first.framing.generation)
  const fresh=run.fresh=await state()
  assert(!fresh.active&&fresh.ready&&fresh.undoDisabled&&!fresh.viewReset)
  assert.equal(fresh.status,first.status)
  assert.equal(fresh.cam,first.cam)
  assert.deepEqual(fresh.orbit,first.orbit)
  assert.deepEqual(fresh.screen,first.screen)
  assert.deepEqual(fresh.framing.eye,first.framing.eye)
  assert.deepEqual(fresh.framing.matrix,first.framing.matrix)
  assert.equal(fresh.framing.displayFactor,1)
  assert.equal(await page.locator('dialog[open]').count(),0)
  await shot('restart')
}

const browser=await chromium.launch({channel:'msedge'})
const results={...pin,browser:browser.version(),rows:[],passed:0,frames:0,pass:false}
try{
  for(const item of matrix){
    const name=item.key+'-'+item.name
    const run={...item,errors:[],moves:[],images:{}},record={}
    const [width,height]=item.windows[0]
    const page=await browser.newPage({viewport:{width,height},offline:true,serviceWorkers:'block',
      isMobile:!!item.touch,hasTouch:!!item.touch})
    page.setDefaultTimeout(12000)
    page.on('pageerror',e=>run.errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url()))run.errors.push('unexpected request '+r.url())})
    const shot=async state=>{
      const file=name+'-'+state+'.png'
      run.images[file]=sha(await page.screenshot({path:join(out,file)}))
    }
    try{
      await play(page,run,shot,record)
      assert.deepEqual(run.errors,[])
      run.pass=true
      results.passed++
      results.frames+=run.result.frames
    }catch(error){
      run.pass=false
      run.failure=error.stack
      await shot('failure').catch(()=>{})
      if(!record.data&&record.handle)
        record.data=await page.evaluate(collect,record.handle).catch(()=>null)
      run.failureStatus=await page.locator('body').innerText({timeout:1200}).catch(()=>null)
      console.error(name,error.stack.slice(0,500))
      process.exitCode=1
    }finally{
      const file=name+'.json'
      save(file,{run,data:record.data})
      results.rows.push({file,sha256:sha(read(join(out,file))),pass:run.pass,result:run.result,failure:run.failure})
      await page.close()
    }
    console.log(name,run.pass,run.result?.frames??0)
  }
  assert.equal(sha(read(html)),pin.html,'observation build changed')
  assert.equal(results.passed,matrix.length)
  results.pass=true
}finally{
  save('report.json',results)
  await browser.close()
}
