import {run,sample,point,store} from './browser.mjs'
import {controls,state} from './actions.mjs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'

const [file,out,filter='.*']=process.argv.slice(2)
await run(out,async({open,dir,info})=>{
  for(const id of ['L01','L02'])for(const code of ['A','B','C'])for(const touch of [false,true]){
    const width=touch?360:1280,height=touch?800:720,key=id+'-'+code+'-'+width
    if(!new RegExp(filter).test(key))continue
    const {page,errors}=await open({id,code,width,height,touch,dpr:touch?2:1,file:resolve(file)})
    const log={key,errors,inputs:[],cases:[]}
    const {event,button,swipe}=await controls(page,touch,log.inputs)
    const drag=sample(id).objects.filter(o=>o.behaviors?.some(b=>b.type==='drag'))
    const shot=tag=>page.screenshot({path:join(dir,key+'-'+tag+'.png')})
    const sleep=ms=>page.waitForTimeout(ms)
    try{
      for(const [pose,yaw] of [['front',0],['side',-90],['back',-180],['low',-45]]){
        await button('[data-yaw="'+yaw+'"]')
        await sleep(95)
        if(pose==='low'){
          const {top,height:h}= (await state(page)).projection
          const from=[12,top+h*.72],to=[12,top+h*.72-125]
          await event('down',from)
          await swipe(from,to,8,180)
          await event('up')
          await sleep(95)
        }
        const base=await state(page)
        const row={pose,base,checks:[]}
        log.cases.push(row)
        await shot(pose)
        assert.equal(base.orbit.yaw,yaw)
        if(pose==='low')assert(Math.abs(base.orbit.pitch-(id==='L01'?28:68))<.001)
        const {eye}=base.framing
        const depth=o=>base.pos[o.id].reduce((s,v,k)=>s+(eye[k]-v)*(eye[k]-(k===1?.4:0)),0)
        const visible=drag.filter(o=>base.visible[o.id]).sort((a,b)=>depth(a)-depth(b))
        const targets=pose==='front'?drag:[visible[0],visible.at(-1)]
        assert(visible.length>=2)
        row.occluded=drag.filter(o=>!base.visible[o.id]).map(o=>o.id)
        for(const o of targets){
          const z=await state(page),xy=z.screen[o.id]
          assert(z.visible[o.id],o.id+' centre not visible')
          const probes=[xy]
          if(o.id.startsWith('pen-')&&pose==='front'){
            const a=o.rotation[2]*Math.PI/180
            const [x,y,z0]=z.pos[o.id]
            for(const d of [-.53,.53])probes.push(point(z.projection,[x+d*Math.sin(a),y,z0-d*Math.cos(a)]))
          }
          for(const p of probes){
            await event('down',p)
            const down=await state(page)
            row.checks.push({xy:p,target:o.id,visible:z.visible[o.id],hit:down.last})
            assert.equal(down.last?.hitId,o.id,pose+' '+o.id)
            await event('up')
          }
        }
        const end=await state(page)
        assert.deepEqual(end.orbit,base.orbit)
        assert(!end.show&&!end.grab)
        assert.match(end.status,id==='L01'?/0\s*\/\s*6/:/0 步/)
      }
      if(!touch&&id==='L01'){
        const start=await state(page),name='book-green'
        assert(start.visible[name])
        await event('down',start.screen[name])
        await sleep(770)
        const held=await state(page)
        assert.equal(held.gesture,'carry')
        await page.mouse.wheel(0,-3000)
        await sleep(300)
        const high=await state(page)
        await shot('high')
        const diff=high.pos[name][1]-held.pos[name][1]
        assert(diff>1)
        await page.mouse.wheel(0,diff/.002)
        await sleep(320)
        const back=await state(page)
        await event('up')
        await sleep(800)
        const final=await state(page)
        log.height={start,held,high,back,final}
        const horizontal=z=>Math.hypot(...[0,2].map(k=>z.pos[name][k]-start.pos[name][k]))
        assert(horizontal(high)<.01&&horizontal(back)<.01&&horizontal(final)<.02)
        assert(Math.abs(back.pos[name][1]-held.pos[name][1])<.01)
        assert.deepEqual(final.orbit,start.orbit)
        assert(!final.show&&final.visible[name])
      }
      assert.deepEqual(errors,[])
      log.pass=true
    }catch(e){
      log.failure=e.stack
      await shot('fail')
      console.log(key,e.message.slice(0,150))
    }finally{
      info.cases.push({key,pass:!!log.pass,n:log.cases.reduce((s,c)=>s+c.checks.length,0),failure:log.failure})
      store(dir,key+'.json',log)
      await page.close()
      console.log(key,log.pass?'PASS':'FAIL')
    }
  }
  assert(info.cases.length>0&&info.cases.every(c=>c.pass))
})
