// Additional deterministic probes for a resize-free translation and a
// temporarily invalid pointer ray. No simulation writes, target prediction
// or synthetic pointer input. These probes never enter the CT or RT scores.
import {run,point,sample,store,hash} from './browser.mjs'
import {controls,trace} from './actions.mjs'
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'

const [player,dest]=process.argv.slice(2)
const build=resolve(player)
const id='L01'
const matrix=[]
for(const touch of [false,true]){
  for(const code of ['A','B','C'])for(const task of ['free','blur','translate']){
    matrix.push({code,touch,task,target:'book-red'})
  }
  for(const task of ['rise','invalid','return']){
    matrix.push({code:'C',touch,task,target:task==='rise'?'book-red':'pen-gold'})
  }
}
for(const row of matrix)row.key=[row.code,row.touch?'touch':'mouse',row.task].join('-')
const xz=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2])
await run(dest,async({open,info,dir})=>{
  const index=hash(readFileSync(join(build,'index.html')))
  store(dir,'plan.json',{index,matrix})
  const reference=new Map()
  for(const row of matrix){
    const {code,touch,task,key,target}=row
    const {page,errors}=await open({id,code,build,width:390,height:844,touch})
    const log={...row,errors,inputs:[],states:[],commands:[]}
    const {event}=await controls(page,touch,log.inputs)
    const read=async label=>{
      const r=await page.evaluate(target=>{
        const a=window.observe(-2)
        const object=a.frames[0].objects.find(o=>o.id===target)
        return {ct:window.ct.state(),ready:a.viewReady,screen:a.screen[target],
          gesture:a.gesture,status:document.querySelector('#status').textContent,
          profile:a.framing.profile,guide:a.guide?.state??null,projection:a.projection,
          body:object.position,locked:object.locked,events:a.frames[0].events,
          input:a.input.at(-1)?.type}
      },target)
      log.states.push({label,...r})
      return r
    }
    const send=async ticks=>{
      const cmd=await page.evaluate(ticks=>{
        const {epoch,tick,received,units,seq}=window.ct.state()
        const cmd={op:ticks?'advance':'barrier',epoch,tick,received,units:units+50*ticks,seq:seq+1}
        const response=window.ct.send(cmd)
        if(response.units!==cmd.units||response.tick!==tick+ticks||response.received!==received)throw Error('CT command')
        return cmd
      },ticks)
      log.commands.push(cmd)
    }
    const pointer=async(type,xy)=>{
      const n=await page.evaluate(()=>window.ct.state().received)
      await event(type,xy)
      await page.waitForFunction(n=>window.ct.state().received===n+1,n,{timeout:2500})
      await send(0)
    }
    const shot=name=>page.screenshot({path:join(dir,key+'-'+name+'.png')})
    const result={key,pass:false,errors}
    info.cases.push(result)
    try{
      await page.waitForFunction(()=>!!window.ct)
      await send(6)
      const a=await read('start')
      assert(a.ready&&a.screen&&!a.events)
      assert.equal(a.profile,({A:'parallel@1',B:'mild@1',C:'natural@1'})[code])
      await pointer('down',a.screen)
      assert.equal((await read('down')).gesture,'pending')
      if(['translate','free','blur'].includes(task)){
        await pointer('move',[a.screen[0]+36,a.screen[1]])
        const start=await read('push')
        assert.equal(start.gesture,'push')
        if(task==='translate'){
          await page.evaluate(()=>{document.querySelector('canvas').style.transform='translateX(11px)'})
          const shifted=await read('translated')
          assert(!shifted.ready)
          assert.equal(shifted.ct.tick,start.ct.tick)
        }else if(task==='blur'){
          await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
        }
        await send(1)
        const first=await read('after-first-step')
        await send(5)
        const last=await read('after-six-steps')
        await event('up')
        const ref=code+'-'+touch
        if(task==='free')assert(xz(last.body,start.body)>.005,'no valid push')
        else{
          assert.equal(first.gesture,'idle')
          assert(!first.events&&!last.events)
          const paths=[first.body,last.body]
          if(task==='blur')reference.set(ref,paths)
          else{
            const control=reference.get(ref)
            result.delta=Math.max(...paths.map((v,i)=>xz(v,control[i])))
            assert(result.delta<=1e-6,'stale push '+result.delta)
          }
        }
      }else{
        const rising=task==='rise'
        await send(rising?33:42)
        const held=await read('held')
        assert.equal(held.gesture,'carry')
        let valid=a.screen
        if(!rising){
          valid=point(held.projection,sample(id,'solution').steps[10].world)
          await pointer('move',valid)
          await send(3)
          const snap=await read('aligned')
          assert.equal(snap.guide,'snap')
          assert(snap.status.includes('松手归位'))
        }
        const before=await read('before-sky')
        await pointer('move',[valid[0],1])
        await send(9)
        const sky=await read('sky')
        await shot('sky')
        assert.equal(sky.gesture,'carry')
        assert(xz(sky.body,before.body)<=.01)
        if(rising)assert(sky.body[1]<.4)
        let back
        if(task!=='invalid'){
          await pointer('move',valid)
          await send(3)
          back=await read('stationary')
          await shot('returned')
          assert(xz(back.body,sky.body)<=.01)
        }
        await pointer('up')
        await send(1)
        const end=await read('released')
        assert.equal(end.gesture,'idle')
        assert(!end.events)
        if(rising){
          assert(Math.abs(back.body[1]-.65)<=.01,'lift not completed at rest '+back.body[1])
          assert(end.body[1]-back.body[1]<=.01,'unexpected rise on release')
        }else{
          assert.equal(end.locked,task==='return')
          if(back)assert(back.guide==='snap'&&back.status.includes('松手归位'))
          assert(sky.guide!=='snap'&&!sky.status.includes('松手归位')&&!sky.status.includes('调高'),'invalid promise '+sky.status)
        }
      }
      assert.deepEqual(errors,[])
      result.pass=true
    }catch(e){
      result.failure=e.stack
      await shot('failure')
    }finally{
      store(dir,key+'.json',log)
      await trace(page,join(dir,key+'.json.gz'))
      await page.close()
    }
    console.log(key,result.pass?'PASS':result.failure.slice(0,180))
  }
  assert.equal(hash(readFileSync(join(build,'index.html'))),index)
  assert.equal(info.cases.filter(r=>r.pass).length,24)
})
