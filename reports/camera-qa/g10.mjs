// Run from workshop after building dist and dist-test:
// node --import tsx ../reports/camera-qa/g10.mjs ABSOLUTE_NEW_DIRECTORY [--plan] [L01-legacy L01-A ...]
// node --import tsx ../reports/camera-qa/g10.mjs EXISTING_DIRECTORY --audit
// The trial tree never becomes a production revision. The source/build digest
// identifies a local engineering run only, not a shipped author ZIP.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {trial} from '../../workshop/experiments/lens-comparison/cases.mjs'
import {verifyDelivery} from '../../workshop/tools/production.ts'
import {selection,captureViews} from '../../workshop/tools/author-capture.ts'
import {measure,settings,subjects} from '../../workshop/tools/author-quality.ts'
import {auditInspection} from '../../workshop/tools/kit-inspection.ts'
import {captureLayout,referenceLens} from '../../workshop/tools/framing-audit.ts'
import {captureVisualViews} from '../../workshop/tools/visual-views.ts'
import {auditVisualViews,visualBases,visualPlanForViews} from '../../workshop/tools/visual-views-audit.ts'
import {project} from '../../workshop/tools/input-proof.ts'

const script=fileURLToPath(import.meta.url)
const root=resolve(dirname(script),'../..'),workshop=join(root,'workshop')
const [target,...args]=process.argv.slice(2)
assert.equal(resolve(process.cwd()),workshop,'run from the workshop directory')
assert(target&&isAbsolute(target),'supply an absolute evidence path')
const out=resolve(target)
const variants=['L01-legacy',...['L01','L02','L03'].flatMap(id=>['A','B','C'].map(code=>id+'-'+code))]
const viewports=['390x844','1280x720','360x800','430x932']
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const digest=value=>sha(JSON.stringify(value))
const read=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const write=(file,data)=>writeFileSync(file,data,{flag:'wx'})
const save=(file,value)=>write(file,JSON.stringify(value,null,2)+'\n')
const failure=error=>({error:String(error),stack:error?.stack??null})
const sourceNames=['level.json','art.json','layout.json','acceptance.json','solution.json']
const source=id=>verifyDelivery(join(root,'production/levels',id,'6'))
const verify=(s,draft=false)=>verifyDelivery(s.dir,{draft})

// Use the same sorted, LF-terminated format as tools/hash.mjs.
function tree(dir,entries=['.']){
  const rows=new Map()
  function visit(file){
    const stat=lstatSync(file)
    assert(!stat.isSymbolicLink(),'unexpected link '+file)
    if(stat.isDirectory()){
      for(const item of readdirSync(file))visit(join(file,item))
      return
    }
    assert(stat.isFile(),'unexpected type '+file)
    const name=relative(dir,file).split(sep).join('/')
    assert(!name.startsWith('..')&&!/[\t\r\n]/.test(name))
    const bytes=readFileSync(file)
    rows.set(name,[sha(bytes),bytes.length,name].join('\t')+'\n')
  }
  for(const e of entries)visit(resolve(dir,e))
  assert(rows.size)
  const text=[...rows.keys()].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))).map(k=>rows.get(k)).join('')
  return {text,sha256:sha(text)}
}
function identity(record){
  const inputs=['player','engine','contracts','tools','author-player','package.json','package-lock.json',
    'workbench/art/review.ts','experiments/lens-comparison/cases.mjs']
  const code=tree(workshop,inputs)
  const players={}
  for(const [target,dir] of [['release','dist'],['observe','dist-test']]){
    const assets=join(workshop,dir,'assets')
    const js=readdirSync(assets).filter(n=>n.endsWith('.js')).map(n=>readFileSync(join(assets,n),'utf8')).join('\n')
    assert(js.includes('E_FRAMING')&&js.includes('natural@1'),dir+' must include the candidate cameras')
    for(const marker of ['captureVisual','visual-overlay','E_VIEWS'])
      assert.equal(js.includes(marker),target==='observe',dir+' '+marker)
    const bundle=tree(join(workshop,dir))
    players[target]=bundle.sha256
    if(record)write(join(out,target+'.tsv'),bundle.text)
    else assert.equal(readFileSync(join(out,target+'.tsv'),'utf8'),bundle.text)
  }
  if(record)write(join(out,'sources.tsv'),code.text)
  else assert.equal(readFileSync(join(out,'sources.tsv'),'utf8'),code.text)
  const binding={scope:'local-engineering-g10',code:code.sha256,script:sha(readFileSync(script)),players}
  return {...binding,kitHash:digest(binding)}
}

function paths(name){
  assert(variants.includes(name),'unknown trial '+name)
  const [id,code]=name.split('-')
  const dir=join(out,name),levels=join(dir,'data/levels'),models=join(dir,'data/models')
  const s={...selection(id+'@6'),dir:join(levels,id,'6')}
  return {name,id,code,dir,levels,models,s,cover:join(dir,'cover'),views:join(dir,'views')}
}
function checkSource(p,doc,original){
  const trialLevel=p.code==='legacy'?original.level:trial(original.level,p.code)
  assert.deepEqual(doc.level,trialLevel)
  for(const key of sourceNames){
    if(key==='level.json'&&p.code!=='legacy')continue
    assert(doc.data.get(key).equals(original.data.get(key)),p.name+' changed '+key)
  }
  assert.deepEqual(doc.info.models,original.info.models)
  for(const [name,bytes] of original.models)assert(doc.models.get(name).equals(bytes))
}
function prepare(p){
  const original=source(p.id)
  mkdirSync(p.dir)
  mkdirSync(p.s.dir,{recursive:true})
  for(const dir of [p.models,p.cover,p.views])mkdirSync(dir)
  for(const key of sourceNames){
    const file=join(p.s.dir,key)
    if(key==='level.json'&&p.code!=='legacy')save(file,trial(original.level,p.code))
    else write(file,original.data.get(key))
  }
  for(const [file,bytes] of original.models)write(join(p.models,file),bytes)
  const doc=verify(p.s,true)
  checkSource(p,doc,original)
  return {original,doc}
}
function planFor(p,doc,binding){
  const {plan,inputs}=settings(p.dir,p.s.key,doc)
  const quality=measure(doc,plan,binding.players)
  const objectIds=subjects(quality,plan)
  const bases=visualBases(quality.objects,doc.level)
  const expected={key:p.s.key,hash:doc.info.hash,seed:doc.info.seed,scene:doc.level.scene,
    kitHash:binding.kitHash,players:binding.players,objectIds,bases,...captureLayout(doc)}
  const {groups,angles}=visualPlanForViews(expected)
  const art=read(join(p.s.dir,'art.json'))
  const ids=['models','placements'].flatMap(key=>(art[key]??[]).map((o,i)=>o.bind??'/'+key+'/'+i))
  assert.deepEqual([...objectIds].sort(),[...new Set(ids)].sort(),'all visual objects must be present')
  assert.equal(groups.length,5)
  assert.equal(groups[4].shots.length,6*objectIds.length)
  assert.equal(angles.length,doc.level.scene.orbit?1:0)
  return {expected,inputs,groups,angles}
}

// Compare only like-for-like initial world markers. The real cover is a
// release image, never an invented matrix read from a player without diagnostics.
function anchors(doc,observation,shot,inputs,collection){
  const {projection,viewport}=observation
  const matrices=[projection.matrix,shot.camera.matrix]
  if(doc.level.scene.framing){
    matrices.push(referenceLens(doc.level.scene,viewport,collection).matrix)
    if(viewport.width===390||viewport.width===1280){
      const lens=inputs.framing.initial.find(l=>l.viewport.width===viewport.width&&l.viewport.height===viewport.height)
      assert(lens,'static camera not recorded')
      matrices.push(lens.projection.matrix)
    }
  }
  const points=[]
  let maxPx=0
  for(const {id,position} of doc.level.objects){
    const pixels=matrices.map(matrix=>{
      try{return project(position,{...viewport,matrix})}
      catch{return null}
    })
    assert(pixels.every(x=>!!x===!!pixels[0]),'inconsistent clipping of '+id)
    if(!pixels[0])continue
    const delta=Math.max(...pixels.map(([x,y])=>Math.hypot(x-pixels[0][0],y-pixels[0][1])))
    assert(delta<=1,'marker exceeds 1 CSS pixel '+id)
    points.push({id,position,pixels,delta})
    maxPx=Math.max(maxPx,delta)
  }
  assert(points.length,'no comparable world marker')
  return {maxPx,points}
}
function png(path,width,height){
  const bytes=readFileSync(path)
  assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a')
  assert.equal(bytes.readUInt32BE(16),width)
  assert.equal(bytes.readUInt32BE(20),height)
  return sha(bytes)
}

// Mutate in-memory copies, never a captured file. Count only the expected
// rejection at the expected layer and preserve the first error text.
function negatives(p,doc,manifest,expected,inspection){
  const rejected=[]
  function mustReject(label,run,pattern){
    try{run()}catch(e){
      assert.match(String(e),pattern,label)
      rejected.push({label,error:String(e)})
      return
    }
    throw Error('E_G10 accepted faulty proof '+label)
  }
  function alter(label,change,pattern=/E_VIEWS/){
    const copy=structuredClone(manifest)
    change(copy)
    mustReject(label,()=>auditVisualViews(p.views,copy,expected),pattern)
  }
  const scaled=c=>{c.matrix=c.matrix.map((v,i)=>i%4<2?v*1.08:v)}
  alter('stale-player',m=>{m.players.observe='0'.repeat(64)})
  alter('stale-level',m=>{m.hash='0'.repeat(64)})
  alter('state-mutated',m=>{m.states[0].after='0'.repeat(64)},/E_VIEWS.*states/)
  alter('missing-view',m=>{m.views.shift()})
  alter('stale-overlay',m=>{m.views[0].overlay.sha256='0'.repeat(64)},/E_VIEWS.*overlay\.png/)
  alter('reordered-object-poses',m=>{
    const i=m.views.findIndex(v=>v.objectId!==null)
    m.views[i+1].camera=m.views[i+2].camera
  },/E_VIEWS.*quaternion/)
  mustReject('missing-png',()=>auditVisualViews(join(p.views,'absent'),manifest,expected),/E_VIEWS.*view-1\.png/)
  if(expected.scene.framing){
    alter('coherent-wrong-focal-length',m=>m.views.filter(v=>v.objectId===null).forEach(v=>scaled(v.camera)),
      /E_VIEWS.*framing/)
    alter('wrong-layout',m=>{m.collection=!m.collection})
    if(expected.scene.camera==='perspective')
      alter('wrong-object-fov',m=>scaled(m.views.find(v=>v.objectId!==null).camera),/E_VIEWS.*fov/)
    for(const [label,change] of [
      ['unpainted-camera',o=>{o.viewReady=false}],
      ['stale-pose',o=>{o.framing.tick--}],
      ['stale-inverse',o=>{o.framing.inverse[0]++}]
    ]){
      const copy=structuredClone(inspection)
      change(copy.observation)
      mustReject(label,()=>auditInspection(doc,viewports[0],copy),/E_LAYOUT.*projection/)
    }
  }
  return rejected
}

function review(p,binding){
  const doc=verify(p.s),original=source(p.id)
  checkSource(p,doc,original)
  const {expected,inputs,groups,angles}=planFor(p,doc,binding)
  assert.deepEqual(read(join(p.dir,'inputs.json')),JSON.parse(JSON.stringify(inputs)))
  assert.deepEqual(read(join(p.dir,'plan.json')),JSON.parse(JSON.stringify({expected,groups,angles})))
  const manifestPath=join(p.views,'visual-views.json')
  const manifest=auditVisualViews(p.views,read(manifestPath),expected)
  const cover=readFileSync(join(p.cover,'release.webp'))
  assert(cover.equals(doc.data.get('preview.webp')),'cover and copied draft diverged')
  const requests=read(join(p.cover,'requests.json'))
  assert.deepEqual(requests.map(r=>r.build),['dist','dist-test'])
  for(const r of requests)assert.deepEqual(r.errors,[])
  const layouts=[]
  let first
  for(const size of viewports){
    const [width,height]=size.split('x').map(Number)
    const record=read(join(p.cover,'inspection-'+size+'.json'))
    auditInspection(doc,size,record)
    first??=record
    const layout=png(join(p.cover,'layout-'+size+'.png'),width,height)
    const overlay=png(join(p.cover,'overlay-'+size+'.png'),width,height)
    assert.notEqual(layout,overlay,'overlay matched clean capture at '+size)
    if(size===viewports[0]){
      assert.equal(overlay,png(join(p.cover,'colliders.png'),width,height))
      const state=read(join(p.cover,'colliders.json'))
      assert.deepEqual(state.initial,record.observation.frames[0])
      assert.deepEqual(state.current,record.observation.frames.at(-1))
      assert.deepEqual(state.projection,record.observation.projection)
    }
    const shot=manifest.views.find(v=>v.objectId===null&&v.view==='default'&&
      v.viewport.width===width&&v.viewport.height===height)
    assert(shot,'missing scene '+size)
    const projected=anchors(doc,record.observation,shot,inputs,expected.collection)
    layouts.push({size,layout,overlay,projected,stable:record.report.stable.status,
      findings:record.report.issues.map(r=>({phase:r.phase,id:r.id,code:r.code,severity:r.severity}))})
  }
  const rejected=negatives(p,doc,manifest,expected,first)
  const scenePairs=manifest.views.filter(v=>v.objectId===null).length
  const objectPairs=manifest.views.length-scenePairs
  assert.equal(scenePairs,4*(1+angles.length))
  assert.equal(objectPairs,expected.objectIds.length*6)
  return {name:p.name,sourceHash:original.info.hash,hash:doc.info.hash,kitHash:binding.kitHash,
    players:binding.players,browser:manifest.browser,cover:sha(cover),manifest:sha(readFileSync(manifestPath)),
    scope:'G10 capture and integrity only',objects:expected.objectIds.length,scenePairs,objectPairs,
    states:manifest.states,layouts,anchorMaxPx:Math.max(...layouts.map(row=>row.projected.maxPx)),
    inputs:{issues:inputs.issues.length,pending:inputs.pending.length},rejected}
}

async function child(p,binding){
  // author-capture reads ATTEMPT on module load, hence one child per trial.
  assert.equal(process.env.ATTEMPT,p.cover)
  assert.equal(process.env.LEVELS,p.levels)
  assert.equal(process.env.KIT_HASH,binding.kitHash)
  const {doc,original}=prepare(p)
  console.log(p.name,'capture: release cover, layouts and inspection overlays')
  const completed=await captureViews(p.s,doc,verify,{touch:viewports[0],viewports})
  checkSource(p,completed,original)
  const {expected,inputs,groups,angles}=planFor(p,completed,binding)
  save(join(p.dir,'inputs.json'),inputs)
  save(join(p.dir,'plan.json'),{expected,groups,angles})
  for(const size of viewports)
    auditInspection(completed,size,read(join(p.cover,'inspection-'+size+'.json')))
  console.log(p.name,'capture:',groups.flatMap(g=>g.shots).length,'pairs')
  await captureVisualViews(p.s,completed,{attempt:p.views,players:binding.players,
    objectIds:expected.objectIds,bases:expected.bases})
  const report=review(p,binding)
  save(join(p.dir,'audit.json'),report)
  console.log(p.name,'G10 validated',report.scenePairs,report.objectPairs,report.rejected.length)
}

function selected(names){
  assert(names.length&&names.every(name=>variants.includes(name))&&new Set(names).size===names.length,
    'expected unique case names from '+variants.join(', '))
  return names
}
function summarize(results){
  const successful=results.filter(r=>r.status==='verified')
  const total=key=>successful.reduce((sum,r)=>sum+r[key],0)
  return {cases:successful.length,scenePairs:total('scenePairs'),objectPairs:total('objectPairs'),
    rejectionChecks:total('rejectionChecks'),maxProjectionDeltaPx:successful.length?
      Math.max(...successful.map(r=>r.maxProjectionDeltaPx)):null}
}
function row(p,report){
  return {name:p.name,status:'verified',scenePairs:report.scenePairs,objectPairs:report.objectPairs,
    rejectionChecks:report.rejected.length,maxProjectionDeltaPx:report.anchorMaxPx,hash:report.hash,
    audit:sha(readFileSync(join(p.dir,'audit.json')))}
}
function recheck(){
  const summary=read(join(out,'summary.json'))
  assert.equal(summary.status,'verified')
  assert.deepEqual(summary.binding,identity(false))
  assert.deepEqual(summary.binding,read(join(out,'binding.json')))
  const names=selected(summary.results.map(r=>r.name))
  const treeHash=tree(out,['binding.json',...names])
  assert.equal(treeHash.sha256,summary.payload)
  assert.equal(treeHash.text,readFileSync(join(out,'payload.tsv'),'utf8'))
  const results=[]
  for(const name of names){
    const p=paths(name),report=review(p,summary.binding)
    assert.deepEqual(JSON.parse(JSON.stringify(report)),read(join(p.dir,'audit.json')))
    results.push(row(p,report))
  }
  assert.deepEqual(results,summary.results)
  assert.deepEqual(summarize(results),summary.totals)
  console.log('G10 read-only review',summary.totals)
}

function run(names,planning){
  assert(!existsSync(out),'an existing destination is not a fresh run')
  const inside=dir=>{
    const path=relative(dir,out)
    return !isAbsolute(path)&&path!=='..'&&!path.startsWith('..'+sep)
  }
  assert(!inside(join(root,'production'))&&(!inside(workshop)||inside(join(workshop,'.cache'))),
    'choose a fresh evidence path such as <repository>/.cache/g10-run')
  mkdirSync(dirname(out),{recursive:true})
  mkdirSync(out)
  assert.equal(realpathSync(out),out,'expected direct physical output path')
  const binding=identity(true),startedAt=new Date().toISOString()
  save(join(out,'binding.json'),binding)
  const results=[]
  for(const name of names){
    const p=paths(name)
    try{
      if(planning){
        const {doc}=prepare(p)
        const {expected,groups,angles}=planFor(p,doc,binding)
        save(join(p.dir,'draft-plan.json'),{expected,groups,angles})
        results.push({name,status:'planned',pairs:groups.flatMap(g=>g.shots).length})
        continue
      }
      const result=spawnSync(process.execPath,['--import','tsx',script,out,'--capture-one',name],{
        env:{...process.env,ATTEMPT:p.cover,LEVELS:p.levels,KIT_HASH:binding.kitHash},
        cwd:workshop,windowsHide:true,stdio:'inherit'})
      if(result.error)throw result.error
      assert.equal(result.status,0,name+' capture failed, see case error.json')
      results.push(row(p,read(join(p.dir,'audit.json'))))
    }catch(error){
      results.push({name,status:'failed',...failure(error)})
      console.error(name,String(error))
    }
  }
  const failed=results.some(r=>r.status==='failed')
  const payload=tree(out,['binding.json',...names.filter(name=>existsSync(join(out,name)))])
  write(join(out,'payload.tsv'),payload.text)
  assert.deepEqual(identity(false),binding,'code or player changed during capture')
  const summary={startedAt,endedAt:new Date().toISOString(),binding,payload:payload.sha256,
    status:failed?'failed':planning?'planned':'verified',results,totals:summarize(results),
    limits:['Engineering source binding only, no ZIP certification or approval.',
      'Anchor deltas compare world projections, not image feature recognition.',
      'Dynamic positions, live input and artistic sign-off are separate evidence.']}
  save(join(out,'summary.json'),summary)
  console.log(summary.status,summary.totals)
  if(failed)process.exitCode=1
}

if(args[0]==='--capture-one'){
  assert.equal(args.length,2)
  const p=paths(args[1]),binding=read(join(out,'binding.json'))
  try{await child(p,binding)}catch(error){
    if(existsSync(p.dir))save(join(p.dir,'error.json'),failure(error))
    throw error
  }
}else if(args[0]==='--audit'){
  assert.equal(args.length,1)
  recheck()
}else{
  const planning=args[0]==='--plan'
  const names=planning?args.slice(1):args
  run(selected(names.length?names:variants),planning)
}
