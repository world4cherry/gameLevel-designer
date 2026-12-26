import {expect,it} from 'vitest'
import {cpSync,mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {crc32,deflateSync} from 'node:zlib'
import {Matrix4} from 'three'
import {viewCamera} from '../../player/camera-projection'
import {paintedCamera} from '../../player/camera-frame'
import {readAuthorCover} from '../../tools/kit-inspection'
import {verifyDelivery} from '../../tools/production'
import {assistLayout} from '../../tools/layout-assist'
import {diagnoseInput} from '../../tools/input-diagnosis'
import {sha} from '../catalog/manifest'
import {readEvidence,type TransferInfo} from './evidence'

const save=(path:string,data:unknown)=>writeFileSync(path,JSON.stringify(data))
const load=(path:string)=>JSON.parse(readFileSync(path,'utf8'))
const temporary=()=>mkdtempDisposableSync(join(realpathSync.native(tmpdir()),'batch-ui-'))
function png(width:number,height:number,color=96){
  function uint(n:number){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
  function chunk(name:string,data:Buffer){
    const body=Buffer.concat([Buffer.from(name),data])
    return Buffer.concat([uint(data.length),body,uint(crc32(body))])
  }
  const stride=width*3+1,pixels=Buffer.alloc(stride*height)
  for(let y=0;y<height;y++)pixels.fill(y<height/2?color:64,y*stride+1,(y+1)*stride)
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([uint(width),uint(height),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(pixels,{level:1})),chunk('IEND',Buffer.alloc(0))])
}

// Synthetic operator attempt, built in isolation from the lab test data.
// Exercise the actual delivery verifier and inspection recomputation.
function fixture(dir:string,failed=false,framed=false){
  const project=join(dir,'kit/projects/lab'),work=join(project,'selfcheck')
  const base='data/levels/lab/1/',levelDir=join(project,base)
  cpSync('../production/levels/lab/1',levelDir,{recursive:true})
  if(framed){
    const path=join(levelDir,'level.json'),level=load(path)
    level.scene.camera='perspective'
    level.scene.framing={profile:'mild@1',min:[-4,-.5,-3.5],max:[4,3.6,3.5]}
    save(path,level)
  }
  save(join(levelDir,'resources.json'),verifyDelivery(levelDir,{draft:true}).resources)
  const doc=verifyDelivery(levelDir),{id,revision,seed,hash}=doc.info
  const kit={version:'1.2.0-rc.5',digest:sha('kit'),players:{observe:sha('observe'),release:sha('release')}}
  const trials=load(join(levelDir,'acceptance.json')).cases.map((c:{id:string})=>({caseId:c.id,kind:'author'}))
  trials.push({caseId:'solve',kind:'solution'})
  const packet:TransferInfo={id,revision,seed,kit,key:'lab@1',sha256:sha('source'),
    tasks:['mouse','touch'].flatMap(mode=>trials.map((t:object)=>({...t,mode,viewport:mode==='mouse'?'1280x720':'390x844'}))),
    files:doc.info.files.filter(f=>['acceptance.json','level.json','solution.json'].includes(f.name)).map(f=>({...f,name:base+f.name}))}
  const status=failed?'failed':'passed'
  save(join(dir,'result.json'),{status,phase:failed?'check':'evidence',sha256:packet.sha256})
  const env={kitHash:kit.digest,version:kit.version,graphicsReady:true,graphics:'passed',renderer:'software'}
  save(join(dir,'environment.json'),{status:0,stdout:JSON.stringify(env)})
  const cap={kitHash:kit.digest,attempt:'1234567890123-aBcDEF',hash}
  const capture=join(work,cap.attempt)
  mkdirSync(capture,{recursive:true})
  save(join(work,'transfer.json'),packet)
  writeFileSync(join(capture,'release.webp'),doc.data.get('preview.webp')!)
  for(const size of ['1280x720','390x844','360x800','430x932']){
    const [width,height]=size.split('x').map(Number)
    const objects=doc.level.objects.map(({id})=>({id}))
    const observation={raw:{id,revision},seed,dt:1/60,tick:31,viewport:{width,height},visible:{orb:true},
      frames:Array.from({length:32},(_,tick)=>({tick,objects})),
      projection:{width,height,left:0,top:0,matrix:new Matrix4().makeScale(.1,.1,.1).toArray()},
      ui:[{label:'test',control:true,width:36,height:36,left:5,top:5}]}
    if(framed){
      const rig=viewCamera(doc.level),frame=paintedCamera()
      rig.fit(width,height,false)
      frame.record(rig.camera,observation.projection,31,rig.framing!.read(),1)
      const framing=frame.sample()!
      observation.projection.matrix=framing.matrix
      Object.assign(observation,{orbit:null,framing,viewReady:true})
    }
    const report=assistLayout(doc,undefined,observation,'author')
    save(join(capture,'inspection-'+size+'.json'),{observation,report})
    writeFileSync(join(capture,'layout-'+size+'.png'),png(width,height))
    writeFileSync(join(capture,'overlay-'+size+'.png'),png(width,height,180))
    if(framed&&size==='390x844'){
      writeFileSync(join(capture,'colliders.png'),png(width,height,180))
      save(join(capture,'colliders.json'),{initial:observation.frames[0],current:observation.frames.at(-1),projection:observation.projection})
      save(join(capture,'requests.json'),['dist','dist-test'].map(build=>({build,errors:[],requests:['/levels/lab/1/level.json']})))
    }
  }
  if(framed)Object.assign(cap,{captures:readAuthorCover(doc,cap,n=>readFileSync(join(capture,n)),'author').captures})
  save(join(work,'lab@1.capture.json'),cap)
  const prefix='evidence/replay-1234567890123-aBcDEF',run=join(project,prefix)
  mkdirSync(run,{recursive:true})
  const build={runtimeVersion:kit.version,commit:'kit-'+kit.digest,buildHash:kit.players.observe}
  const cases=packet.tasks.map(({caseId,kind,mode,viewport},i)=>{
    const stem='case-'+(i+1),bad=failed&&kind==='solution',settlements=kind==='solution'?1:0
    const result=bad?'失败':'通过',code=bad?'E_INTENT':null
    const input=caseId==='idle'?[]:[{seq:1,type:'pointerdown',tick:0,pointerType:mode,x:10,y:10}]
    const dispatch=input.map(()=>({step:1,type:'down',x:10,y:10,target:'private-answer'}))
    const objects=doc.level.objects.map(({id})=>({id}))
    const frames=[{tick:0,events:0,objects},{tick:1,events:settlements,objects}]
    const evidence=['.frames.json','.png'].map(ext=>prefix+'/'+stem+ext)
    save(join(run,stem+'.json'),{...build,levelId:id,revision,seed,caseId,device:'Edge 1.0 '+viewport+' '+mode,
      expected:{raw:{},settlements,tolerance:0},actual:{kind,raw:{},tick:1,settlements,firstSettlementTick:settlements?1:null,
        firstInputError:null,observedSeed:seed,samples:input},
      evidence,input:dispatch,result,errorCode:code,failures:bad?['private-answer']:[]})
    save(join(run,stem+'.frames.json'),{raw:{id,revision,received:input.length},tick:1,seed,frames,input,dispatch,errors:[]})
    const [width,height]=viewport.split('x').map(Number)
    writeFileSync(join(run,stem+'.png'),png(width,height,120+i))
    return {path:prefix+'/'+stem+'.json',id,revision,seed,caseId,kind,mode,result,code,
      ...bad?{inputReason:'unexpected-movement',inputStep:1,firstFailure:'private-answer'}:{}}
  })
  const summary=join(run,'summary.json')
  save(summary,{...build,inputHash:null,levels:dir,cases,errors:[]})
  const proposal={capture:cap,key:packet.key,hash,binding:{input:null,visual:null},
    selfcheck:{path:prefix+'/summary.json',sha256:sha(readFileSync(summary))}}
  save(join(dir,'check.json'),failed?{status:1,stderr:'Error: E_REPLAY private-answer'}:{status:0,stdout:JSON.stringify(proposal)})
  return {read:()=>readEvidence(dir,packet,status),packet,summary,capture,env,work,run}
}

it('only displays the exact four pairs sealed by cover for a framed level',()=>{
  using tmp=temporary()
  const {read,capture}=fixture(tmp.path,false,true)
  expect(read().details.images).toHaveLength(4)
  for(const name of ['colliders.png','colliders.json','requests.json']){
    const path=join(capture,name),saved=readFileSync(path)
    writeFileSync(path,name==='colliders.png'?png(390,844,222):Buffer.concat([saved,Buffer.from('\n')]))
    const {files,details}=read()
    expect(files.size,name).toBe(0)
    expect(details.cases.every(c=>c.status==='pending')).toBe(true)
    writeFileSync(path,saved)
    expect(read().details.images).toHaveLength(4)
  }
  const path=join(capture,'overlay-360x800.png'),saved=readFileSync(path)
  writeFileSync(path,png(360,800,192))
  const {files,details}=read()
  expect(files.size).toBe(0)
  expect(details.cases.every(c=>c.status==='pending')).toBe(true)
  writeFileSync(path,saved)
  expect(read().details.images).toHaveLength(4)
})

it('projects the two-device task list, objects and only the four pairs of cover images',()=>{
  using tmp=temporary()
  const {details,files}=fixture(tmp.path).read()
  expect(details.graphics).toBe(true)
  expect(details.environment).toContain('软件')
  expect(details.cases.map(c=>c.status)).toEqual(Array(8).fill('passed'))
  expect(details.objects.map(o=>o.id)).toEqual(['floor','orb'])
  expect(details.objects[1].status).toBe('review')
  expect(details.images).toHaveLength(4)
  expect([...files.keys()]).toEqual(details.images.flatMap(i=>[i.src,i.overlay]))
  expect([...files.keys()].every(name=>/^(overlay|layout)-\d+x\d+\.png$/.test(name))).toBe(true)
  expect(JSON.stringify(details)).not.toContain('private-answer')
  expect(JSON.stringify(details)).not.toContain('summary.json')
})

it('keeps both input failures even if the settlement count matched, without exposing test inputs',()=>{
  using tmp=temporary()
  const {details}=fixture(tmp.path,true).read()
  const failures=details.cases.filter(c=>c.status==='failed')
  expect(failures.map(c=>c.mode)).toEqual(['mouse','touch'])
  expect(failures[0].detail).toMatch(/E_INTENT.*unexpected-movement.*结算 1 次/)
  expect(details.cases.filter(c=>c.status==='passed')).toHaveLength(6)
  expect(JSON.stringify(details)).not.toContain('private-answer')
})

it('never fills missing trials, follows a report path or conflates a mismatched input binding',()=>{
  using tmp=temporary()
  const {read,summary}=fixture(tmp.path,true)
  const data=load(summary)
  data.cases.pop()
  data.cases[0].path='../../private-answer'
  data.cases[1].revision=2
  save(summary,data)
  const {cases}=read().details
  expect(cases.slice(0,2).map(c=>c.status)).toEqual(['blocked','blocked'])
  expect(cases[2].status).toBe('passed')
  expect(cases.at(-1)?.status).toBe('pending')
  save(summary,{...data,inputHash:sha('other')})
  expect(read().details.cases.every(c=>c.status==='pending')).toBe(true)
})

it.each(['E_BROWSER','E_OFFSET'])('keeps %s separate from failed gameplay and ignores free-form diagnostic text',failure=>{
  using tmp=temporary()
  const {read,summary}=fixture(tmp.path,true)
  const data=load(summary),row=data.cases[3],test=join(summary,'..','case-4.json')
  row.code=failure
  row.inputReason='private-answer'
  save(summary,data)
  save(test,{...load(test),errorCode:row.code})
  const {cases}=read().details
  expect(cases[3].status).toBe('blocked')
  expect(cases[3].detail).toContain(failure)
  if(failure==='E_OFFSET')expect(cases[3].detail).toContain('复验')
  expect(cases[7].status).toBe('failed')
  expect(JSON.stringify(cases)).not.toContain('private-answer')
})

it('blocks a missing pointer receipt even when the driver reports E_HIT, preserving a genuine wrong hit',()=>{
  using tmp=temporary()
  const {read,summary,run}=fixture(tmp.path,true)
  const data=load(summary)
  const file=join(run,'case-8.frames.json')
  const trace=load(file)
  trace.input=[]
  trace.raw.received=0
  trace.dispatch[0].step=0
  save(file,trace)
  const failure='E_HIT /steps/0/target expected orb, visible true, hit null'
  const trial={id:'solve',kind:'solution',steps:[{type:'click' as const,target:'orb',durationMs:0,timeoutMs:1000}],observeMs:0}
  const error=diagnoseInput(trace,trial,{width:390,height:844},failure).firstError!
  expect(error.reason).toBe('receipt-missing')
  for(const i of [4,8]){
    const path=join(run,'case-'+i+'.json')
    const test=load(path)
    const reason=i===8?error.reason:'wrong-object'
    Object.assign(data.cases[i-1],{code:'E_HIT',inputReason:reason,inputStep:0})
    test.errorCode='E_HIT'
    if(i===8){
      test.input=trace.dispatch
      test.actual.samples=[]
      test.actual.firstInputError=error
    }
    save(path,test)
  }
  save(summary,data)
  const {cases}=read().details
  expect(cases[7].detail).not.toContain('回放截图或帧记录无法核对')
  expect(cases[7]).toMatchObject({status:'blocked',detail:expect.stringMatching(/E_HIT.*receipt-missing/)})
  expect(cases[3]).toMatchObject({status:'failed',detail:expect.stringMatching(/E_HIT.*wrong-object/)})
})

it('separates an invalid viewport input from a genuine movement failure',()=>{
  using tmp=temporary()
  const {read,summary,run}=fixture(tmp.path,true)
  const data=load(summary),path=join(run,'case-4.json')
  Object.assign(data.cases[3],{code:'E_INPUT',inputReason:'outside-viewport'})
  save(summary,data)
  save(path,{...load(path),errorCode:'E_INPUT'})
  const {cases}=read().details
  expect(cases[3]).toMatchObject({status:'blocked',detail:expect.stringMatching(/E_INPUT.*outside-viewport/)})
  expect(cases[7]).toMatchObject({status:'failed',detail:expect.stringMatching(/E_INTENT.*unexpected-movement/)})
})

it('blocks author timeouts with an incomplete observation, not solution timeouts or functional failures',()=>{
  using tmp=temporary()
  const {read,summary,run}=fixture(tmp.path,true)
  const data=load(summary)
  const diagnosis=diagnoseInput(load(join(run,'case-1.frames.json')),
    {kind:'author',id:'idle',steps:[],observeMs:100},{width:1280,height:720},'E_TIMEOUT /observeMs')
  expect(diagnosis.firstError?.reason).toBe('timeout')
  expect(diagnosis.issues.map(issue=>issue.reason)).toEqual(['timeout','incomplete-window'])
  expect(diagnosis.window.complete).toBe(false)
  for(const i of [1,2,3,4,5]){
    const path=join(run,'case-'+i+'.json'),trace=join(run,'case-'+i+'.frames.json')
    const code=i===5?'E_ASSERT':'E_TIMEOUT',reason=i===5?'settlement':'timeout'
    Object.assign(data.cases[i-1],{result:'失败',code,inputReason:reason,inputStep:null})
    save(path,{...load(path),result:'失败',errorCode:code,failures:[code]})
    if(i!==3)save(trace,{...load(trace),diagnosis:i===1?diagnosis:{window:{complete:i===2}}})
  }
  save(summary,data)
  const {cases}=read().details
  expect(cases[0]).toMatchObject({status:'blocked',detail:expect.stringMatching(/E_TIMEOUT.*观察时间不足/)})
  expect(cases.slice(1,5).map(c=>c.status)).toEqual(['failed','failed','failed','failed'])
})

it('separates the sample review from the outcome of a functional replay',()=>{
  using tmp=temporary()
  const {read,work,packet}=fixture(tmp.path,true)
  const name='lab@1.visual.json',path=join(work,name)
  save(path,{schemaVersion:1,id:'lab',revision:1,stage:'sample',samples:[],instances:[]})
  const source=readFileSync(path)
  packet.files.push({name:'selfcheck/'+name,sha256:sha(source),bytes:source.length})
  save(join(work,'transfer.json'),packet)
  const {objects,cases}=read().details
  expect(objects.every(o=>o.status==='review'&&o.detail.includes('missing-sample'))).toBe(true)
  expect(cases.filter(c=>c.status==='failed')).toHaveLength(2)
})

it('rejects a stale summary, an invalid PNG and an escaping capture directory independently',()=>{
  using tmp=temporary()
  const {read,summary,capture,work}=fixture(tmp.path)
  writeFileSync(summary,readFileSync(summary,'utf8')+'\n')
  writeFileSync(join(capture,'overlay-360x800.png'),'private-answer')
  const {details,files}=read()
  expect(details.images).toHaveLength(3)
  expect(files.size).toBe(6)
  expect(details.cases.every(c=>c.status==='pending')).toBe(true)
  const cap=join(work,'lab@1.capture.json')
  save(cap,{...load(cap),attempt:'../elsewhere'})
  expect(read().files.size).toBe(0)
})

it('rejects identical image pairs, text posing as PNG, incomplete image data and the wrong viewport',()=>{
  using tmp=temporary()
  const {read,capture,run}=fixture(tmp.path)
  cpSync(join(capture,'layout-430x932.png'),join(capture,'overlay-430x932.png'))
  writeFileSync(join(run,'case-1.png'),'private-answer')
  writeFileSync(join(run,'case-2.png'),png(390,844))
  const b=png(1280,720)
  writeFileSync(join(run,'case-3.png'),Buffer.concat([b.subarray(0,33),b.subarray(-12)]))
  b[32]^=1
  writeFileSync(join(run,'case-4.png'),b)
  const {details,files}=read()
  expect(details.images).toHaveLength(3)
  expect(details.issues).toContain('430x932 实图与叠图完全相同，请重新采集。')
  expect(files.has('overlay-430x932.png')).toBe(false)
  expect(details.objects.every(o=>o.status==='blocked')).toBe(true)
  expect(details.cases.slice(0,4).every(c=>c.status==='blocked')).toBe(true)
  expect(details.cases.slice(4).every(c=>c.status==='passed')).toBe(true)
})

it('requires a matching trace, inputs, seed, frame ticks and independently counted settlements for every pass',()=>{
  using tmp=temporary()
  const {read,run}=fixture(tmp.path)
  const change=[
    ()=>['private-answer'],
    (t:any)=>({...t,frames:[]}),
    (t:any)=>({...t,input:[]}),
    (t:any)=>({...t,seed:t.seed+1}),
    (t:any)=>({...t,tick:5}),
    (t:any)=>({...t,frames:t.frames.slice(0,1),tick:0}),
    (t:any)=>({...t,dispatch:[]}),
    (t:any)=>({...t,frames:t.frames.map((f:any)=>({...f,events:0}))})
  ]
  change.forEach((edit,i)=>{
    const path=join(run,'case-'+(i+1)+'.frames.json')
    save(path,edit(load(path)))
  })
  const {details}=read()
  expect(details.cases.map(c=>c.status)).toEqual(Array(8).fill('blocked'))
  expect(JSON.stringify(details)).not.toContain('private-answer')
})

it('permits extra diagnostic frames only on a failed case with an appended checkpoint',()=>{
  using tmp=temporary()
  const {read,run}=fixture(tmp.path,true)
  for(const i of [3,4,8]){
    const path=join(run,'case-'+i+'.frames.json'),trace=load(path)
    trace.frames.push({...trace.frames[1],tick:2,events:0})
    trace.tick=2
    if(i!==8)trace.failureCapture={status:'appended'}
    save(path,trace)
  }
  const {cases}=read().details
  expect(cases[2].status).toBe('blocked')
  expect(cases[3].status).toBe('failed')
  expect(cases[7].status).toBe('blocked')
  expect(cases[7].detail).toContain('E_INTENT')
})

it('does not infer graphics or trial success from old files when status or environment is incomplete',()=>{
  using tmp=temporary()
  const {packet,env,read}=fixture(tmp.path)
  for(const status of ['pending','missing','interrupted','invalid']){
    const result=readEvidence(tmp.path,packet,status)
    expect(result.details.graphics).toBe(false)
    expect(result.details.cases.every(c=>c.status==='pending')).toBe(true)
  }
  save(join(tmp.path,'environment.json'),{status:1,stdout:JSON.stringify({...env,graphicsReady:false,firstFailure:{code:'E_WEBGL2'}})})
  expect(read().details.environment).toMatch(/E_WEBGL2/)
  expect(read().files.size).toBe(0)
})
