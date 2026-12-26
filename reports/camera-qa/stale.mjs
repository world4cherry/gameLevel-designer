// Follow the press through the end of its event, before the next animation frame.
// Reading the public diagnostics should never join new pixels to an old sample.
import {run,store} from './browser.mjs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const [file,destination]=process.argv.slice(2)
await run(destination,async({dir,info,open})=>{
  const {page,errors}=await open({id:'L01',code:'A',file:resolve(file),width:1280,height:720})
  const log={changes:[],pause:[]}
  try{
    const issue=async selector=>{
      await page.evaluate(selector=>{
        document.querySelector(selector).addEventListener('click',()=>{
          const now=window.observe(-2),last=window.observe(-3,-1)
          window.staleCheck={ready:now.viewReady,current:now.screen,screen:last.screen,
            matrix:now.projection.matrix,paint:now.framing?.matrix,drawn:now.framing?.draw,rendered:now.rendered}
        },{once:true})
      },selector)
      await page.locator(selector).click()
      const immediate=await page.evaluate(()=>window.staleCheck)
      await page.waitForFunction(()=>window.observe(-2).viewReady)
      const after=await page.evaluate(()=>{
        const z=window.observe(-2),d=window.observe(-3,-1)
        return {current:z.screen,screen:d.screen,drawn:z.framing.draw,rendered:z.rendered}
      })
      log.changes.push({selector,immediate,after})
    }
    await issue('[data-lens=C]')
    await issue('[data-yaw="-45"]')
    await issue('#closer')
    await page.getByRole('button',{name:'显示碰撞'}).click()
    await page.click('#pause')
    const sample=async()=>{
      const s=await page.evaluate(()=>{
        const c=document.querySelector('#physics-overlay'),z=window.observe(-2)
        const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data
        return {tick:z.tick,visible:!c.hidden,painted:data.some(x=>x!==0),ready:z.viewReady,paused:z.paused}
      })
      log.pause.push(s)
    }
    await sample()
    await page.setViewportSize({width:1000,height:720})
    await page.waitForTimeout(220)
    await sample()
    await page.click('#action')
    await page.waitForFunction(()=>window.observe(-2).viewReady)
    await sample()
    for(const {immediate,after} of log.changes){
      assert.deepEqual(immediate.screen,immediate.ready?immediate.current:{},'same-frame read')
      if(immediate.ready)assert.deepEqual(immediate.matrix,immediate.paint)
      assert.deepEqual(after.current,after.screen)
      assert.equal(after.drawn,after.rendered)
    }
    assert.deepEqual(log.pause.map(s=>[s.paused,s.ready,s.painted,s.visible]),[
      [true,true,true,true],[true,false,false,true],[false,true,true,true]
    ])
    assert.equal(log.pause[0].tick,log.pause[1].tick)
    assert.deepEqual(errors,[])
    info.cases.push({switches:log.changes.length,states:log.pause.length})
    console.log('Synchronous switch, paused resize and resume passed')
  }finally{
    store(dir,'probe.json',log)
    await page.close()
  }
})
