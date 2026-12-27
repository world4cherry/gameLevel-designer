import {expect,it} from 'vitest'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {linkSync,mkdirSync,mkdtempDisposableSync,readFileSync,readdirSync,renameSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {authorDiagnosis,reviewHistory} from './author-diagnosis'
import {outsideFindings} from './author-review-evidence'
import {framingCoverage} from './framing-coverage'
import {gestureEvidence} from './author-review-input'
import {latest,requireAttempt} from './author-review-visual'
import {diagnoseInput} from './input-diagnosis'
import {assistLayout} from './layout-assist'
import {authorSizes} from './kit-inspection'
import {verifyDelivery} from './production'
import type {XYZ} from '../engine/types'

const sha=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex')
const temp=()=>{
  mkdirSync('.cache',{recursive:true})
  return mkdtempDisposableSync(resolve('.cache','作者复核 测试-'))
}

it('keeps the review switch outside the controlled channel',async()=>{
  const channel='./author-channel.mjs'
  const {permitted}=await import(channel)
  const task={key:'item@1'},dir='data/levels/item/1'
  expect(permitted(['diagnose',task.key],task,dir)).toBe(true)
  expect(permitted(['diagnose',task.key,'--review'],task,dir)).toBe(false)
})

it('checks rule anchors under nested negation as references, without changing the win condition',()=>{
  const level=structuredClone(verifyDelivery('../production/levels/lab/1',{draft:true}).level)
  level.scene.framing={profile:'parallel@1',min:[-5,-1,-5],max:[5,4,5]}
  const at={type:'at' as const,target:'orb',position:[0,0,6] as XYZ,tolerance:.1}
  level.winCondition={type:'not',child:{type:'hold',seconds:.2,child:{type:'not',child:at}}}
  const original=structuredClone(level.winCondition)
  const nested=framingCoverage(level)
  expect(level.winCondition).toEqual(original)
  expect(nested.outside).toContainEqual(expect.objectContaining({id:'orb',source:'trigger',stage:'at',axes:['z']}))
  level.winCondition=at
  expect(framingCoverage(level)).toEqual(nested)
})

it('keeps geometry sources, axis sides, rule points and separate poses without rounding at the boundary',()=>{
  const area={profile:'natural@1' as const,min:[-1,0,-1] as XYZ,max:[1,1,1] as XYZ}
  const row=(source:string,stage:string,left:number,x=0)=>({
    id:'shape',source,stage,position:[x,.5,0] as XYZ,axes:['x','y'],
    bounds:{min:[left,-.5e-6,0] as XYZ,max:[1+2e-6,.5,0] as XYZ}
  })
  const groups=outsideFindings(area,[
    row('colliders','initial',-1.95),row('/models/0','initial',-1.93),
    row('trigger','at',0),row('colliders','rail',0,1),row('colliders','rail',0,-1)
  ],'level','file.json#/outside')
  expect(groups).toHaveLength(5)
  expect(groups[0]).toMatchObject({id:'shape',stage:'initial',axis:'x',side:'min',
    unit:'m',count:2,limit:-1,delta:.95,category:'outline',
    sources:[{source:'colliders',path:'file.json#/outside/0'},{source:'/models/0',path:'file.json#/outside/1'}]})
  expect(groups[1].delta).toBeCloseTo(2e-6,12)
  expect(groups[2]).toMatchObject({category:'reference',count:1})
  expect(groups.slice(3).map(g=>g.position)).toEqual([[1,.5,0],[-1,.5,0]])
})

it('retains attributable failures in order while separating damaged, missing, interrupted and foreign evidence',()=>{
  const tmp=temp()
  try{
    function attempt(n:number,key='item@1',result?:unknown){
      const folder=join(tmp.path,'selfcheck/123456789012'+n+'-abc123')
      mkdirSync(folder,{recursive:true})
      if(key)writeFileSync(join(folder,'command.json'),JSON.stringify({op:'check',args:[key]}))
      if(result)writeFileSync(join(folder,'result.json'),typeof result==='string'?result:JSON.stringify(result))
      return folder
    }
    const started=attempt(0,'item@1',{exitCode:1,stderr:'E_HIT /steps/1'})
    writeFileSync(join(started,'replay.json'),JSON.stringify({stdout:'../../other/secret.json'}))
    attempt(1,'item@1','{')
    attempt(2,'item@2',{exitCode:1,stderr:'foreign'})
    attempt(3,'')
    attempt(4)
    attempt(5,'item@1',{exitCode:0,stdout:'{}'})
    const invalid=attempt(6)
    writeFileSync(join(invalid,'command.json'),'[')
    const history=reviewHistory('item@1',tmp.path,'')
    expect(history.failures.map(f=>f.symptom)).toEqual(['E_HIT /steps/1','缺少退出记录，保留中断现场后重试'])
    expect(history.failures.map(f=>f.evidence)).toEqual([
      'selfcheck/1234567890120-abc123/result.json','selfcheck/1234567890124-abc123/command.json'])
    expect(history.unreadable.map(x=>x.path.split('/').at(-1))).toEqual(['replay.json','result.json','command.json'])
    expect(history.unattributed).toHaveLength(1)
    expect(history.attempts.map(a=>a.state)).toEqual(['failed','unreadable','interrupted','success'])
    expect(()=>requireAttempt(history,{...latest(history,'check')!,kitHash:'same'},'same')).toThrow('E_STALE')
    expect(JSON.stringify(history)).not.toMatch(/secret|foreign/)
    expect(()=>authorDiagnosis('item@1',tmp.path,'')).toThrow()
  }finally{tmp.remove()}
})

it('rejects a wrong kit or interrupted newer check even when the previous exit was successful',()=>{
  const tmp=temp()
  try{
    const record=(n:number)=>{
      const base=join(tmp.path,'selfcheck/123456789012'+n+'-abc123')
      mkdirSync(base,{recursive:true})
      writeFileSync(join(base,'command.json'),JSON.stringify({op:'check',args:['item@1']}))
      return base
    }
    writeFileSync(join(record(1),'result.json'),JSON.stringify({exitCode:0,stdout:'{}',kitHash:'current'}))
    const requireCheck=(hash:string)=>{
      const history=reviewHistory('item@1',tmp.path,'')
      requireAttempt(history,latest(history,'check')!,hash)
    }
    expect(()=>requireCheck('current')).not.toThrow()
    expect(()=>requireCheck('other')).toThrow('E_STALE')
    record(2)
    expect(()=>requireCheck('current')).toThrow('E_STALE')
  }finally{tmp.remove()}
})

it('keeps the command failure when a replay, device, first-error attachment or result is swapped',()=>{
  const tmp=temp()
  try{
    const op='selfcheck/1234567890123-abc123',run='evidence/replay-bound',stem=run+'/case-1'
    const write=(p:string,data:unknown)=>{
      mkdirSync(dirname(join(tmp.path,p)),{recursive:true})
      writeFileSync(join(tmp.path,p),JSON.stringify(data))
    }
    const key='item@1',review=()=>reviewHistory(key,tmp.path,'')
    const replay={stdout:run+'\n',exitCode:1}
    write(op+'/command.json',{op:'check',args:[key]})
    write(op+'/result.json',{exitCode:1,stderr:'Error: E_REPLAY '+run+' inspect selfcheck replay.json'})
    write(op+'/replay.json',replay)
    const row={id:'item',revision:1,seed:33,mode:'touch',kind:'solution',caseId:'solve',
      result:'失败',path:stem+'.json',code:'E_HIT',firstFailure:'E_HIT /steps/2'}
    write(run+'/summary.json',{cases:[row]})
    const firstError={step:2,reason:'wrong-object',tick:4},file=stem+'.first-error.json'
    const input=[{pointerType:'touch',seq:1,tick:4,type:'pointerdown'}],dispatch=[{type:'down',step:2}]
    const report={levelId:'item',revision:1,seed:33,caseId:'solve',result:'失败',device:'Edge 1 390x844 touch',
      actual:{kind:'solution',samples:input,firstInputError:firstError},input:dispatch,errorCode:'E_HIT',
      evidence:[file],elapsedMs:200,failures:[row.firstFailure]}
    const trace={seed:33,errorCode:'E_HIT',firstFailure:row.firstFailure,elapsedMs:200,input,dispatch,
      diagnosis:{firstError,viewport:{width:390,height:844}}}
    write(row.path,report)
    write(file,trace)
    write(stem+'.frames.json',trace)
    expect(review().unreadable).toEqual([])
    for(const delta of [{device:'Edge 1 1280x720 mouse'},{actual:{...report.actual,kind:'author'}},
      {errorCode:'E_OTHER'},{failures:['E_HIT /steps/1']},{actual:{...report.actual,samples:[{pointerType:'mouse'}]}}]){
      write(row.path,{...report,...delta})
      const x=review()
      expect(x.failures[0].cases).toHaveLength(0)
      expect(x.unreadable).toEqual([{path:row.path,reason:expect.any(String)}])
    }
    write(row.path,report)
    for(const delta of [{diagnosis:{...trace.diagnosis,viewport:{width:1280,height:720}}},
      {input:[{...input[0],pointerType:'mouse'}]},{input:[{...input[0],tick:8}]},{dispatch:[]},
      {errorCode:undefined},{firstFailure:undefined},{elapsedMs:undefined},{failureCapture:{status:'appended'}},
      {diagnosis:'invalid'},{caseId:'other'},{revision:2},
      {elapsedMs:222},{errorCode:'E_OTHER'},{firstFailure:'E_HIT /steps/1'},{diagnosis:{firstError:null}}]){
      write(file,{...trace,...delta})
      const x=review()
      expect(x.failures[0].cases[0]).toMatchObject({presses:[],inputDiagnosis:null,code:row.code})
      expect(x.unreadable).toEqual([{path:file,reason:expect.any(String)}])
    }
    const final={input,dispatch,diagnosis:trace.diagnosis,draws:[{seq:5,tick:5,received:1}],
      failureCapture:{path:file,status:'appended',firstDrawSeq:5}}
    write(stem+'.frames.json',final)
    write(file,final)
    expect(review().failures[0].cases[0]).toMatchObject({presses:[],inputDiagnosis:null})
    expect(review().unreadable[0].path).toBe(file)
    renameSync(join(tmp.path,file),join(tmp.path,file+'.saved'))
    expect(review().unreadable[0].path).toBe(file)
    expect(review().failures[0].cases[0]).toMatchObject({inputDiagnosis:null})
    write(row.path,{...report,evidence:[stem+'.frames.json']})
    expect(review().failures[0].cases[0]).toMatchObject({presses:[],inputDiagnosis:null})
    expect(review().unreadable[0].path).toBe(stem+'.frames.json')
    write(row.path,{...report,evidence:[run+'/case-2.first-error.json']})
    expect(review().unreadable[0].path).toBe(row.path)
    write(row.path,report)
    write(file,trace)
    write(op+'/replay.json',{...replay,exitCode:0})
    write(op+'/result.json',{exitCode:1,stderr:'timeout'})
    expect(review().unreadable).not.toHaveLength(0)
    write(op+'/replay.json',replay)
    write(op+'/result.json',{exitCode:1,stderr:'E_REPLAY '+run,kitHash:'a'.repeat(64)})
    for(const delta of [{command:['--id','item','--revision','2']},{commit:'kit-'+'b'.repeat(64)},
      {cases:[{...row,result:'通过'}]},{cases:[{...row,execution:'run/1'}]}]){
      write(run+'/summary.json',{cases:[row],...delta})
      expect(review().unreadable).not.toHaveLength(0)
    }
    write(run+'/summary.json',{cases:[row],command:['--id','item','--revision','1'],commit:'kit-'+'a'.repeat(64)})
    expect(review().unreadable).toEqual([])
    for(const other of [{stdout:'evidence/replay-wrong',exitCode:1},{stdout:run,exitCode:0}]){
      write(op+'/replay.json',other)
      const x=review()
      expect(x.unreadable[0].path).toBe(op+'/replay.json')
      expect(x.failures[0]).toMatchObject({symptom:expect.stringContaining(run),cases:[]})
    }
    write(op+'/replay.json',replay)
    expect(review().failures).toEqual(authorDiagnosis(key,tmp.path,'').failures)
    const later='selfcheck/1234567890124-abc123'
    write(later+'/command.json',{op:'visual',args:[key]})
    const wrong={id:'item',revision:2}
    for(const entry of [{key:'item@2'},wrong,{info:wrong},{level:wrong},{review:{identity:wrong}}]){
      write(later+'/result.json',{exitCode:0,stdout:JSON.stringify(entry)})
      expect(review().unreadable[0].path).toBe(later+'/result.json')
      expect(review().attempts.at(-1)?.state).toBe('unreadable')
    }
    write(later+'/result.json',{exitCode:0,stdout:JSON.stringify({id:'item',revision:1})})
    expect(review().unreadable).toEqual([])
    for(const op of ['usage','draft']){
      write(later+'/command.json',{op,args:[key]})
      for(const k of ['item@2',key]){
        const usage={levels:[{key:k}]}
        write(later+'/result.json',{exitCode:0,stdout:JSON.stringify(op==='usage'?usage:{usage})})
        expect(review().attempts.at(-1)?.state).toBe(k===key?'success':'unreadable')
      }
    }
  }finally{tmp.remove()}
})

it('preserves the original first-error diagnosis and isolates mismatched report identities',()=>{
  const tmp=temp()
  try{
    const op='selfcheck/1234567890123-abc123',run='evidence/replay-first'
    const write=(name:string,data:unknown)=>{
      mkdirSync(dirname(join(tmp.path,name)),{recursive:true})
      writeFileSync(join(tmp.path,name),JSON.stringify(data))
    }
    write(op+'/command.json',{op:'check',args:['item@1']})
    write(op+'/result.json',{exitCode:1,stderr:'E_REPLAY'})
    write(op+'/replay.json',{stdout:run+'\n'})
    const row={id:'item',revision:1,seed:33,mode:'touch',kind:'solution',caseId:'solve',
      result:'失败',path:run+'/case-1.json',code:'E_HIT',firstFailure:'E_HIT /steps/2'}
    write(run+'/summary.json',{cases:[row]})
    const report={levelId:'item',revision:1,seed:33,caseId:'solve',result:'失败'}
    write(row.path,report)
    const firstError={step:2,reason:'wrong-object',tick:4}
    write(run+'/case-1.first-error.json',{diagnosis:{firstError,pending:[],risks:[]}})
    write(run+'/case-1.frames.json',{diagnosis:{firstError:null}})
    const review=()=>reviewHistory('item@1',tmp.path,'')
    expect(review().failures).toEqual(authorDiagnosis('item@1',tmp.path,'').failures)
    expect(review().failures[0].cases[0]).toMatchObject({inputDiagnosis:{firstError}})
    for(const bad of [{},{diagnosis:'bad'},{failureCapture:{status:'appended'}}]){
      write(run+'/case-1.first-error.json',bad)
      expect(review().unreadable[0].path).toBe(run+'/case-1.first-error.json')
      expect(review().failures[0].cases[0]).toMatchObject({inputDiagnosis:null})
    }
    write(run+'/case-1.first-error.json',{diagnosis:{firstError,pending:[],risks:[]}})
    write(row.path,{...report,revision:2})
    expect(review().failures[0].cases).toEqual([])
    expect(review().unreadable).toEqual([{path:row.path,reason:expect.any(String)}])
  }finally{tmp.remove()}
})

it('links an intentional camera gesture to receipts, both measured clocks and the next ray hit',()=>{
  const input=Array.from({length:8},(_,i)=>({
    type:i===0||i===7?'pointerdown':i===6?'pointerup':'pointermove',
    seq:i+1,x:i*10,y:10,tick:i,time:i*50,receivedAt:i*51,
    orbit:{yaw:i,pitch:45,zoom:1},hitId:i===7?'target':null,gesture:i===7?'click':'camera',
    ray:{hits:i===7?[{id:'target',distance:2}]:[]}
  }))
  const dispatch=input.map((e,i)=>({type:e.type.slice(7),x:e.x,y:e.y,step:i?i===7?3:i===6?2:1:0}))
  const trace={input,dispatch,frames:input.map((e,i)=>({tick:i,events:0,objects:[]}))}
  const test={kind:'author',id:'test',observeMs:0,
    steps:(['down','move','up','down'] as const).map(type=>({type,durationMs:0,timeoutMs:1000}))}
  const diagnosis=diagnoseInput(trace,test,{width:390,height:844},undefined,
    [{kind:'author',caseId:'test',step:0,gesture:'camera',result:'cameraChanged'}])
  const [turn,hit]=gestureEvidence(diagnosis,input)
  expect(turn).toMatchObject({cameraChanged:true,receipt:1,hit:null,nextPress:{hit:'target',receipt:8},
    drag:{differentIntermediate:5,receiptMs:306,eventMs:300,released:true}})
  expect(hit).toMatchObject({receipt:8,hit:'target',ray:[{id:'target',distance:2}],drag:null})
  expect(diagnosis.risks.some(r=>r.reason==='no-hit'&&r.step===0)).toBe(true)
  expect(diagnosis.issues.some(r=>r.reason==='no-hit'&&r.step===0)).toBe(false)
})

// Use the real public entry point and compiled kit with a small inventory.
// No graphics, network, distribution build or changes to the historical source.
async function kitFixture(root:string){
    const work='projects/lab/',dir=work+'data/levels/lab/1/'
    const read=(path:string)=>readFileSync(join(root,path),'utf8')
    const write=(path:string,contents:unknown)=>{
      mkdirSync(dirname(join(root,path)),{recursive:true})
      writeFileSync(join(root,path),typeof contents==='string'||Buffer.isBuffer(contents)?contents:JSON.stringify(contents))
    }
    const build='./release-tools.mjs'
    await (await import(build)).buildTools(join(root,'runtime'))
    for(const name of ['files','level'])write('tools/'+name+'.mjs',readFileSync('author/tools/'+name+'.mjs','utf8'))
    write('runtime/package.json',{version:'test'})
    write('runtime/kit.json',{players:{release:'release',observe:'observe'},budget:{}})
    write('licenses/test.txt','test')
    write('node_modules/playwright/package.json',{type:'module',main:'index.js'})
    write('node_modules/playwright/index.js','export const chromium={launch(){throw Error("unexpected graphics")}}')
    for(const file of ['package.json','lib/utilsBundle.js']){
      const path='node_modules/playwright-core/'+file
      write(path,readFileSync(path))
    }
    const audit='./author-archive.mjs'
    const {auditPublicFile}=await import(audit)
    for(const name of ['runtime/tools/kit.mjs','tools/level.mjs'])auditPublicFile(name,Buffer.from(read(name)))
    const inventory:Record<string,[number,string]>={}
    for(const folder of ['runtime','licenses','tools','node_modules/playwright','node_modules/playwright-core']){
      for(const name of readdirSync(join(root,folder),{recursive:true,withFileTypes:true})){
        if(!name.isFile())continue
        const file=join(name.parentPath,name.name),buf=readFileSync(file)
        inventory[file.slice(root.length+1).replaceAll('\\','/')]=[buf.length,sha(buf)]
      }
    }
    write('runtime-manifest.json',inventory)
    mkdirSync(join(root,work,'selfcheck'),{recursive:true})
    for(const name of ['level','solution','acceptance']){
      write(dir+name+'.json',readFileSync('../production/levels/lab/1/'+name+'.json','utf8'))
    }
    const run=(...args:string[])=>spawnSync(process.execPath,['tools/level.mjs',...args],
      {cwd:root,windowsHide:true,encoding:'utf8',maxBuffer:4*1024*1024})
    const success=(...args:string[])=>{
      const result=run(...args)
      expect(result.status,result.stderr).toBe(0)
      return {json:JSON.parse(result.stdout),stderr:result.stderr}
    }
    const review=()=>success('diagnose','lab@1','--review').json
    return {work,dir,read,write,run,success,review}
}

it.each([undefined,'perspective'])('checks all four image pairs even without a framing digest (%s)',async camera=>{
  const tmp=temp()
  try{
    const {work,dir,read,write,review}=await kitFixture(tmp.path)
    const level=JSON.parse(read(dir+'level.json'))
    if(camera){level.scene.camera=camera;write(dir+'level.json',level)}
    const kitHash=review().review.identity.kitHash
    const attempt='1234567890123-abc123',base=work+'selfcheck/'+attempt+'/'
    const preview=readFileSync('../production/levels/lab/1/preview.webp')
    write(dir+'preview.webp',preview)
    write(base+'release.webp',preview)
    const levelDir=join(tmp.path,dir)
    write(dir+'resources.json',verifyDelivery(levelDir,{draft:true}).resources)
    const doc=verifyDelivery(levelDir)
    write(work+'selfcheck/lab@1.capture.json',{kitHash,attempt,hash:doc.info.hash})
    write(base+'command.json',{op:'cover',args:['lab@1']})
    write(base+'result.json',{kitHash,exitCode:0,stdout:JSON.stringify(doc.info)})
    // Generated test imagery and observations exercise the reader, not a render.
    const {PNG}=createRequire(import.meta.url)('playwright-core/lib/utilsBundle')
    const image=(width:number,height:number,shade:number,filterType=0)=>{
      const data=Buffer.alloc(width*height*4,255)
      data[0]=shade
      return PNG.sync.write({data,width,height},{filterType}) as Buffer
    }
    for(const viewport of authorSizes){
      const [width,height]=viewport.split('x').map(Number)
      const frames=Array.from({length:32},(_,tick)=>({tick,objects:doc.level.objects.map(({id})=>({id}))}))
      const observation={frames,raw:{id:level.id,revision:level.revision},seed:level.seed,tick:31,dt:1/60,
        viewport:{width,height},visible:{orb:true},projection:{width,height,left:0,top:0,
          matrix:[.2,0,0,0,0,.1,0,0,0,0,.2,0,0,0,0,1]},
        ui:[{label:'暂停',left:10,top:10,width:48,height:48,control:true}]}
      write(base+'inspection-'+viewport+'.json',{observation,report:assistLayout(doc,undefined,observation,'author')})
      write(base+'layout-'+viewport+'.png',image(width,height,10))
      write(base+'overlay-'+viewport+'.png',image(width,height,80))
    }
    const valid=review().review
    expect(valid.sections.graphics).toMatchObject({status:'review',imageBinding:'legacy-no-image-digest'})
    expect(valid.sections.graphics.viewports).toHaveLength(4)
    expect(valid.findings.some((item:any)=>item.code==='legacy-capture-unbound')).toBe(true)
    const layout=base+'layout-360x800.png',overlay=base+'overlay-360x800.png'
    const good=readFileSync(join(tmp.path,layout)),copy=readFileSync(join(tmp.path,overlay))
    const crc=Buffer.from(good)
    crc[crc.length-13]^=1
    for(const bad of [Buffer.of(0),copy,image(360,800,80,1),image(390,844,20),
      image(360,800,255),crc,good.subarray(0,-7)]){
      write(layout,bad)
      expect(review().review.sections.graphics).toMatchObject({status:'stale',path:layout.slice(work.length)})
    }
    write(layout,good)
    const missing=join(tmp.path,base,'overlay-430x932.png'),aside=join(tmp.path,work,'aside.png')
    renameSync(missing,aside)
    expect(review().review.sections.graphics).toMatchObject({status:'stale',path:expect.stringContaining('overlay-430x932.png')})
    renameSync(aside,missing)
    expect(review().review.sections.graphics.viewports).toHaveLength(4)
  }finally{tmp.remove()}
},60000)

it('runs the explicit read-only review, preserves static stdout and recovers failures after source loss',async()=>{
  const tmp=temp()
  try{
    const root=tmp.path,{work,dir,read,write,review,run,success}=await kitFixture(root)
    for(const args of [['lab','--review'],['lab@1','--review','extra'],['../lab@1','--review'],['lab@1','--bad']]){
      const result=run('diagnose',...args)
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('E_ARGS')
    }
    expect(readdirSync(join(root,work,'selfcheck'))).toEqual([])
    expect(review().review.sections.framing.status).toBe('not-applicable')
    write(dir+'resources.json',{schemaVersion:1,id:'lab',revision:2,files:[]})
    const stalePlan=review().review
    expect(stalePlan.sections.data.status).toBe('blocked')
    expect(stalePlan.next.slice(0,3)).toEqual([expect.stringMatching(/revise.*compose/),
      'node tools/level.mjs compose lab@1','node tools/level.mjs draft lab@1'])
    success('compose','lab@1')
    expect(review().review.sections.data.status).toBe('current')
    const level=JSON.parse(read(dir+'level.json'))
    level.objects[1].position[0]=-.65
    Object.assign(level.scene,{camera:'perspective',framing:{profile:'natural@1',min:[-.3,-.5,-2],max:[2,4,2]}})
    write(dir+'level.json',level)
    const before=read(dir+'level.json')
    const reports=['draft','inputs','layout'].map(op=>success(op,'lab@1'))
    for(const result of reports){
      expect(result.stderr).toMatch(/记录 .*\r?\n待复核 .*活动区外 .*diagnose lab@1 --review/)
      expect(result.json).not.toHaveProperty('review')
    }
    expect(reports[0].json.inputs).toEqual(reports[1].json)
    expect(reports[1].json.issues).toEqual([])
    write(work+'selfcheck/layout-plan.json',{constraints:[{id:'orb',type:'ground',height:3.5}]})
    const first=review()
    expect(first).toMatchObject({schemaVersion:2,key:'lab@1',failures:[],unreadable:[],unattributed:[]})
    expect(first.review.sections).toMatchObject({data:{status:'current'},
      input:{replay:{status:'missing'},preflight:{issues:0}},graphics:{status:'missing'},
      visual:{stage:'graybox'},layout:{plan:{changed:['orb']}},export:{status:'unknown',evidence:'manual'}})
    const outside=first.review.findings.filter((x:any)=>x.code==='framing-outside')
    const source=outside.filter((x:any)=>x.source==='level')
    expect(source).toHaveLength(1)
    expect(source[0]).toMatchObject({id:'orb',stage:'initial',axis:'x',side:'min',unit:'m',count:2})
    expect(source[0].delta).toBeCloseTo(.95,6)
    expect(outside.some((x:any)=>x.source==='layout-plan'&&x.axis==='y')).toBe(true)
    expect(read(dir+'level.json')).toBe(before)
    const saved=first.review.staticEvidence.replace('review-static.json','review.json')
    expect(JSON.parse(read(work+saved))).toEqual(first)
    expect(success('diagnose','lab@1').json).toEqual({schemaVersion:1,key:'lab@1',failures:[]})
    write(work+'selfcheck/layout-plan.json',{constraints:[]})
    write(work+'budget.json',{level:1000000})
    const changed=review().review
    expect(changed.identity.kitHash).toBe(sha(first.review.identity.toolHash+'{"level":1000000}'))
    expect(changed.identity.hash).toBe(first.review.identity.hash)
    expect(changed.sections.layout.plan.changed).toEqual([])
    expect(changed.history.every((a:any)=>a.association==='stale')).toBe(true)
    expect(changed.findings.some((x:any)=>x.source==='layout-plan'&&x.axis==='y')).toBe(false)
    level.scene.framing={profile:'natural@1',min:[-.02,.51,-.02],max:[.02,.65,.02]}
    write(dir+'level.json',level)
    const failed=run('draft','lab@1')
    expect(failed.status).toBe(1)
    expect(failed.stderr).toContain('E_FRAMING')
    const blocked=review()
    expect(blocked.review.sections.framing).toMatchObject({status:'blocked',code:'E_FRAMING'})
    expect(blocked.failures).toEqual(success('diagnose','lab@1').json.failures)
    const stale='selfcheck/1234567890122-abcdef/'
    write(work+stale+'command.json',{op:'check',args:['lab@1']})
    write(work+stale+'result.json',{exitCode:0,stdout:'{}',kitHash:'old'})
    expect(review().review.sections.input.replay.status).toBe('stale')
    write(work+'selfcheck/1234567890123-abcdef/result.json',{exitCode:1})
    write(work+'selfcheck/1234567890124-abcdef/command.json','{')
    write(work+'budget.json','{')
    const broken=review()
    expect(broken.failures).toEqual(blocked.failures)
    expect(broken.review.sections.data).toMatchObject({status:'blocked',path:'budget.json'})
    expect(broken.unattributed).toHaveLength(1)
    expect(broken.unreadable).toHaveLength(1)
    write(work+'budget.json',{level:1})
    expect(review().review.sections.data.code).toBe('E_BUDGET')
    write(work+'budget.json',{})
    renameSync(join(root,dir,'level.json'),join(root,work,'lost.json'))
    expect(review().review.sections.data.code).toBe('E_MISSING')
    renameSync(join(root,dir),join(root,work,'old'))
    const missing=review()
    expect(missing.review.sections.data.code).toBe('E_MISSING')
    expect(missing.failures).toEqual(blocked.failures)
    linkSync(join(root,work,'lost.json'),join(root,work,'linked.json'))
    const unsafe=run('diagnose','lab@1','--review')
    expect(unsafe.status).toBe(1)
    expect(unsafe.stderr).toContain('E_PATH')
  }finally{tmp.remove()}
},60000)
