import {it,expect,vi} from 'vitest'
import {cpSync,mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {crc32,deflateSync} from 'node:zlib'
import {viewCamera} from '../../player/camera-projection'
import {paintedCamera} from '../../player/camera-frame'
import {verifyDelivery} from '../../tools/production'
import {assistLayout} from '../../tools/layout-assist'
import {auditAuthorCover,readAuthorCover} from '../../tools/kit-inspection'
import {measure,settings} from '../../tools/author-quality'
import * as views from '../../tools/visual-views-audit'
import {sha,tree} from '../catalog/manifest'
import {createReview,openArt} from './review'

// Valid RGB files of identical dimensions. Their differing first pixel stands
// in for two captures of the same key with different lens profiles.
function png(width:number,height:number,tint:number){
  function chunk(name:string,data:Buffer){
    const b=Buffer.alloc(data.length+12)
    b.writeUInt32BE(data.length)
    b.write(name,4)
    data.copy(b,8)
    b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4)
    return b
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height,4)
  header.set([8,2],8)
  const pixels=Buffer.alloc((3*width+1)*height)
  pixels[1]=tint
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(pixels,{level:1})),chunk('IEND',Buffer.alloc(0))])
}

it('refuses a same-size swapped cover pair before sample review, even without an instance check',()=>{
  using tmp=mkdtempDisposableSync(join(realpathSync.native(tmpdir()),'art-frame-'))
  const project=join(tmp.path,'project'),build=join(tmp.path,'build'),home=join(tmp.path,'home')
  const key='lab@1',work=join(project,'selfcheck'),level=join(project,'data/levels/lab/1')
  const kit=join(build,'AI-Level-Authoring-v1.2.0'),players={release:sha('release'),observe:sha('observe')}
  const put=(p:string,obj:unknown)=>{const data=JSON.stringify(obj);writeFileSync(p,data);return data}
  for(const d of ['runtime','licenses','tools','node_modules/playwright','node_modules/playwright-core'])
    mkdirSync(join(kit,d),{recursive:true})
  const meta=put(join(kit,'runtime/kit.json'),{players})
  const manifest=put(join(kit,'runtime-manifest.json'),{'runtime/kit.json':[meta.length,sha(meta)]})
  const contents=sha(manifest)+'  runtime-manifest.json\n'
  writeFileSync(join(kit,'CONTENTS.sha256'),contents)
  put(join(build,'build.json'),{version:'1.2.0',origin:{branch:'main'},players,contents:sha(contents),sha256:sha('zip')})
  cpSync('../production/levels/lab/1',level,{recursive:true})
  const raw=verifyDelivery(level,{draft:true}).level
  raw.scene.camera='perspective'
  raw.scene.framing={profile:'natural@1',min:[-4,-.5,-3.5],max:[4,3.6,3.5]}
  put(join(level,'level.json'),raw)
  put(join(level,'resources.json'),verifyDelivery(level,{draft:true}).resources)
  const doc=verifyDelivery(level),{hash,id,revision,seed}=doc.info
  const identity={hash,kitHash:sha(manifest),attempt:'1234567890123-aBcDef'}
  const dir=join(work,identity.attempt),submitted=join(work,'1234567890124-gHiJkl')
  mkdirSync(dir,{recursive:true})
  mkdirSync(submitted)
  writeFileSync(join(dir,'release.webp'),doc.data.get('preview.webp')!)
  let first
  for(const size of ['390x844','1280x720','360x800','430x932']){
    const [width,height]=size.split('x').map(Number),viewport={width,height},rect={...viewport,left:0,top:0}
    const rig=viewCamera(doc.level),frame=paintedCamera()
    rig.fit(width,height,false)
    frame.record(rig.camera,rect,31,rig.framing!.read(),1)
    const framing=frame.sample()!,objects=doc.level.objects.map(({id})=>({id}))
    const observation={raw:{id,revision},seed,dt:1/60,tick:31,viewport,visible:{orb:true},
      frames:Array.from({length:32},(_,tick)=>({tick,objects})),orbit:null,framing,viewReady:true,
      projection:{...rect,matrix:framing.matrix},ui:[{label:'test',control:true,width:36,height:36,left:5,top:5}]}
    first??=observation
    put(join(dir,'inspection-'+size+'.json'),{observation,report:assistLayout(doc,undefined,observation,'author')})
    writeFileSync(join(dir,'layout-'+size+'.png'),png(width,height,31))
    writeFileSync(join(dir,'overlay-'+size+'.png'),png(width,height,32))
  }
  writeFileSync(join(dir,'colliders.png'),readFileSync(join(dir,'overlay-390x844.png')))
  put(join(dir,'colliders.json'),{initial:first!.frames[0],current:first!.frames.at(-1),projection:first!.projection})
  put(join(dir,'requests.json'),['dist','dist-test'].map(build=>({build,errors:[],requests:['/levels/'+id+'/'+revision+'/level.json']})))
  const {captures}=readAuthorCover(doc,identity,name=>readFileSync(join(dir,name)),'author')
  const capture={...identity,captures}
  const files=tree(dir),get=(name:string)=>files.get(name)
  expect(files.size).toBe(16)
  for(const name of ['colliders.png','colliders.json','requests.json']){
    expect(()=>auditAuthorCover(doc,capture,k=>k===name?undefined:get(k),'author'),name).toThrow(/E_STALE.*capture/)
  }
  // Even when generating the digest, reject aliases from a different view.
  for(const [name,bad] of [['colliders.png',png(390,844,93)],['colliders.json',Buffer.from(JSON.stringify({
    initial:first!.frames[0],current:first!.frames.at(-1),projection:{...first!.projection,left:6}
  }))]] as const){
    expect(()=>readAuthorCover(doc,identity,k=>k===name?bad:get(k),'author'),name).toThrow(/E_STALE.*capture/)
  }
  expect(captures).toMatch(/^[0-9a-f]{64}$/)
  for(const change of [{captures:undefined},{hash:sha('previous')},{kitHash:sha('other')},{attempt:'1234567890122-OldRun'}])
    expect(()=>auditAuthorCover(doc,{...capture,...change},get,'author')).toThrow(/E_STALE.*capture/)
  // An extra newline leaves the parsed inspection unchanged. Its source
  // bytes must still match. Exchange whole PNG roles to retain valid files.
  for(const [name,data] of files){
    const changed=name==='colliders.png'?files.get('layout-390x844.png')!:
      name.endsWith('.png')?files.get(name.replace(/^(layout|overlay)/,s=>s==='layout'?'overlay':'layout'))!:
      Buffer.concat([data,Buffer.from('\n')])
    expect(()=>auditAuthorCover(doc,capture,k=>k===name?changed:get(k),'author'),name).toThrow(/E_STALE.*capture/)
  }
  expect(auditAuthorCover(doc,capture,get,'author').tick).toBe(31)
  put(join(work,key+'.capture.json'),capture)
  put(join(work,key+'.visual.json'),{schemaVersion:1,id,revision,stage:'sample',instances:[{id:'orb',sample:'ball'}],
    samples:[{id:'ball',category:'sphere',size:[1.2,1.2,1.2],version:1,axes:['x','y','z'],tolerance:.08,
      fit:'procedural',purpose:'test',reference:'geometry',unit:'m',proxyTolerance:.05}]})
  const {plan,binding}=settings(project,key,doc)
  const qualityHash=sha(put(join(submitted,'visual.json'),measure(doc,plan,players,first)))
  // The separate object view audit has its own matrix and PNG tests.
  using mocked=vi.spyOn(views,'auditVisualViews').mockReturnValue({views:[]} as unknown as views.VisualManifest)
  const viewHash=sha(put(join(submitted,'visual-views.json'),{}))
  const stdout=put(join(submitted,'submission.json'),{schemaVersion:1,key,hash,binding,stage:'sample',
    objects:['orb'],kitHash:capture.kitHash,players,capture,qualityHash,viewHash})
  put(join(submitted,'command.json'),{op:'review-art',args:[key]})
  put(join(submitted,'result.json'),{exitCode:0,stdout})
  const session=openArt({home,mode:'演练',key,build,project})
  const original=session.state().proof
  for(const [tag,tint] of [['layout',21],['overlay',22]] as const){
    const path=join(dir,tag+'-430x932.png'),saved=readFileSync(path)
    writeFileSync(path,png(430,932,tint))
    expect.soft(()=>session.state(),tag).toThrow(/E_STALE.*capture/)
    writeFileSync(path,saved)
    expect(session.state().proof).toBe(original)
  }
})

function fixture(home:string,mode:'演练'|'正式'='演练'){
  const version={zip:'archive',players:{release:'a',observe:'b'},version:'candidate'}
  const sample={id:'table',version:1}
  const object={id:'desk',sampleHash:'s',specimenHash:'geometry',fingerprint:'one'}
  const value={proof:'sample-proof',quality:{objects:[object],issues:[] as any[],checks:[],status:'review'},
    submission:{hash:'data'},plan:{stage:'sample',samples:[sample],instances:[{id:'desk',sample:'table'}]},
    manifest:{views:[]}}
  const open=()=>createReview(home,mode,'desk@1',version,()=>value as any)
  const session=open()
  function request(action='confirm'){
    return {target:'desk',action,proof:value.proof,seq:session.state().seq,reviewer:'复核',note:'核对四脚'}
  }
  return {value,object,session,open,request,version}
}

it('uses the latest actual proof and refuses an obsolete page or a second write',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'art-review-'))
  const {value,object,session,request,open}=fixture(tmp.path)
  const page=request()
  expect(session.decide(page).complete).toBe(true)
  expect(()=>session.decide(page)).toThrow(/变化/)
  expect(open().state().history).toHaveLength(1)
  value.proof='changed'
  expect(open().state().rows[0].status).toBe('单件已核，场景待审')
  expect(open().state().complete).toBe(false)
  object.fingerprint='two'
  expect(open().state().rows[0].status).toBe('变更待复核')
  expect(()=>session.decide({...request(),proof:page.proof})).toThrow(/变化/)
  expect(()=>session.decide({...request(),note:' '})).toThrow(/依据/)
  session.decide(request('return'))
  value.proof=page.proof
  expect(session.state().complete).toBe(false)
  expect(session.state().history).toHaveLength(2)
})

it('keeps instance decisions separate from sample confirmation and invalidates them on return',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'art-return-'))
  const {value,object,session,request,version}=fixture(tmp.path,'正式')
  const instance=()=>{value.plan.stage='instance';value.proof='instance'}
  instance()
  expect(()=>session.decide(request())).toThrow(/不能确认/)
  value.plan.stage='sample';value.proof='sample'
  session.decide(request())
  instance()
  expect(session.decide(request()).eligible).toBe(true)
  object.sampleHash='new-definition'
  expect(session.state().eligible).toBe(false)
  object.sampleHash='s'
  object.specimenHash='changed-shape'
  expect(session.state().rows[0].blocked).toBe(true)
  object.specimenHash='geometry'
  version.zip='other-build'
  expect(session.state().rows[0].blocked).toBe(true)
  version.zip='archive'
  const unrelated=createReview(tmp.path,'正式','different@1',version,()=>value as any)
  expect(unrelated.state().rows[0].blocked).toBe(true)
  version.players.release='new'
  expect(session.state().eligible).toBe(false)
  version.players.release='a'
  value.plan.stage='sample';value.proof='sample'
  session.decide(request('return'))
  instance()
  expect(session.state().eligible).toBe(false)
  expect(session.state().rows[0].blocked).toBe(true)
})

it('blocks hard defects, ignores author approval and cannot promote rehearsal or miss missing objects',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'art-defect-'))
  const {value,session,request}=fixture(tmp.path)
  value.quality.issues.push({id:'desk',code:'contact',status:'fail'})
  expect(()=>session.decide({...request(),approved:true})).toThrow(/不能确认/)
  value.quality.issues=[]
  session.decide(request())
  value.plan.stage='instance';value.proof='instance'
  const done=session.decide(request())
  expect(done.complete).toBe(true)
  expect(done.eligible).toBe(false)
  value.quality.objects.push({id:'extra',sampleHash:'none',specimenHash:'extra',fingerprint:'other'})
  expect(session.state().missing).toEqual(['extra'])
  const path=join(tmp.path,'00000001.json')
  const first=JSON.parse(readFileSync(path,'utf8'))
  writeFileSync(path,JSON.stringify({...first,note:'changed'}))
  expect(()=>session.state()).toThrow(/记录/)
})
