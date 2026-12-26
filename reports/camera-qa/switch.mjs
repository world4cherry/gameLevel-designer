import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {run,sizes,point,store} from './browser.mjs'
import {controls,state} from './actions.mjs'
import {profiles} from '../../workshop/experiments/lens-comparison/cases.mjs'

const [file,folder,selection='.*']=process.argv.slice(2)
const choice=code=>'[data-lens="'+code+'"]'
const angle=yaw=>'[data-yaw="'+yaw+'"]'
function close(a,b,tol=.001){assert(Math.abs(a-b)<=tol,a+' vs '+b)}

await run(folder,async({dir,open,info})=>{
  for(const id of ['L01','L02','L03'])for(const [width,height,dpr] of [[1280,720,1],[390,844,2],[360,800,3],[430,932,1],[844,390,2]]){
    const key=id+'-'+width
    if(!new RegExp(selection).test(key))continue
    const touch=width!==1280
    const {page,errors}=await open({id,code:'C',file:resolve(file),width,height,dpr,touch})
    const record={key,dpr,inputs:[],snapshots:[],errors}
    const {button,reset,event,swipe,send}=await controls(page,touch,record.inputs)
    const scene=async(label,delay=70)=>{
      if(delay)await page.waitForTimeout(delay)
      const z=await state(page)
      record.snapshots.push({label,z})
      assert(z.viewReady,label+' viewReady')
      return z
    }
    const shot=tag=>page.screenshot({path:join(dir,key+'-'+tag+'.png')})
    const ready=async(name)=>{
      await page.waitForFunction(id=>document.body.dataset.level===id&&document.querySelector('canvas[data-ready]'),name)
      return scene(name,180)
    }
    const turns=id!=='L03'
    try{
      const base=await ready(id)
      assert.equal(!!base.orbit,turns)
      const panelState=()=>page.evaluate(()=>{
        const root=document.querySelector('aside')
        return {blind:document.body.hasAttribute('data-blind'),text:root.querySelector('.choices').innerText,
          icons:new Set([...root.querySelectorAll('.symbol')].map(el=>el.innerHTML)).size,
          overflow:[root.scrollWidth-root.clientWidth,root.scrollHeight-root.clientHeight]}
      })
      const initial=await panelState()
      assert(initial.blind&&initial.icons===1)
      if(turns&&height>width){
        const gap=await page.evaluate(()=>document.querySelector('aside').getBoundingClientRect().top-
          document.querySelector('#physics-overlay+button').getBoundingClientRect().bottom)
        assert(gap>=0,'internal overlay switch covers comparison panel')
      }
      assert.doesNotMatch(initial.text,/正交|透视/)
      await button('#names')
      const named=await panelState()
      assert(!named.blind&&named.icons===3)
      assert.match(named.text,/正交[\s\S]+弱透视[\s\S]+自然透视/)
      assert(named.overflow.every(n=>n<=1),'panel overflow '+named.overflow)
      const reveal=await scene('names')
      assert.deepEqual([reveal.readyAt,reveal.orbit,reveal.framing.profile],[base.readyAt,base.orbit,base.framing.profile])
      await button('#names')
      assert.deepEqual(await panelState(),initial)
      await shot('blind')
      await button('#names')
      assert(base.projection.top>0&&base.projection.width<=width&&base.projection.height<height)
      const panel=await page.evaluate(()=>{
        const q=document.querySelector('aside')
        return [q.scrollWidth-q.clientWidth,q.scrollHeight-q.clientHeight]
      })
      record.panel=panel
      assert(panel.every(v=>v<=1),'panel overflow '+panel)
      const {top}=base.projection
      const a=[17,top+22],b=[116,top+22]
      await event('down',a)
      await swipe(a,b,5,95)
      await event('up')
      const after=await scene('swipe')
      if(turns)close(after.orbit.yaw,-.32*(b[0]-a[0]),.33)
      else assert.equal(after.orbit,null)
      if(touch&&turns){
        const p=[45,top+28],q=[135,top+28],r=[157,top+28]
        await send('Start',[p])
        await send('Start',[p,q])
        await send('Move',[p,r])
        await send('End',[])
        const pinch=await scene('pinch')
        assert(pinch.orbit.zoom>1.1)
        close(pinch.orbit.yaw,after.orbit.yaw,.5)
        await button('#closer')
        close((await scene('unzoom')).orbit.zoom,1)
      }
      if(turns){
        await button('#closer')
        close((await scene('detail')).orbit.zoom,1.4)
        await button('#closer')
        await button(angle(-45))
      }
      const original=await scene('before')
      for(const code of ['A','B','C']){
        if(touch)await button(choice(code))
        else await page.keyboard.press(code)
        const z=await scene('switch-'+code)
        assert.deepEqual(z.orbit,original.orbit)
        assert.equal(z.readyAt,base.readyAt)
        assert.equal(z.framing.profile,profiles[code])
        assert(z.framing.uniform)
        close(z.framing.scale,original.framing.scale,1e-6)
        if(turns)for(const k in original.pos)
          original.pos[k].forEach((v,i)=>close(v,z.pos[k][i],.002))
        else assert(z.tick>original.tick)
        await shot(code)
      }
      await button('.equal .switch')
      assert(!(await scene('own')).framing.uniform)
      await button('.equal .switch')
      assert((await scene('same')).framing.uniform)
      await button('#pause')
      await page.waitForSelector('dialog[open]')
      await page.keyboard.press('A')
      const paused=await scene('paused')
      assert(paused.paused&&paused.framing.profile===profiles.C)
      await button('#action')
      if(turns){
        const moving=await scene('before-press')
        const item=id==='L01'?'book-red':'shunt-b'
        const xy=moving.screen[item]
        await event('down',xy)
        await page.waitForTimeout(id==='L01'?735:45)
        await page.keyboard.press('B')
        const held=await scene('blocked-switch')
        assert.equal(held.framing.profile,profiles.C)
        assert.equal(held.grab?.id,item)
        if(id==='L01'){
          await shot('grab')
          assert(Math.hypot(...[0,2].map(k=>held.pos[item][k]-moving.pos[item][k]))<.01)
        }
        if(touch)await event('cancel')
        else await event('up')
        await button(choice('B'))
        const clear=await scene('after-release')
        assert(!clear.grab&&clear.framing.profile===profiles.B)
        await reset()
        const fresh=await scene('fresh')
        assert.deepEqual(fresh.orbit,base.orbit)
        assert.equal(fresh.framing.profile,profiles.B)
        assert.equal(fresh.status,base.status)
        if(id==='L02'){
          // Verify progress and undo survive a real projection swap.
          const start=fresh.screen['shunt-b']
          await event('down',start)
          await swipe(start,point(fresh.projection,[2.2,.285,1.23]),9,310)
          await event('up')
          assert.match((await scene('moved',210)).status,/1 步/)
          await button(choice('A'))
          assert.match((await scene('swap-moved')).status,/1 步/)
          await button('#undo-rail')
          const undone=await scene('undo',200)
          assert.match(undone.status,/0 步/)
          close(fresh.pos['shunt-b'][0],undone.pos['shunt-b'][0])
        }
      }
      const next=id==='L01'?'L02':id==='L02'?'L03':'L01'
      await button(choice('A'))
      await button('nav a:nth-child('+Number(next.slice(-1))+')')
      const entered=await ready(next)
      assert.equal(entered.raw,next)
      assert.equal(entered.framing.profile,profiles.A)
      assert(!(await panelState()).blind)
      assert.deepEqual(errors,[])
      record.pass=true
    }catch(e){
      record.failure=e.stack
      console.log(key,e.message.slice(0,200))
      await shot('failure')
    }finally{
      store(dir,key+'.json',record)
      info.cases.push({key,pass:!!record.pass,error:record.failure})
      console.log(key,record.pass?'PASS':'FAIL')
      await page.close()
    }
    if(info.cases.filter(c=>!c.pass).length>=3)break
  }
  assert(info.cases.length>0&&info.cases.every(c=>c.pass))
})
