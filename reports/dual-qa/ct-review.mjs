// Independent QA for AT01, AT07, AT08 and AT16. Input is an already sealed
// engineering candidate. Do not import implementation validators or drivers.
// node ct-review.mjs [--registration DIR] WORKSHOP evidence/ct-ID PLAN_SHA256 [REALTIME_TRACE.json[.gz]]
// No last argument = preflight only. JSON to stdout. Never edits evidence.
import {readFileSync,readdirSync,statSync} from 'node:fs'
import {gunzipSync,inflateSync,crc32} from 'node:zlib'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {oracle} from './rt-oracle.mjs'
import {registration,bindCandidate} from './rt-registration.mjs'
const eq=assert.deepEqual
const sha=x=>createHash('sha256').update(x).digest('hex')
const hash=x=>sha(JSON.stringify(x))
const read=name=>JSON.parse(readFileSync(name))
function tree(root){
  return readdirSync(root,{recursive:true}).filter(n=>statSync(join(root,n)).isFile()).map(n=>n.replaceAll('\\','/'))
}
function manifest(root,names=tree(root)){
  const digest=createHash('sha256')
  for(const name of [...new Set(names)].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))){
    const buf=readFileSync(join(root,name))
    digest.update(sha(buf)+'\t'+buf.length+'\t'+name+'\n')
  }
  return digest.digest('hex')
}
function preflight(w,d,pin,reg){
  eq(sha(readFileSync(join(d,'plan.json'))),pin,'wrong sealed CT plan')
  const p=read(join(d,'plan.json'))
  const s=p.source
  eq([s.schema,s.commit,s.dirty,s.platform,s.arch,s.node,p.browser,p.scope],
    ['ct-browser/1','ed3aaba9b199a289120be27162e137cb1cd51f0e',true,'win32','x64','v24.16.0',reg.protocol.environment.version,'current'])
  assert.match(s.build,/^evidence\/controlled-[\w-]+$/)
  eq(sha(readFileSync(join(w,'package-lock.json'))),s.lock)
  const tools=['contracts','capabilities','engine','player','tools','workbench'].flatMap(
    part=>tree(join(w,part)).map(f=>part+'/'+f)
  ).filter(f=>!f.includes('node_modules/')&&!/\.(md|test\.[cm]?[jt]sx?)$/i.test(f))
  eq(manifest(w,[...tools,'index.html','package.json','tsconfig.json']),s.tools,'source identity')
  eq(manifest(join(w,'qa')),s.qa,'QA tools')
  eq(manifest(join(w,s.build)),s.controlled,'controlled build')
  eq(manifest(join(w,'dist-test')),s.observe,'observed build')
  const dist=join(w,'dist')
  eq(manifest(dist),s.player,'release build')
  const prod=join(w,'..','production')
  const expected=[],identities={},contents={},entries=[]
  const cases=[['L01','整理书桌',61501,['missing-mug','misaligned-row','held-mug']],
    ['L02','清理铁轨',61502,['blocked-car','partial-clear','held-rock','return-before-clear']],
    ['L03','送蜜蜂回家',42,['background','one-only','same-spot']]]
  for(const [id,label,seed,negative] of cases){
    const key=id+'@6',path='levels/'+id+'/6/'
    entries.push({id,revision:6,label})
    const [level,acceptance,solution]=['level','acceptance','solution'].map(name=>{
      const file=path+name+'.json',b=readFileSync(join(prod,file))
      identities['production/'+file]=sha(b)
      return JSON.parse(b)
    })
    eq(acceptance.cases.map(c=>c.id),negative)
    eq(level.seed,seed)
    const files=[path+'art.json',path+'level.json']
    for(const a of read(join(prod,files[0])).assets){
      const model='models/'+a.sha256+'.glb'
      eq(sha(readFileSync(join(prod,model))),a.sha256)
      files.push(model)
    }
    contents[key]=manifest(prod,files)
    const scripts=hash([solution,acceptance])
    function add(mode,group,test,increment=0){
      for(const variant of 'ABC')expected.push({key,group,mode,seed:seed+increment,
        caseId:test.id,offset:group==='offset'?4:0,scripts,viewport:mode==='mouse'?'1280x720':'390x844',test,variant})
    }
    const both=['mouse','touch']
    for(const m of both)for(const c of acceptance.cases){
      eq(c.observeMs,id==='L02'||c.id==='misaligned-row'?1100:950)
      eq(c.expected.settlements,0)
      add(m,'negative',{...c,kind:'author',timeoutMs:1000+c.observeMs+c.steps.reduce((sum,s)=>sum+s.timeoutMs,0)})
    }
    const solve={kind:'solution',id:'solve',steps:solution.steps,observeMs:0,timeoutMs:solution.timeoutMs,expected:{raw:{},tolerance:0,settlements:1}}
    for(let i=0;i<3;i++)for(const m of both)add(m,'normal-'+(i+1),solve,id==='L03'?i:0)
    add('touch','offset',solve)
  }
  // Digest of the nine independent QA input hashes, in original registration order.
  eq(hash(identities),'13ae6781955e7b3624173304a0b8568ed825392e1ae1cb0b6ce138edb641ff65')
  eq(p.contents,contents)
  eq(p.nav,{schemaVersion:1,defaultKey:'L01@6',entries})
  eq(p.jobs.length,123)
  eq(new Set(p.jobs.map(j=>j.session)).size,123)
  for(const [i,{session,...j}] of p.jobs.entries()){
    assert.match(session,/^[0-9a-f-]{36}$/)
    eq(j,expected[i],'plan row '+(i+1))
  }
  return p
}
function image(png,viewport){
  eq(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  const w=png.readUInt32BE(16),h=png.readUInt32BE(20)
  eq(w+'x'+h,viewport)
  eq(png[24],8)
  assert([2,6].includes(png[25]))
  const data=[]
  let type
  for(let i=8;i<png.length;){
    const end=i+8+png.readUInt32BE(i)
    type=png.toString('ascii',i+4,i+8)
    eq(crc32(png.subarray(i+4,end)),png.readUInt32BE(end))
    if(type==='IDAT')data.push(png.subarray(i+8,end))
    i=end+4
  }
  eq(type,'IEND')
  const raster=inflateSync(Buffer.concat(data))
  eq(raster.length,h*(1+w*(png[25]===2?3:4)))
}

function route(t,mode){
  const ct=t.commands?.length>0&&t.frames.every(f=>Number.isInteger(f.units))&&t.initial?.epoch
  const rt=t.dispatchClock&&t.timing&&t.dispatch?.length&&t.dispatch.every(s=>Number.isFinite(s.ms)&&s.ackMs>=s.ms)
  if(mode==='ct')assert(t.schema==='ct-browser/1'&&ct&&!rt,'MODE_CT')
  else assert(!t.schema&&!ct&&rt&&!t.commands&&t.input.every(e=>e.units===undefined),'MODE_RT')
}
function timeline(t){
  const order=(a,k)=>assert(a.every((e,i)=>Number.isFinite(e[k])&&e[k]>=0&&(!i||e[k]>=a[i-1][k])),'CLOCK')
  order(t.frames,'time')
  order(t.input,'time')
  order(t.input,'receivedAt')
  order(t.dispatch,'wall')
  order(t.draws,'time')
  order(t.draws,'units')
  const {epoch}=t.initial
  assert.match(epoch,/^[0-9a-f-]{36}$/)
  eq(t.initial,{epoch,seq:0,tick:0,units:0,received:0,draw:3,finished:false})
  assert(t.input.length>0&&t.input.length===t.dispatch.length&&t.input.length===t.raw.received,'RECEIPT')
  eq([t.rendered,t.tick+1],[t.draws.length,t.frames.length])
  assert(Number.isSafeInteger(t.observeAt.seq)&&t.observeAt.seq>0&&t.observeAt.seq<=t.commands.length,'OBSERVED')
  for(const [i,f] of t.frames.entries()){
    eq([f.tick,f.units],[i,50*i],'PHYSICS')
    assert(Number.isFinite(f.randomState))
  }
  let prev=t.initial,advances=[]
  for(const [i,{op,...state}] of t.commands.entries()){
    const {seq,tick,units,received,draw}=state
    eq(state.epoch,epoch,'EPOCH')
    eq(seq,i+1,'SEQUENCE')
    assert(!prev.finished,'COMMAND_AFTER_END')
    assert(Number.isSafeInteger(units)&&draw>prev.draw&&tick>=prev.tick&&tick<=t.tick,'STATE')
    const d=t.draws[draw-1]
    eq([d.tick,d.units,d.received],[tick,units,received],'DRAW')
    if(op==='advance'){
      assert(units>prev.units&&received===prev.received&&!prev.finished,'CROSSED_INPUT')
      advances.push(units)
    }else{
      eq(op,'barrier')
      eq([units,tick,received],[prev.units,prev.tick,prev.received+1],'BARRIER')
      const s=t.dispatch[received-1],e=t.input[received-1]
      eq([s.units,s.tick,s.seq,s.draw,e.units,e.tick,e.seq],[units,tick,received,prev.draw,units,tick,received],'RECEIPT')
      assert(s.wall<=s.ack&&(!prev.received||s.wall>=t.dispatch[received-2].ack)&&e.receivedAt>=e.time,'ACK')
    }
    if(seq===t.observeAt.seq)eq(state,t.observeAt,'OBSERVED')
    prev=state
  }
  eq(prev,t.last)
  eq([prev.tick,prev.received,prev.draw],[t.tick,t.input.length,t.draws.length])
  for(const [i,d] of t.draws.entries()){
    eq(d.seq,i+1)
    assert(d.startedAt<=d.time&&d.units>=50*d.tick&&d.tick<=t.tick)
    if(i<3)eq([d.units,d.tick,d.received],[0,0,0])
  }
  return advances
}
function project([x,y,z],p){
  const m=p.matrix
  const row=i=>m[i]*x+m[4+i]*y+m[8+i]*z+m[12+i]
  const den=row(3)
  assert(m.every(Number.isFinite)&&den>0&&Math.abs(row(2))<=den)
  return [p.left+p.width*(1+row(0)/den)/2,p.top+p.height*(1-row(1)/den)/2]
}
// Only the final wait of a solution can run past the completed presentation.
// These durations are fixed by the registered v6 levels and the 350ms hold.
function endpoint(t,j){
  const steps=j.test.steps
  const scheduled=steps.reduce((u,s)=>u+s.durationMs*3,0)
  eq(t.scheduledEnd,scheduled,'SCRIPT_END')
  assert(scheduled<=3*j.test.timeoutMs,'SCRIPT_BUDGET')
  if(j.test.kind!=='solution'){
    eq(t.observeAt.units,scheduled,'NEGATIVE_END')
    return scheduled
  }
  const duration=j.key==='L02@6'?10800:1050
  const victory=t.tick*50,terminal=victory+duration
  const h=t.presentation.history
  eq([t.frames.find(f=>f.events===1)?.tick,h[0]?.units,h[0]?.elapsed],[t.tick,victory,0],'VICTORY_START')
  eq([t.last.units,t.last.finished,h.at(-1)?.units,h.at(-1)?.elapsed,h.at(-1)?.pageShown],
    [terminal,true,terminal,duration/3000,true],'VICTORY_END')
  assert(h.every((p,i)=>p.units>=victory&&p.units<=terminal&&p.elapsed===(p.units-victory)/3000&&
    (!i||h[i-1].units<=p.units)&&p.pageShown===(i===h.length-1)),'PRESENTATION')
  if(terminal<scheduled){
    const tail=steps.at(-1)
    assert(tail.type==='wait'&&terminal>=scheduled-tail.durationMs*3,'EARLY_END')
    eq(t.observeAt,t.last,'WAIT_END')
    return terminal
  }
  eq(t.observeAt.units,scheduled,'SOLUTION_END')
  return scheduled
}
function schedule(t,j,advances){
  const stop=endpoint(t,j)
  let index=0,last,origin,push=false,shift=j.offset,now=0,down=false
  const expectedAdvances=[],waits=j.variant==='C'?[[0,0,600]]:[]
  const [width,height]=j.viewport.split('x').map(Number)
  function advance(goal){
    while(now<goal){
      const chunk=j.variant==='A'?1:j.variant==='B'?[1,7,13][expectedAdvances.length%3]:1000
      now=Math.min(goal,(Math.floor(now/50)+chunk)*50)
      expectedAdvances.push(now)
    }
  }
  for(const [k,step] of j.test.steps.entries()){
    const end=now+step.durationMs*3
    assert(step.durationMs<=step.timeoutMs)
    if(step.type==='wait'){advance(k===j.test.steps.length-1?stop:end);continue}
    const d=t.draws[t.dispatch[index].draw-1]
    let point
    if(step.target){
      assert(d.visible[step.target])
      point=d.screen[step.target]
      const o=t.frames[d.tick].objects.find(o=>o.id===step.target)
      const xy=project(o.position,d.projection)
      assert(xy.every((a,i)=>Math.abs(a-point[i])<1e-5),'TARGET_PROJECTION')
    }else if(step.world)point=project(step.world,d.projection)
    else if(step.repeat)point=origin
    else point=[step.x,step.y]
    function event(type,point){
      const e=t.input[index],s=t.dispatch[index++]
      eq([s.step,s.type,s.units,e.type,e.pointerType],[k,type,now,'pointer'+type,j.mode],'SCRIPT')
      eq([s.x,s.y],point,'POINT')
      assert([e.x,e.y].every((n,i)=>n>=0&&n<[width,height][i]))
      const precise=point.every((n,i)=>Math.fround(n)===[e.x,e.y][i])
      const floored=point.every((n,i)=>Math.floor(n)===[e.x,e.y][i])
      assert(precise||j.mode==='mouse'&&floored,'DELIVERY')
      if(type==='down'){
        assert(!down)
        down=true
        eq(s.target,step.target)
        eq(e.ray.projection,d.projection,'CAMERA')
        if(step.target){
          eq([e.hitId,e.visible,e.center],[step.target,true,d.screen[step.target]])
          if(shift)eq([e.x,e.y],[Math.fround(e.center[0]+4),Math.fround(e.center[1])])
        }
        push=e.gesture==='pending'&&step.durationMs===0
      }else{
        assert(down)
        if(type==='up')down=false
      }
      last=point
    }
    if(step.type==='move'){
      const from=last,begin=now
      for(let n=1;n<=10;n++){
        advance(begin+Math.round((end-begin)*n/10))
        const f=push&&j.test.steps[k-1].type==='down'?(n/10)*(2-n/10):n/10
        event('move',n===10?point:from.map((a,i)=>a+(point[i]-a)*f))
      }
      push=false
    }else{
      if(step.type==='up'){
        if(last.some((v,i)=>point[i]!==v))event('move',point)
      }else{
        if(j.variant==='C'&&step.target)waits.push([index,now,75])
        origin=[point[0]+shift,point[1]]
        event('down',origin)
        shift=0
      }
      advance(end)
      if(step.type!=='down')event('up',last)
    }
  }
  eq([index,now,shift,down],[t.input.length,t.observeAt.units,0,['held-rock','held-mug'].includes(j.caseId)])
  eq(t.waits.map(w=>[w.received,w.units,w.ms]),waits)
  assert(t.waits.every(w=>w.elapsed>=w.ms&&Number.isFinite(w.elapsed)))
  const budget=j.test.timeoutMs*3
  if(j.group==='negative'){
    advance(Math.max(now+j.test.observeMs*3,(t.observeAt.tick+1)*50))
    assert(now===t.last.units&&!t.last.finished&&t.tick>t.input.at(-1).tick,'WINDOW')
  }else{
    assert(t.last.finished&&t.presentation.history.at(-1)?.pageShown)
    while(now<t.last.units)advance(Math.min(t.last.units,now+1500))
  }
  assert(now<=budget)
  eq(advances,expectedAdvances,'CHUNKING')
}
function verify(t,j){
  route(t,'ct')
  eq([t.seed,t.raw.id+'@'+t.raw.revision,t.dt,t.ready,t.paused,t.errors,t.pauses],[j.seed,j.key,1/60,true,false,[],[]])
  schedule(t,j,timeline(t))
  const {raw,tolerance,settlements}=j.test.expected
  for(const [path,expected] of Object.entries(raw)){
    const actual=path.split('/').reduce((v,k)=>Array.isArray(v)&&!/^\d+$/.test(k)?v.find(x=>x.id===k):v[k],t.frames.at(-1))
    if(typeof expected==='number')assert(Number.isFinite(actual)&&Math.abs(expected-actual)<=tolerance,path)
    else eq(actual,expected,path)
  }
  return oracle(j.key,t,settlements)
}

function canonical(t){
  const cmp=(a,b)=>a===b?0:a<b?-1:1
  const pair=c=>{
    const reverse=cmp(c.from,c.to)||cmp(c.fromPart,c.toPart)
    return reverse<=0?c:{...c,from:c.to,to:c.from,fromPart:c.toPart,toPart:c.fromPart,normal:c.normal.map(x=>-x||0)}
  }
  return {
    frames:t.frames.map(({time,objects,contacts,...f})=>({...f,objects:objects.slice().sort((a,b)=>cmp(a.id,b.id)),
      contacts:contacts.map(pair).sort((a,b)=>cmp(JSON.stringify(a),JSON.stringify(b)))})),
    samples:t.input.map(({time,pointerId,receivedAt,...e})=>e),
    pictures:t.draws.map(({time,startedAt,particles,...d})=>d),
    presentation:t.presentation.history.map(({time,...x})=>x),
    audio:t.audio
  }
}
function compare(a,b,field=''){
  if(a===b)return
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
    for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
      compare(a[key],b[key],field+'/'+(a[key]?.id??key))
    }
    return
  }
  throw Error('DIVERGENCE '+field+' '+a+' vs '+b)
}
// A new job number/session/epoch cannot convert a recycled recording into
// another independent run. Keep wall time here, unlike canonical comparison.
const witness=t=>hash([t.frames,t.input,t.dispatch,t.draws])
function unique(t,seen){
  const digest=witness(t)
  assert(!seen.has(digest),'REUSE')
  seen.add(digest)
}
function challenge(t,peer,j,rt){
  const checks=[]
  const base=canonical(t)
  const existing=new Set([witness(peer)])
  route(rt,'rt')
  verify(t,j)
  compare(base,canonical(peer))
  function probe(name,stage,code,clean,mutate,check){
    const original=hash(clean)
    check(clean)
    const copy=structuredClone(clean)
    mutate(copy)
    const mutated=hash(copy)
    assert.notEqual(original,mutated)
    let error
    try{check(copy)}catch(e){error=e.message.split('\n')[0]}
    assert(error?.startsWith(code),'undetected or unrelated failure '+name+' '+error)
    eq(hash(clean),original)
    check(clean)
    checks.push({id:'CT'+String(checks.length+1).padStart(2,'0'),name,stage,code,error,original,mutated,restored:true})
  }
  probe('CT as RT','mode','MODE_RT',rt,x=>Object.assign(x,t,{schema:undefined}),x=>route(x,'rt'))
  probe('RT as CT','mode','MODE_CT',t,x=>{
    for(const k in x)delete x[k]
    Object.assign(x,rt,{schema:t.schema})
  },x=>route(x,'ct'))
  probe('stale epoch','command','EPOCH',t,x=>x.commands[0].epoch=peer.initial.epoch,timeline)
  probe('order inversion','command','SEQUENCE',t,x=>[x.commands[0],x.commands[1]]=[x.commands[1],x.commands[0]],timeline)
  probe('advance through input','command','CROSSED_INPUT',t,x=>x.commands.find(c=>c.op==='barrier').op='advance',timeline)
  probe('changed tick','frame','PHYSICS',t,x=>x.frames[1].tick++,timeline)
  probe('missing receipt','input','RECEIPT',t,x=>x.input.pop(),timeline)
  probe('projection swap','screen','CAMERA',t,x=>x.input[0].ray.projection.matrix[12]+=.25,x=>verify(x,j))
  probe('backwards time','clock','CLOCK',t,x=>x.draws[2].time=x.draws[1].time-1,timeline)
  probe('state field mutation','canonical','DIVERGENCE /frames/1/objects/',t,
    x=>x.frames[1].objects[0].position[0]+=.01,x=>compare(base,canonical(x)))
  probe('rename recycled artifact','identity','REUSE',t,x=>{
    const {session,job}=x
    Object.assign(x,peer,{session,job})
  },x=>unique(x,new Set(existing)))
  probe('short negative window','duration','WINDOW',t,x=>x.last.units-=50,x=>schedule(x,j,x.commands.filter(c=>c.op==='advance').map(c=>c.units)))
  eq(checks.length,12)
  return checks
}

function review(dir,p,pin,realtime){
  const started=read(join(dir,'started.json')),index=read(join(dir,'index.json'))
  eq([started.pin,index.pin,index.results.length],[pin,pin,123])
  const rows=[],seen=new Set(),epochs=new Set(),files=new Set()
  let reference,first,renderer,checks
  for(const [i,j] of p.jobs.entries()){
    const id=String(i+1).padStart(3,'0')
    const bytes=readFileSync(join(dir,id+'.json.gz')),png=readFileSync(join(dir,id+'.png'))
    const result={session:j.session,trace:sha(bytes),png:sha(png),errors:[]}
    eq(result,index.results[i],id)
    const t=JSON.parse(gunzipSync(bytes))
    eq([t.session,t.pin,t.job],[j.session,pin,hash(j)],id)
    assert(Date.parse(t.start)>=Date.parse(started.start)&&Date.parse(t.end)>=Date.parse(t.start),'run clock '+id)
    renderer??=t.renderer
    assert(renderer&&renderer===t.renderer,id)
    assert(!epochs.has(t.initial.epoch)&&!files.has(result.trace),id)
    epochs.add(t.initial.epoch)
    files.add(result.trace)
    unique(t,seen)
    image(png,j.viewport)
    try{
      const verdict=verify(t,j)
      const state=canonical(t)
      if(j.variant==='A'){reference=state;first=t}
      else compare(reference,state)
      if(i===1){
        const rt=readFileSync(realtime)
        checks=challenge(first,t,p.jobs[0],JSON.parse(realtime.endsWith('.gz')?gunzipSync(rt):rt))
      }
      rows.push({id,key:j.key,group:j.group,mode:j.mode,caseId:j.caseId,seed:j.seed,variant:j.variant,
        received:t.input.length,tick:t.tick,scheduledEnd:t.scheduledEnd,observeAt:t.observeAt.units,
        units:t.last.units,canonical:hash(state),oracle:verdict,proof:hash(result)})
    }catch(e){
      console.error(id,j.key,j.group,j.mode,j.caseId,j.variant)
      throw e
    }
  }
  const s=p.source
  const summary={schemaVersion:1,mode:'ct-browser',planHash:pin,buildHash:s.controlled,
    playerHash:s.player,observeHash:s.observe,entries:Object.entries(p.contents).map(([key,contentHash])=>({
      key,contentHash,rows:rows.filter(r=>r.key===key).map(({group,caseId,mode,seed,variant,proof})=>({
        group,caseId,mode,seed,pass:'ABC'.indexOf(variant)+1,result:'通过',code:'',proof
      }))
    }))}
  eq(read(join(dir,'summary.json')),summary)
  return {renderer,independentEpochs:epochs.size,uniqueRecordings:seen.size,verified:rows.length,
    settlements:rows.filter(r=>r.oracle.actual!==null).length,negative:rows.filter(r=>r.group==='negative').length,
    exactOffset:rows.filter(r=>r.group==='offset').length,rows,checks}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2)
  const reg=args[0]==='--registration'?registration(resolve(args.splice(0,2)[1])):registration()
  const [w,relative,pin,realtime,...extra]=args
  assert(relative&&/^evidence\/ct-[\w-]+$/.test(relative)&&pin&&!extra.length)
  const dir=resolve(w,relative)
  const candidate=bindCandidate(reg,w)
  const p=preflight(w,dir,pin,reg)
  const report={pin,batch:p.batch,source:p.source,scope:p.scope,browser:p.browser,expected:p.jobs.length,
    started:new Date(),stage:realtime?'review':'preflight',registration:reg.planHash,candidate}
  if(realtime)Object.assign(report,review(dir,p,pin,realtime))
  console.log(JSON.stringify({...report,completed:new Date()},null,2))
}
