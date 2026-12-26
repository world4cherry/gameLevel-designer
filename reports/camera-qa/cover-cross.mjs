// Run from the tested checkout's workshop directory with Node 24 and --import tsx.
// Input is the directory created by experiments/at18-unpack.py. Never run a command
// in that directory. Only its original inventory is copied to two new workspaces.
// node --import tsx <absolute cover-cross.mjs> <AT18 folder> <new sibling folder>
// Repeat with --audit at the end to read and verify a completed run, without
// launching a browser or repeating any CLI action. Keep logs outside both folders.
// All six deliberately rejected 'check' commands must stop before starting replay.
// Cover recovery is verified by the author visual command and the workbench
// reader. No passing gameplay result or art decision is produced by this script.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync,spawnSync} from 'node:child_process'
import {appendFileSync,cpSync,existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,
  realpathSync,writeFileSync} from 'node:fs'
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {crc32,inflateSync} from 'node:zlib'

const [unpacked,destination,mode,...extra]=process.argv.slice(2)
assert(unpacked&&destination&&!extra.length&&(!mode||mode==='--audit'),
  'node --import tsx <cover-cross.mjs> <AT18 directory containing unpack.json and kit> <new directory> [--audit]')
assert.equal(process.versions.node.split('.')[0],'24')
const audit=mode==='--audit'
const direct=p=>realpathSync.native(resolve(p))
const workshop=direct('.'),repo=dirname(workshop),source=join(repo,'production/levels/L01/6')
const unp=direct(unpacked),kit=join(unp,'kit'),script=direct(fileURLToPath(import.meta.url))
const out=join(direct(dirname(resolve(destination))),basename(resolve(destination)))
const key='L01@6',id='L01',subject='mug'
const sizes=['390x844','1280x720','360x800','430x932']
const profiles={B:'mild@1',C:'natural@1'}
const sourceFiles=['level.json','layout.json','solution.json','acceptance.json']
const coverFiles=['release.webp',...sizes.flatMap(s=>['layout-'+s+'.png','overlay-'+s+'.png','inspection-'+s+'.json']),
  'colliders.png','colliders.json','requests.json']
const sha=b=>createHash('sha256').update(b).digest('hex')
const digest=x=>sha(JSON.stringify(x))
const read=p=>{
  const st=lstatSync(p)
  assert(st.isFile()&&st.nlink===1&&direct(p)===resolve(p),'expected an ordinary file '+p)
  return readFileSync(p)
}
const json=b=>JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''))
const load=p=>json(read(p))
const put=(p,b)=>{assert(!audit);writeFileSync(p,b,{flag:'wx'})}
const save=(p,x)=>put(p,JSON.stringify(x,null,2)+'\n')
const slash=x=>x.split(sep).join('/')
const now=()=>new Date().toISOString()
const local=p=>slash(relative(out,p))
const inside=(base,target)=>{
  const r=relative(base,target)
  return !isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)
}
const env={...process.env,NODE_PATH:'',NODE_OPTIONS:'',GIT_OPTIONAL_LOCKS:'0'}
for(const k of ['ATTEMPT','CATALOG','LEVELS','KIT_HASH','LEVEL_BUDGET','KIT_BYTES','OPERATOR_TRIAL'])delete env[k]
const getModule=name=>import(pathToFileURL(join(workshop,name)).href)
function lines(entries){
  return entries.sort((a,b)=>Buffer.compare(Buffer.from(a[0]),Buffer.from(b[0])))
    .map(([name,hash,n])=>hash+'\t'+n+'\t'+name+'\n').join('')
}
function manifest(base,omit=[]){
  const rows=[]
  function visit(dir){
    assert(lstatSync(dir).isDirectory()&&direct(dir)===dir,'directory '+dir)
    for(const e of readdirSync(dir,{withFileTypes:true})){
      const file=join(dir,e.name),name=slash(relative(base,file))
      if(omit.includes(name))continue
      if(e.isDirectory())visit(file)
      else{
        const data=read(file)
        rows.push([name,sha(data),data.length])
      }
    }
  }
  visit(base)
  return lines(rows)
}

// Reconstruct the release input list independently, from the checkout actually
// supplying openArt. A build from the wrong tree must fail before any browser starts.
function sourceIdentity(){
  const scope=['author','author-player','player','capabilities','contracts','engine','tools','workbench',
    'package.json','package-lock.json','tsconfig.json','../art-review/catalog/choose.mjs']
  const git=(...args)=>execFileSync('git',['--no-optional-locks',...args],{cwd:workshop,env,
    windowsHide:true,encoding:'utf8',maxBuffer:8*1024*1024})
  const files=git('ls-files','-z','--cached','--others','--exclude-standard','--',...scope).split('\0').filter(Boolean)
  const inputs=lines(files.map(name=>{
    const b=read(resolve(workshop,name))
    return [slash(relative(repo,resolve(workshop,name))),sha(b),b.length]
  }))
  return {inputs:sha(inputs),commit:git('rev-parse','HEAD').trim(),lock:sha(read(join(workshop,'package-lock.json'))),
    script:sha(read(script)),trial:sha(read(join(workshop,'experiments/lens-comparison/cases.mjs'))),
    files:Object.fromEntries([...sourceFiles,'art.json'].map(n=>[n,sha(read(join(source,n)))]))}
}
assert.equal(basename(workshop),'workshop','run from the candidate workshop directory')
const unpack=load(join(unp,'unpack.json'))
assert.equal(unpack.builds.length,2)
const builds=unpack.builds.map(direct)
assert.notEqual(builds[0],builds[1])
for(const p of [repo,unp,...builds])assert(!inside(p,out),'choose a separate output path outside '+p)
if(!audit)assert(!existsSync(out),'existing output, supply a fresh directory')
const meta=load(join(builds[0],'build.json'))
assert.deepEqual(load(join(builds[1],'build.json')),meta)
assert.deepEqual(meta.origin,unpack.sources)
assert.deepEqual(meta.players,unpack.players)
assert.equal(meta.contents,unpack.contents)
assert.equal(meta.sha256,unpack.zip)
assert.match(meta.version,/^\d+\.\d+\.\d+(-rc\.\d+)?$/)
assert.equal(meta.origin.branch,'main')
const zip='AI-Level-Authoring-v'+meta.version+'.zip'
for(const root of builds)assert.equal(sha(read(join(root,zip))),meta.sha256,'archive '+root)
const origin=sourceIdentity()
for(const field of ['commit','lock','inputs'])assert.equal(origin[field],meta.origin[field],field+' differs from ZIP build')
const contents=read(join(kit,'CONTENTS.sha256'))
assert.equal(sha(contents),meta.contents)
const inventory=new Map([['CONTENTS.sha256',meta.contents]])
for(const row of contents.toString('utf8').trimEnd().split('\n')){
  const [,hash,name]=/^([a-f0-9]{64})  (.+)$/.exec(row)??[]
  assert(name&&!inventory.has(name)&&!/[\\:\t\r\n]/.test(name)&&!isAbsolute(name)
    &&name.split('/').every(x=>x&&x!=='.'&&x!=='..')&&!/^(projects|output|\.author-check)\//.test(name),row)
  inventory.set(name,hash)
}
assert.equal(inventory.size,meta.files)
assert.equal(inventory.size,unpack.files)
function verifyKit(root,copyTo){
  for(const [name,expected] of inventory){
    const data=read(join(root,name))
    assert.equal(sha(data),expected,'inventory '+name)
    if(copyTo){
      assert(!audit&&inside(out,copyTo))
      mkdirSync(dirname(join(copyTo,name)),{recursive:true})
      put(join(copyTo,name),data)
    }
  }
}
const {openArt}=await getModule('workbench/art/review.ts')
const {trial}=await getModule('experiments/lens-comparison/cases.mjs')
const original=load(join(source,'level.json'))
const levels=Object.fromEntries(Object.keys(profiles).map(code=>[code,trial(original,code)]))
for(const [code,profile] of Object.entries(profiles)){
  assert.deepEqual(levels[code],{...original,scene:{...original.scene,camera:'perspective',
    framing:{profile,min:[-4,-.5,-3.5],max:[4,3.5,3.5]}}})
}
const placement=load(join(source,'layout.json')).placements.find(o=>o.bind===subject)
assert(placement&&!placement.stretch)
const catalog=read(join(kit,'runtime/catalog/assets.json'))
assert.equal(sha(catalog),inventory.get('runtime/catalog/assets.json'))
const asset=json(catalog).assets.find(a=>a.id===placement.asset)
assert(asset&&asset.size.length===3&&asset.size.every(x=>x>0))
const sample={schemaVersion:1,id,revision:6,stage:'sample',instances:[{id:subject,sample:'cup'}],
  samples:[{id:'cup',category:'mug',size:asset.size.map(x=>placement.extent*x/Math.max(...asset.size)),
    version:1,axes:['x','y','z'],tolerance:.02,fit:'uniform',purpose:'相机采集身份隔离演练',
    reference:asset.id+' '+asset.sha256,unit:'m'}]}
const expected={
  schemaVersion:1,scope:'L01@6 B/C cover and sample evidence integrity only',origin,key,profiles,
  zip:unpack.zip,players:unpack.players,version:meta.version,contents:unpack.contents,unpack:sha(read(join(unp,'unpack.json'))),
  variants:Object.fromEntries(Object.keys(profiles).map(code=>[code,digest(levels[code])])),sample,
  workbench:'openArt.state in rehearsal mode, no decisions',author:'tools/level.mjs visual, first check must refuse before replay',
  sizes,coverFiles,failures:{png:'E_STALE /capture',inspection:'E_LAYOUT /inspection/SIZE/projection',
    webp:'E_STALE /capture/release.webp',colliders:'E_STALE /capture',whitespace:'E_STALE /capture'},
  controls:['each donor PNG decoded and different','replace exactly one file','no marker or input change',
    'restore bytes, author visual output and workbench proof after every fault','neither workspace has decisions']}

// Check the compressed stream, CRCs, filters and decoded pixels independently.
// Different PNG metadata or compression alone must never qualify a donor.
function pixels(bytes,size){
  const [w,h]=size.split('x').map(Number)
  assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a')
  assert.equal(bytes.toString('ascii',12,16),'IHDR')
  assert.equal(bytes.readUInt32BE(16),w)
  assert.equal(bytes.readUInt32BE(20),h)
  assert.equal(bytes[24],8)
  assert([2,6].includes(bytes[25]))
  assert(bytes[26]===0&&bytes[27]===0&&bytes[28]===0)
  const blocks=[]
  let ended=false
  for(let i=8;i<bytes.length;){
    assert(!ended&&i+12<=bytes.length)
    const end=i+8+bytes.readUInt32BE(i),tag=bytes.toString('ascii',i+4,i+8)
    assert(end+4<=bytes.length)
    assert.equal(crc32(bytes.subarray(i+4,end)),bytes.readUInt32BE(end))
    if(tag==='IDAT')blocks.push(bytes.subarray(i+8,end))
    if(tag==='IEND'){assert.equal(end,i+8);ended=true}
    i=end+4
  }
  assert(ended&&blocks.length)
  const n=bytes[25]===2?3:4,stride=w*n,len=(stride+1)*h
  const raw=inflateSync(Buffer.concat(blocks),{maxOutputLength:len})
  assert.equal(raw.length,len)
  const rgba=Buffer.alloc(w*h*4,255)
  function paeth(a,b,c){
    const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c)
    return da<=db&&da<=dc?a:db<=dc?b:c
  }
  for(let y=0;y<h;y++){
    const start=y*(stride+1)+1,f=raw[start-1]
    assert(f<=4)
    for(let i=0;i<stride;i++){
      const at=start+i,left=i<n?0:raw[at-n],top=y?raw[at-stride-1]:0,diag=y&&i>=n?raw[at-stride-1-n]:0
      raw[at]+=f===0?0:f===1?left:f===2?top:f===3?(left+top)>>1:paeth(left,top,diag)
      rgba[(y*w+Math.floor(i/n))*4+i%n]=raw[at]
    }
  }
  return sha(rgba)
}

function paths(code){
  const dir=join(out,code),root=join(dir,'kit'),project=join(root,'projects',id)
  return {code,dir,root,project,baseline:join(dir,'original'),logs:join(dir,'calls'),
    home:join(dir,'empty-home'),level:join(project,'data/levels/L01/6'),work:join(project,'selfcheck')}
}
const marker=key+'.capture.json'
function identify(p){
  const cap=load(join(p.work,marker))
  assert.match(cap.attempt,/^\d{13}-[a-zA-Z0-9]{6}$/)
  const folder=join(p.work,cap.attempt)
  const get=name=>read(join(folder,name))
  const files=coverFiles.map(name=>[name,sha(get(name))])
  assert.equal(cap.captures,digest([cap.kitHash,cap.hash,cap.attempt,files]),'capture marker')
  const cmd=json(get('command.json')),result=json(get('result.json'))
  assert.equal(cmd.op,'cover')
  assert.deepEqual(cmd.args,[key])
  assert.equal(result.kitHash,cap.kitHash)
  assert.equal(result.exitCode,0)
  assert.equal(JSON.parse(result.stdout).hash,cap.hash)
  assert.equal(cap.hash,sha(manifest(p.level)))
  assert(get('release.webp').equals(read(join(p.level,'preview.webp'))))
  assert(get('colliders.png').equals(get('overlay-390x844.png')))
  const req=json(get('requests.json'))
  assert.deepEqual(req.map(v=>v.build),['dist','dist-test'])
  for(const r of req){
    assert.deepEqual(r.errors,[])
    assert.equal(new URL(r.url).hostname,'127.0.0.1')
    assert(r.requests.includes('/levels/L01/6/level.json'))
  }
  const images={},lenses={}
  for(const size of sizes){
    for(const role of ['layout','overlay']){
      const name=role+'-'+size+'.png'
      images[name]=pixels(get(name),size)
    }
    assert.notEqual(images['layout-'+size+'.png'],images['overlay-'+size+'.png'])
    const {observation:o}=json(get('inspection-'+size+'.json')),f=o.framing
    if(size==='390x844'){
      images['colliders.png']=pixels(get('colliders.png'),size)
      assert.equal(images['colliders.png'],images['overlay-'+size+'.png'])
      assert.deepEqual(json(get('colliders.json')),{initial:o.frames[0],current:o.frames.at(-1),projection:o.projection})
    }
    assert.equal(o.viewReady,true)
    assert.deepEqual(o.raw,{id,revision:6})
    assert.equal(o.seed,original.seed)
    assert.equal(o.frames.length,32)
    assert.equal(o.projection.width+'x'+o.projection.height,size)
    assert.equal(f.profile,profiles[p.code])
    assert.equal(f.tick,o.tick)
    assert.equal(f.zoom,1)
    assert.equal(f.displayFactor,1)
    assert.equal(f.matrix.length,16)
    assert(f.matrix.every(Number.isFinite))
    assert.deepEqual(o.projection.matrix,f.matrix)
    const r=p.code==='B'?26:11.5
    assert(Math.abs(f.radius-r)<1e-6)
    const eye=[0,.4+12*r/Math.hypot(12,10),10*r/Math.hypot(12,10)]
    assert.equal(f.eye.length,3)
    assert(eye.every((v,i)=>Math.abs(f.eye[i]-v)<1e-6))
    lenses[size]={profile:f.profile,radius:f.radius,eye:f.eye,matrix:f.matrix,tick:f.tick}
  }
  for(const name of sourceFiles){
    if(name==='level.json')assert.deepEqual(load(join(p.level,name)),levels[p.code])
    else assert.equal(sha(read(join(p.level,name))),origin.files[name])
  }
  // The historical document places assets before models. compose appends it
  // last. Compare all decoded values, independently of property order and -0.
  const art=dir=>JSON.parse(JSON.stringify(load(join(dir,'art.json'))))
  assert.deepEqual(art(p.level),art(source))
  assert.deepEqual(load(join(p.work,key+'.visual.json')),sample)
  assert.deepEqual(readdirSync(join(p.project,'evidence')),[],'no input replay should have begun')
  assert(!existsSync(join(p.home,'art-review')),'unexpected decision storage')
  return {cap,files,images,lenses,attemptTree:sha(manifest(folder)),projectData:sha(manifest(join(p.project,'data')))}
}
function desk(p,project=p.project){
  return openArt({home:p.home,mode:'演练',key,project,build:builds[0]})
}
function accepted(s,cap){
  const state=s.state()
  assert.equal(state.key,key)
  assert.equal(state.contentHash,cap.hash)
  assert.equal(state.stage,'sample')
  assert.equal(state.mode,'演练')
  assert.equal(state.eligible,false)
  assert.equal(state.complete,false)
  assert.equal(state.seq,0)
  assert.deepEqual(state.history,[])
  assert.equal(state.rows.length,1)
  assert.equal(state.rows[0].id,subject)
  assert.equal(state.rows[0].decision,undefined)
  assert.match(state.proof,/^[a-f0-9]{64}$/)
  assert.equal(state.views.filter(v=>v.objectId===null).length,8)
  assert.equal(state.views.filter(v=>v.objectId===subject).length,6)
  return state
}
function checkViews(session,state){
  for(const [i,v] of state.views.entries()){
    assert.equal(sha(session.image(state.proof,i,false)),v.image.sha256)
    assert.equal(sha(session.image(state.proof,i,true)),v.overlay.sha256)
  }
}
let count=0
const calls=[]
function cli(p,op,reject=false){
  assert(!audit&&inside(out,p.root)&&direct(p.root)===p.root)
  const args=['tools/level.mjs',op,...(['doctor','list'].includes(op)?[]:[key])]
  const start=now(),step=++count
  const r=spawnSync(process.execPath,args,{cwd:p.root,env,encoding:'utf8',windowsHide:true,
    timeout:300000,maxBuffer:32*1024*1024})
  const log=join(p.logs,String(step).padStart(3,'0')+'-'+op+'.json')
  const detail={step,start,end:now(),args,exit:r.status,signal:r.signal,error:r.error?.message,
    stdout:r.stdout,stderr:r.stderr}
  save(log,detail)
  const item={step,code:p.code,op,reject,exit:r.status,log:local(log),sha256:sha(read(log))}
  calls.push(item)
  if(r.error)throw r.error
  if(reject)return {...item,error:r.stderr.trim(),stdoutBytes:Buffer.byteLength(r.stdout)}
  assert.equal(r.status,0,p.code+' '+op+' '+r.stderr.slice(-1400)+' '+r.stdout.slice(-400))
  return JSON.parse(r.stdout)
}
function prepare(p){
  console.log(now(),p.code,'install inventory and capture',key,profiles[p.code])
  mkdirSync(p.dir)
  mkdirSync(p.logs)
  mkdirSync(p.home)
  verifyKit(kit,p.root)
  const doctor=cli(p,'doctor')
  assert.deepEqual(doctor.players,unpack.players)
  assert(doctor.browserVersion&&doctor.browserVersion!=='未启动')
  assert.deepEqual(cli(p,'list'),[])
  for(const dir of [p.level,p.work,join(p.project,'data/models'),join(p.project,'evidence')])mkdirSync(dir,{recursive:true})
  for(const name of sourceFiles){
    if(name==='level.json')save(join(p.level,name),levels[p.code])
    else put(join(p.level,name),read(join(source,name)))
  }
  save(join(p.work,key+'.visual.json'),sample)
  assert.deepEqual(cli(p,'list'),[{id,revisions:[6]}])
  cli(p,'compose')
  assert.equal(cli(p,'draft').draft,true)
  const layout=cli(p,'layout')
  assert.deepEqual(layout.camera.framing,levels[p.code].scene.framing)
  const cover=cli(p,'cover')
  const identity=identify(p),{cap}=identity
  assert.equal(cover.hash,cap.hash)
  assert.equal(cap.kitHash,doctor.kitHash)
  const visual=cli(p,'visual')
  assert.equal(visual.stage,'sample')
  assert.equal(visual.id,id)
  const submission=cli(p,'review-art')
  assert.deepEqual(submission.capture,cap)
  assert.deepEqual(submission.players,unpack.players)
  assert.equal(submission.views,14)
  assert.equal(submission.stage,'sample')
  assert.deepEqual(submission.objects,[subject])
  const session=desk(p),state=accepted(session,cap)
  checkViews(session,state)
  cpSync(p.project,p.baseline,{recursive:true,errorOnExist:true,force:false})
  const originalTree=sha(manifest(p.baseline))
  assert.equal(originalTree,sha(manifest(p.project)))
  const record={code:p.code,browser:doctor.browserVersion,identity,proof:state.proof,
    visual:digest(visual),qualityStatus:visual.status,issues:visual.issues.map(({id,rule,code,status})=>({id,rule,code,status})),
    sampleStatus:state.rows[0].status,views:submission.views,originalTree}
  save(join(p.dir,'baseline.json'),record)
  console.log(now(),p.code,'original',cap.captures,state.proof)
  return {...p,record,session}
}

function schedule(){
  const tasks=[]
  for(const to of ['B','C']){
    const from=to==='B'?'C':'B'
    for(const size of sizes){
      for(const kind of ['layout','overlay','inspection']){
        const name=kind+'-'+size+(kind==='inspection'?'.json':'.png')
        tasks.push({to,from,kind,name,size,firstCheck:size==='390x844'&&kind==='layout',
          reason:kind==='inspection'?'E_LAYOUT /inspection/'+size+'/projection':'E_STALE /capture'})
      }
    }
    tasks.push({to,from,kind:'release',name:'release.webp',reason:'E_STALE /capture/release.webp'})
    tasks.push({to,from:to,kind:'whitespace',name:'inspection-430x932.json',reason:'E_STALE /capture'})
    for(const name of ['colliders.png','colliders.json'])
      tasks.push({to,from,kind:'colliders',name,size:'390x844',firstCheck:true,reason:'E_STALE /capture'})
    tasks.push({to,from:to,kind:'whitespace',name:'requests.json',reason:'E_STALE /capture'})
  }
  return tasks
}
const tasks=schedule()
assert.equal(coverFiles.length,16)
assert.equal(tasks.length,34)
assert.equal(tasks.filter(t=>t.firstCheck).length,6)
const plan={...expected,tasks}
function originalPath(p,name){
  assert(coverFiles.includes(name))
  return join(p.baseline,'selfcheck',p.record.identity.cap.attempt,name)
}
function originals(t,byCode){
  const target=byCode[t.to],donor=byCode[t.from]
  const good=read(originalPath(target,t.name))
  const changed=t.kind==='whitespace'?Buffer.concat([good,Buffer.from('\n')]):read(originalPath(donor,t.name))
  if(t.kind==='whitespace')assert.deepEqual(json(changed),json(good))
  if(t.name.endsWith('.png')){
    assert.notEqual(target.record.identity.images[t.name],donor.record.identity.images[t.name],t.name+' pixels unchanged')
  }
  if(t.kind==='inspection'){
    const a=json(good).observation,b=json(changed).observation
    assert.deepEqual(a.raw,b.raw)
    assert.deepEqual(a.viewport,b.viewport)
    assert.notEqual(a.framing.profile,b.framing.profile)
    assert.notDeepEqual(a.projection.matrix,b.projection.matrix)
  }
  if(t.name==='colliders.json'){
    const a=json(good).projection,b=json(changed).projection
    assert.deepEqual(a.matrix,target.record.identity.lenses[t.size].matrix)
    assert.deepEqual(b.matrix,donor.record.identity.lenses[t.size].matrix)
    assert.notDeepEqual(a.matrix,b.matrix)
  }
  assert(!good.equals(changed),t.name+' bytes unchanged')
  return {good,changed}
}
function checkReason(message,reason){
  const line=message.split(/\r?\n/).find(s=>/\bE_[A-Z_]+\b/.test(s))??''
  const token=line.match(/E_[A-Z_]+ \/\S+/)?.[0]
  assert.equal(token,reason,'wrong rejection: '+message.slice(-500))
  if(reason==='E_STALE /capture')assert(line.includes('图片或检查记录与本次封面不符'),line)
}
function verifyRow(row,t,byCode,commands){
  assert.deepEqual(row.task,t)
  const p=byCode[t.to],r=p.record
  const {good,changed}=originals(t,byCode)
  assert.equal(row.good,sha(good))
  assert.equal(row.changed,sha(changed))
  assert.equal(row.marker,sha(read(join(p.baseline,'selfcheck',marker))))
  assert.equal(row.pristine,r.identity.attemptTree)
  assert.notEqual(row.corrupted,row.pristine)
  const attempt=join(p.baseline,'selfcheck',r.identity.cap.attempt)
  const expectedLines=manifest(attempt).split('\n')
    .map(line=>line.endsWith('\t'+t.name)?row.changed+'\t'+changed.length+'\t'+t.name:line)
  assert.equal(row.corrupted,sha(expectedLines.join('\n')),'fault must change exactly one file')
  assert.equal(row.restored,row.pristine)
  assert.equal(row.proof,r.proof)
  assert.equal(row.visual,r.visual)
  checkReason(row.desk,t.reason)
  const required=t.firstCheck?['visual','check']:['visual']
  assert.deepEqual(row.rejections.map(x=>x.op),required)
  for(const entry of row.rejections){
    assert.equal(entry.code,t.to)
    assert.equal(entry.exit,1)
    assert.equal(entry.stdoutBytes,0)
    assert.equal(entry.reject,true)
    const log=commands[entry.step-1]
    assert(log&&log.log===entry.log&&log.sha256===entry.sha256)
    const saved=load(join(out,entry.log))
    assert.equal(saved.exit,1)
    assert.equal(saved.stdout,'')
    assert.deepEqual(saved.args,['tools/level.mjs',entry.op,key])
    assert.equal(saved.stderr.trim(),entry.error)
    checkReason(entry.error,t.reason)
    if(entry.op==='check'){
      // The CLI saves its inner result before it reports the error. Match
      // that exact attempt and make sure the replay worker was never called.
      const match=saved.stderr.match(/(?:^|\r?\n)记录 projects[\\/]L01[\\/]selfcheck[\\/](\d{13}-[a-zA-Z0-9]{6})(?:\r?\n|$)/)
      assert(match,'missing first-check attempt')
      const dir=join(p.work,match[1]),cmd=load(join(dir,'command.json')),result=load(join(dir,'result.json'))
      assert.equal(cmd.op,'check')
      assert.deepEqual(cmd.args,[key])
      assert.equal(result.kitHash,r.identity.cap.kitHash)
      assert.equal(result.exitCode,1)
      assert.equal(result.stdout,'')
      checkReason(result.stderr,t.reason)
      assert.deepEqual(readdirSync(dir).sort(),['command.json','result.json'],'unexpected first-check artifacts')
    }
  }
  const recovery=commands[row.recoveredBy-1]
  assert(recovery&&recovery.code===t.to&&recovery.op==='visual'&&recovery.exit===0&&!recovery.reject)
  assert.equal(digest(JSON.parse(load(join(out,recovery.log)).stdout)),row.visual)
}
function verifyBaseline(byCode){
  const {B,C}=byCode
  assert.equal(B.record.browser,C.record.browser)
  assert.equal(B.record.identity.cap.kitHash,C.record.identity.cap.kitHash)
  assert.notEqual(B.record.identity.cap.hash,C.record.identity.cap.hash)
  assert.notEqual(B.record.identity.cap.captures,C.record.identity.cap.captures)
  assert.notEqual(B.record.proof,C.record.proof)
  assert.deepEqual(load(join(B.work,key+'.visual.json')),load(join(C.work,key+'.visual.json')))
  assert.deepEqual(load(join(B.level,'art.json')),load(join(C.level,'art.json')))
  for(const t of tasks)originals(t,byCode)
}
const event=data=>{assert(!audit);appendFileSync(join(out,'events.jsonl'),JSON.stringify({at:now(),...data})+'\n')}
function challenge(t,byCode){
  const p=byCode[t.to],record=p.record,cap=record.identity.cap
  const {good,changed}=originals(t,byCode)
  const folder=join(p.work,cap.attempt),file=join(folder,t.name),markerPath=join(p.work,marker)
  assert(!audit&&inside(out,file)&&inside(p.work,file)&&direct(file)===file)
  assert(read(file).equals(good))
  const row={task:t,good:sha(good),changed:sha(changed),marker:sha(read(markerPath)),
    pristine:sha(manifest(folder)),rejections:[]}
  assert.equal(row.pristine,record.identity.attemptTree)
  assert.equal(row.marker,sha(read(join(p.baseline,'selfcheck',marker))))
  event({phase:'begin',row})
  // Preserve both source captures. Overwrite only the disposable kit's copy.
  // Each reader must reject the same one-file substitution with its exact cause.
  try{
    writeFileSync(file,changed)
    assert(read(file).equals(changed))
    row.corrupted=sha(manifest(folder))
    const expectedLines=manifest(join(p.baseline,'selfcheck',cap.attempt)).split('\n')
      .map(line=>line.endsWith('\t'+t.name)?row.changed+'\t'+changed.length+'\t'+t.name:line)
    assert.equal(row.corrupted,sha(expectedLines.join('\n')),'other capture files changed')
    event({phase:'injected',file:local(file),capture:row.corrupted})
    try{p.session.state();row.desk='ACCEPTED'}catch(e){row.desk=String(e)}
    const cliFailure=cli(p,'visual',true)
    row.rejections.push(cliFailure)
    if(t.firstCheck&&cliFailure.exit===1&&cliFailure.error.includes(t.reason)){
      assert.deepEqual(readdirSync(join(p.project,'evidence')),[])
      row.rejections.push(cli(p,'check',true))
      assert.deepEqual(readdirSync(join(p.project,'evidence')),[],'first check replay was started')
    }
    assert.equal(sha(manifest(folder)),row.corrupted)
    assert.equal(sha(read(markerPath)),row.marker)
    event({phase:'observed',row})
  }finally{
    assert.equal(direct(file),file)
    assert.equal(lstatSync(file).nlink,1)
    writeFileSync(file,good)
    row.restored=sha(manifest(folder))
    event({phase:'restored',file:local(file),capture:row.restored})
  }
  assert.equal(row.restored,row.pristine)
  assert.equal(sha(read(markerPath)),row.marker)
  row.proof=accepted(p.session,cap).proof
  row.visual=digest(cli(p,'visual'))
  row.recoveredBy=count
  event({phase:'reopened',row})
  verifyRow(row,t,byCode,calls)
  console.log(now(),t.to,'<-',t.from,t.kind,t.name,t.reason,'restored')
  return row
}

function finish(byCode,rows,commands){
  verifyBaseline(byCode)
  assert.equal(rows.length,tasks.length)
  const expectedOps=[]
  for(const code of ['B','C']){
    for(const op of ['doctor','list','list','compose','draft','layout','cover','visual','review-art'])
      expectedOps.push([code,op,false,0])
  }
  for(const t of tasks){
    expectedOps.push([t.to,'visual',true,1])
    if(t.firstCheck)expectedOps.push([t.to,'check',true,1])
    expectedOps.push([t.to,'visual',false,0])
  }
  assert.equal(expectedOps.length,92)
  assert.deepEqual(commands.map(c=>[c.code,c.op,c.reject,c.exit]),expectedOps)
  for(const [i,c] of commands.entries()){
    assert.equal(c.step,i+1)
    const log=join(out,c.log)
    assert.equal(dirname(log),byCode[c.code].logs)
    assert.equal(basename(log),String(c.step).padStart(3,'0')+'-'+c.op+'.json')
    assert.equal(sha(read(log)),c.sha256)
    const r=load(log)
    assert.equal(r.step,c.step)
    assert.equal(c.exit,r.exit)
    assert.equal(r.signal,null)
    assert.equal(r.error,undefined)
    assert.deepEqual(r.args,['tools/level.mjs',c.op,...(['list','doctor'].includes(c.op)?[]:[key])])
  }
  const events=read(join(out,'events.jsonl')).toString('utf8').trimEnd().split('\n').map(s=>JSON.parse(s))
  assert.equal(events.length,5*tasks.length)
  let nextStep=expectedOps.findIndex(([, ,reject])=>reject)+1
  for(const [i,row] of rows.entries()){
    // Do not allow one successful recovery or one rejection log to be
    // credited to multiple same-reason faults during the offline audit.
    for(const rejection of row.rejections)assert.equal(rejection.step,nextStep++)
    assert.equal(row.recoveredBy,nextStep++)
    const group=events.slice(5*i,5*i+5)
    assert.deepEqual(group.map(e=>e.phase),['begin','injected','observed','restored','reopened'])
    assert.deepEqual(group[0].row.task,row.task)
    assert.equal(group[1].capture,row.corrupted)
    assert.deepEqual(group[2].row.rejections,row.rejections)
    assert.equal(group[2].row.desk,row.desk)
    assert.equal(group[3].capture,row.restored)
    assert.deepEqual(group[4].row,row)
  }
  assert.equal(nextStep,commands.length+1)
  for(const [i,t] of tasks.entries())verifyRow(rows[i],t,byCode,commands)
  for(const p of Object.values(byCode)){
    const r=p.record
    assert.equal(r.originalTree,sha(manifest(p.baseline)))
    assert.deepEqual(identify(p),r.identity)
    verifyKit(p.root)
    const session=desk(p),state=accepted(session,r.identity.cap)
    assert.equal(state.proof,r.proof)
    checkViews(session,state)
    assert.equal(accepted(desk(p,p.baseline),r.identity.cap).proof,r.proof)
    assert.deepEqual(readdirSync(p.home),[])
  }
  verifyKit(kit)
  assert.deepEqual(sourceIdentity(),origin)
  return {attempts:rows.length,layout:rows.filter(r=>r.task.kind==='layout').length,
    overlay:rows.filter(r=>r.task.kind==='overlay').length,projection:rows.filter(r=>r.task.kind==='inspection').length,
    release:rows.filter(r=>r.task.kind==='release').length,
    collidersPng:rows.filter(r=>r.task.name==='colliders.png').length,
    collidersJson:rows.filter(r=>r.task.name==='colliders.json').length,
    byteOnly:rows.filter(r=>r.task.kind==='whitespace').length,
    firstCheck:commands.filter(c=>c.op==='check').length,authorRejections:commands.filter(c=>c.reject).length,
    workbenchRejections:rows.length,reopened:rows.length,commands:commands.length}
}
const summaryPath=join(out,'summary.json'),payloadPath=join(out,'payload.tsv')
const payload=()=>manifest(out,['summary.json','payload.tsv'])
const summaryHash=()=>sha(read(summaryPath))
const planPath=join(out,'plan.json')
if(audit){
  assert.equal(direct(out),out)
  const summary=load(summaryPath)
  assert.equal(summary.status,'verified')
  assert.equal(summary.completed,tasks.length)
  assert.equal(summary.zip,plan.zip)
  assert.equal(summary.scope,plan.scope)
  assert.equal(summary.failure,undefined)
  assert.deepEqual(load(planPath),plan)
  assert.equal(sha(read(planPath)),summary.plan)
  assert.equal(sha(read(payloadPath)),summary.payload)
  assert.equal(sha(payload()),summary.payload)
  const byCode=Object.fromEntries(['B','C'].map(code=>{
    const p=paths(code)
    return [code,{...p,record:load(join(p.dir,'baseline.json'))}]
  }))
  const rows=load(join(out,'results.json')),commands=load(join(out,'commands.json'))
  const totals=finish(byCode,rows,commands)
  assert.deepEqual(totals,summary.totals)
  console.log('read-only verification',totals,summaryHash())
}else{
  mkdirSync(out)
  assert.equal(direct(out),out)
  save(planPath,plan)
  put(join(out,'events.jsonl'),'')
  const report={started:now(),status:'failed',scope:plan.scope,zip:unpack.zip,plan:sha(read(planPath)),
    limits:['This exercise checks capture identity and first-check refusal only.',
      'No positive gameplay replay, real-device test, UI sign-off or approval is claimed.',
      'Sample measurements and any outstanding issues are retained in each baseline.json.']}
  const rows=[]
  try{
    console.log('plan',report.plan,'ZIP',report.zip)
    const byCode={B:prepare(paths('B')),C:prepare(paths('C'))}
    verifyBaseline(byCode)
    for(const t of tasks)rows.push(challenge(t,byCode))
    report.totals=finish(byCode,rows,calls)
    report.status='verified'
  }catch(e){
    report.failure={message:String(e),stack:e.stack}
    console.error(e)
    process.exitCode=1
  }finally{
    report.finished=now()
    report.completed=rows.length
    save(join(out,'results.json'),rows)
    save(join(out,'commands.json'),calls)
    const text=payload()
    put(payloadPath,text)
    report.payload=sha(text)
    save(summaryPath,report)
    console.log(report.status,report.totals??report.failure,summaryHash())
  }
}
