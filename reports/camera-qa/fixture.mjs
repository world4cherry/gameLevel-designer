// From workshop: node --import tsx ../reports/camera-qa/fixture.mjs <absolute-new-directory>
// The page is private, offline and contains only the in-memory test bundle.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,isAbsolute,relative,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {registration,sha} from './geometry.mjs'
import {angles,levelFor,lenses,limits,surfaces,viewport} from './fixture-plan.mjs'
import {invariant,reviewCut,reviewEvents,reviewPose} from './fixture-review.mjs'

const here=dirname(fileURLToPath(import.meta.url))
const root=resolve(here,'../..'),ws=resolve(root,'workshop')
const local=createRequire(resolve(ws,'package.json'))
const {build}=local('esbuild')
const {chromium}=local('playwright')
const out=process.argv[2]
assert(out&&isAbsolute(out),'Pass an absolute output path for a new run')
mkdirSync(dirname(out),{recursive:true})
mkdirSync(out)
const files={}
const save=(name,bytes)=>{
  writeFileSync(resolve(out,name),bytes,{flag:'wx'})
  files[name]=sha(bytes)
}
const json=(name,data)=>save(name,JSON.stringify(data,null,2)+'\n')
const results={schema:'camera-wall-fixture/1',started:new Date().toISOString(),
  expected:{lenses:lenses.length,poses:lenses.length*angles.length,
    inputs:lenses.length*angles.length*surfaces.length*2,cuts:lenses.length},
  complete:false,sourceStable:false,inputs:0,poses:[],cuts:[],failures:[],files}
const logs=[]
let browser,page,step='bundle',source
const snap=async name=>save(name,await page.screenshot({type:'png',animations:'disabled'}))
async function pair(id){
  await snap(id+'-color.png')
  const ink=await page.evaluate(()=>window.cameraFixture.overlay())
  await snap(id+'-overlay.png')
  assert(ink.ink>50&&ink.width===viewport[0]&&ink.height===viewport[1],'missing collision layer')
  assert.notEqual(files[id+'-color.png'],files[id+'-overlay.png'])
  return ink
}
function signatures(paths){
  return Object.fromEntries(paths.map(p=>[relative(root,p).replaceAll('\\','/'),sha(readFileSync(p))]))
}
try{
  const bundle=await build({
    absWorkingDir:ws,entryPoints:[resolve(here,'fixture-browser.mjs')],
    nodePaths:[resolve(ws,'node_modules')],outfile:'camera-internal.js',
    bundle:true,metafile:true,write:false,format:'iife',target:'es2022',minify:true,
    loader:{'.css':'empty'},define:{'import.meta.env.MODE':'"observe"','import.meta.env.CT_INTERNAL':'false',
      '__AUTHOR_KIT__':'false'}
  })
  const script=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text
  const paths=[...new Set([
    ...Object.keys(bundle.metafile.inputs).map(p=>resolve(ws,p)).filter(p=>!p.includes('node_modules')),
    ...['fixture.mjs','fixture-plan.mjs','fixture-review.mjs','geometry.mjs','plan.json'].map(p=>resolve(here,p)),
    resolve(ws,'package-lock.json')
  ])].sort()
  source=()=>signatures(paths)
  results.source=source()
  const plan={registration,source:results.source,bundle:sha(script),viewport,lenses,angles,limits,surfaces}
  json('plan.json',plan)
  step='launch'
  browser=await chromium.launch({channel:'msedge',headless:true})
  results.edge=browser.version()
  const context=await browser.newContext({viewport:{width:viewport[0],height:viewport[1]},
    deviceScaleFactor:1,hasTouch:true,offline:true,serviceWorkers:'block'})
  page=await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror',e=>logs.push({error:String(e.stack??e)}))
  page.on('console',m=>logs.push({type:m.type(),message:m.text().slice(0,1200)}))
  page.on('request',r=>logs.push({request:r.url().slice(0,120)}))
  await page.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}'+
    'canvas{display:block;position:fixed;inset:0;width:100%;height:100%;touch-action:none}'+
    '#collision{pointer-events:none}[hidden]{display:none!important}</style>'+
    '<body class="collection"><canvas id="scene"></canvas><canvas id="collision" hidden></canvas>')
  await page.addScriptTag({content:script})
  await page.evaluate(()=>window.cameraFixture.init())
  for(const lens of lenses){
    step=lens.key+'-open'
    const host=await page.evaluate(l=>window.cameraFixture.open(l),lens)
    json(step+'.json',host)
    const level=levelFor(lens)
    assert.deepEqual(host.level,level)
    assert.equal(host.width,viewport[0])
    assert.equal(host.height,viewport[1])
    let baseline
    for(const angle of angles){
      const id=lens.key+'-'+angle.key
      step=id
      const pose=await page.evaluate(a=>window.cameraFixture.take(a),angle)
      json(id+'-pose.json',pose)
      const ink=await pair(id)
      const checks=reviewPose(pose,level,angle,baseline)
      baseline??=invariant(pose)
      for(const probe of surfaces){
        step=id+'-'+probe.key
        const {point,start}=await page.evaluate(k=>window.cameraFixture.surface(k),probe.key)
        await page.mouse.click(...point)
        await page.touchscreen.tap(...point)
        const events=await page.evaluate(n=>window.cameraFixture.events(n),start)
        const record={surface:probe.key,point,events}
        json(step+'-events.json',record)
        reviewEvents(record,probe)
        results.inputs+=events.length
      }
      results.poses.push({id,ink,...checks})
      console.log('OK',id,checks.ratio.toFixed(6),results.inputs)
    }
    step=lens.key+'-near'
    const cut=await page.evaluate(()=>window.cameraFixture.cut())
    json(step+'.json',cut)
    const ink=await pair(step)
    results.cuts.push({id:step,ink,...reviewCut(cut,level,angles.at(-1))})
    await page.evaluate(()=>{window.cameraFixture.clearCut();window.cameraFixture.reset()})
  }
  step='summary'
  assert.equal(results.poses.length,results.expected.poses)
  assert.equal(results.inputs,results.expected.inputs)
  assert.equal(results.cuts.length,results.expected.cuts)
  assert(!logs.some(item=>item.error||item.type==='error'||/^https?:/i.test(item.request??'')),
    'unexpected page error or external request')
  results.sourceStable=JSON.stringify(source())===JSON.stringify(results.source)
  assert(results.sourceStable,'source changed during validation')
  results.complete=true
}catch(error){
  const failure={step,reason:String(error.stack??error)}
  results.failures.push(failure)
  json('first-failure.json',failure)
  if(page&&!page.isClosed())await snap('first-failure.png').catch(()=>{})
  console.error('FAIL',step,failure.reason)
  process.exitCode=1
}finally{
  await browser?.close().catch(()=>{})
  json('console.json',logs)
  results.finished=new Date().toISOString()
  // The result hashes every prior file. It is not part of its own hash map.
  writeFileSync(resolve(out,'result.json'),JSON.stringify(results,null,2)+'\n',{flag:'wx'})
  console.log('Fixture',out,'poses',results.poses.length,'inputs',results.inputs,'cuts',results.cuts.length)
}
