// Internal AU11/AU15/AU20/AU25 replay of the pre-existing two-block camera probe.
// No production level or prior capture is an input to this run.
import fs from 'node:fs'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {join,resolve,sep} from 'node:path'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const [, ,kitPath,out,expected]=process.argv
assert(process.argv.length===5,'node experiments/author-framing.mjs <fresh-kit> <new evidence> <CONTENTS digest>')
const kit=resolve(kitPath)+sep,dir=resolve(out)
const sha=b=>createHash('sha256').update(b).digest('hex')
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const save=(p,v,flag='wx')=>fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag})
assert.equal(sha(fs.readFileSync(kit+'CONTENTS.sha256')),expected)
for(const path of ['projects','output','.git'])assert(!fs.existsSync(kit+path))
fs.mkdirSync(dir)
const proj=kit+'projects/lens-probe/'
const report={contents:expected,commands:[],images:[],tests:[],ok:false}
function cli(...args){
  const repeat=args.at(-1)==='expect-existing'
  if(repeat)args.pop()
  const result=spawnSync(process.execPath,['tools/level.mjs',...args],{
    cwd:kit,encoding:'utf8',windowsHide:true,timeout:420000,maxBuffer:32*1024*1024})
  const {status,stdout,stderr}=result
  const index=report.commands.push({args,status,expected:repeat?1:0})
  save(join(dir,index+'.json'),{args,status,stdout,stderr,error:result.error?.message})
  console.log(index,args.join(' '),status)
  if(result.error)throw result.error
  if(repeat){
    assert.equal(status,1)
    assert.match(stderr,/E_EXISTS/)
    assert.equal(stdout,'')
    return
  }
  assert.equal(status,0,stderr.slice(-750))
  return JSON.parse(stdout)
}
const modes=['natural@1','mild@1','parallel@1']
const sizes=['390x844','1280x720','360x800','430x932']
function prepare(i){
  const key='lens-probe@'+i
  const created=i===1?cli('create','lens-probe','42'):cli('revise','lens-probe@'+(i-1))
  assert.equal(created.key,key)
  const d=join(kit,created.path)
  const [level,solution,acceptance]=['level','solution','acceptance'].map(f=>read(join(d,f+'.json')))
  const profile=i<=6?modes[(i-1)%3]:null
  const rotating=i<=3
  level.scene={template:'studio@1',title:'取景核对',task:'点击蓝色方块',gravity:[0,-9.81,0],camera:profile==='parallel@1'?'orthographic':'perspective',framing:{profile,min:[-2,-0.21,-1.6],max:[2,1.1,1.6]},orbit:{center:[0,0.35,0]}};
  const cube=(id,position,color)=>({id,prefab:'box@1',size:[0.8,0.8,0.8],position,physics:{type:'fixed'},color,behaviors:[{type:'click',action:'toggle'}]});
  level.objects=[{id:'base',prefab:'box@1',size:[4,0.2,3.2],position:[0,-0.1,0],physics:{type:'fixed'},color:'#E6D9A5'},cube('blue',[-0.85,0.4,-0.65],'#2981EA'),cube('red',[0.85,0.4,0.65],'#DB4D46')];
  level.winCondition={type:'compare',target:'blue',property:'on',op:'==',value:true};
  level.onWin=[{type:'showSuccess',message:'命中目标'}];
  const click=target=>({type:'click',target,durationMs:90,timeoutMs:3500});
  solution.steps=[click('blue'),{type:'wait',durationMs:600,timeoutMs:3000}];
  const pose=(type,x,durationMs)=>({type,x,y:170,durationMs,timeoutMs:3500});
  acceptance.cases=[{id:'other',source:'author',initial:'reset',steps:[click('red')],observeMs:350,expected:{settlements:0,tolerance:0,raw:{'objects/red/on':true,'objects/blue/on':false}}},{id:'turn',source:'author',initial:'reset',steps:[pose('down',60,0),pose('move',155,550),pose('up',155,0),click('red')],observeMs:350,expected:{settlements:0,tolerance:0,raw:{'objects/red/on':true,'objects/blue/on':false}}}];
 
  if(!rotating){
    delete level.scene.orbit
    acceptance.cases=acceptance.cases.filter(c=>c.id!=='turn')
  }
  if(!profile){
    delete level.scene.framing
    if(i===7)delete level.scene.camera
    else level.scene.camera=i===8?'orthographic':'perspective'
  }
  for(const [name,data] of Object.entries({level,solution,acceptance}))save(join(d,name+'.json'),data,'w')
  const intents=rotating?[
    {kind:'author',caseId:'turn',step:0,gesture:'camera',result:'cameraChanged'},
    {kind:'author',caseId:'turn',step:3,object:'red',gesture:'click',result:'unsettled'}
  ]:[{kind:'solution',caseId:'solve',step:0,object:'blue',gesture:'click'}]
  save(proj+'selfcheck/'+key+'.input.json',{schemaVersion:1,levelId:level.id,seed:level.seed,revision:i,intents},'w')
  cli('draft',key)
  cli('inputs',key)
  cli('layout',key)
  cli('cover',key)
  const {attempt}=read(proj+'selfcheck/'+key+'.capture.json')
  const ref='selfcheck/'+attempt+'/'
  for(const size of sizes){
    const p=ref+'inspection-'+size+'.json'
    const {observation,report:scene}=read(proj+p)
    assert.equal(observation.framing?.profile??null,profile)
    const [width,height]=size.split('x').map(Number)
    const images={}
    for(const name of ['layout','overlay']){
      const path=ref+name+'-'+size+'.png',data=fs.readFileSync(proj+path)
      assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],[width,height])
      images[name]={path,sha256:sha(data)}
    }
    report.images.push({key,profile,rotating,size,images,p,issues:scene.issues.map(v=>v.code)})
  }
  const afterCapture=cli('diagnose',key,'--review').review.sections
  assert.equal(afterCapture.graphics.viewports.length,4)
  assert.equal(afterCapture.graphics.imageBinding,profile?'capture-digest':'legacy-no-image-digest')
  assert.equal(afterCapture.input.replay.status,'missing')
  if(!profile){
    assert.equal(afterCapture.graphics.status,'review')
    const path=proj+ref+'layout-360x800.png'
    const prior=fs.readFileSync(path)
    try{
      fs.writeFileSync(path,i===7?Buffer.from([1]):fs.readFileSync(proj+ref+'overlay-360x800.png'))
      const damaged=cli('diagnose',key,'--review').review.sections.graphics
      assert.equal(damaged.status,'stale')
      assert(damaged.path.endsWith('layout-360x800.png'))
    }finally{fs.writeFileSync(path,prior)}
    assert.deepEqual(cli('diagnose',key,'--review').review.sections.graphics,afterCapture.graphics)
  }
  if(rotating){
    const proof=cli('check',key)
    assert.deepEqual(cli('verified',key),proof)
    const run=read(proj+proof.selfcheck.path)
    const ids=run.cases.map(c=>c.mode+'/'+c.caseId)
    assert.deepEqual(ids.sort(),['mouse','touch'].flatMap(m=>['other','solve','turn'].map(c=>m+'/'+c)))
    assert(run.cases.every(c=>c.result==='通过'))
    const review=cli('diagnose',key,'--review')
    const {input,graphics}=review.review.sections
    assert.equal(review.schemaVersion,2)
    assert.equal(graphics.viewports.length,4)
    assert.equal(input.replay.cases.length,6)
    for(const row of input.replay.cases){
      assert.equal(row.firstError,null)
      const first=row.gestures[0]
      if(row.caseId==='turn'){
        assert(first.owners.includes('camera')&&first.cameraChanged)
        assert.equal(first.hit,null)
        assert.equal(first.nextPress.hit,'red')
        assert.equal(first.nextPress.expected,'red')
      }else assert.equal(first.hit,row.caseId==='solve'?'blue':'red')
    }
    assert(['current','review'].includes(input.replay.status))
    assert.equal(review.failures.length,0)
    cli('usage',key)
    const output=cli('export',key)
    const nav=read(join(output.site,'navigation.json'))
    assert.deepEqual(nav.entries,[{id:level.id,revision:i,label:level.id}])
    assert.equal(nav.defaultKey,key)
    const manifest=fs.readFileSync(join(output.directory,'manifest.json'))
    assert.equal(sha(manifest),output.hash)
    cli('export',key,'expect-existing')
    assert.deepEqual(fs.readFileSync(join(output.directory,'manifest.json')),manifest)
    for(const f of JSON.parse(manifest).files){
      assert(!/(selfcheck|solution|acceptance|approval|dist-test|evidence|\.\.\/)/.test(f.path))
      assert.equal(sha(fs.readFileSync(join(output.directory,f.path))),f.sha256)
    }
    report.tests.push({key,verified:proof.selfcheck.sha256,ids,export:output.hash})
  }
}

const {chromium}=await import(pathToFileURL(kit+'node_modules/playwright/index.mjs'))
const {PNG}=createRequire(pathToFileURL(kit+'package.json'))('./node_modules/playwright-core/lib/utilsBundle.js')
const entries=report.opened=[]
let player
function positions(buf){
 const {width,height,data}=PNG.sync.read(buf);
 const ret={};
 for(const color of ['blue','red']){
 let x1=width,x2=0,y1=height,y2=0,n=0;
 for(let y=240;y<640;y++) for(let x=0;x<width;x++){
 const i=(y*width+x)*4,r=data[i],g=data[i+1],b=data[i+2];
 if(color==='blue'?b-g>45&&b-r>75&&b>125:r-g>85&&r-b>75&&r>120){
 n++;x1=Math.min(x1,x);y1=Math.min(y1,y);x2=Math.max(x2,x);y2=Math.max(y2,y);
 }}
 assert(n>230,'Cannot find '+color+' '+n);
 ret[color]={x:(x1+x2)/2,y:(y1+y2)/2,w:x2-x1+1,h:y2-y1+1,pixels:n};
 }
 return ret;
}
async function launchPreview(i){
 const child=spawn(process.execPath,['tools/level.mjs','preview','lens-probe@'+i],{cwd:kit,windowsHide:true});
 let out='',err='';
 child.stderr.on('data',s=>err+=s);
 const opened=new Promise((ok,bad)=>{
 let alarm=setTimeout(()=>bad(Error('preview timeout '+err)),60000);
 child.stdout.on('data',s=>{out+=s;let val;try{val=JSON.parse(out)}catch{return}clearTimeout(alarm);ok(val)});
 child.once('exit',()=>{clearTimeout(alarm);bad(Error(err))});
 });
 try{const value=await opened; assert(new URL(value.gameUrl).hostname==='127.0.0.1');return {...value,child};}
 catch(e){if(child.exitCode===null)child.kill();throw e;}
}
async function test(i,source,path){
 const errors=[];
 const rec={i,source,errors,requests:[],responses:[],forbidden:[]};entries.push(rec);
 const anchor=new URL(path)
 const manifest=read(join(dir,'public-'+i,'manifest.json'))
 const names=new Set(manifest.files.filter(f=>f.path.startsWith('site/')).map(f=>'/'+f.path.slice(5)))
 const allowed=url=>{
   const u=new URL(url)
   if(anchor.protocol==='file:')return u.protocol==='file:'&&u.host===''&&u.pathname===anchor.pathname
   return u.protocol==='http:'&&u.origin===anchor.origin&&u.host===anchor.host&&names.has(u.pathname==='/'?'/index.html':u.pathname)
 }
 assert(allowed(path))
 assert(!allowed('file:///another.html')&&!allowed('https://example.invalid/'))
 const page=await player.newPage({serviceWorkers:'block',viewport:{width:390,height:844},deviceScaleFactor:1});
 const screenshot=stage=>page.screenshot({path:dir+'/'+i+'-'+source+'-'+stage+'.png'});
 page.on('pageerror',err=>errors.push(err.message));
 page.setDefaultTimeout(12000);
 try{
 page.on('request',request=>{
   rec.requests.push(request.url())
   if(!allowed(request.url()))errors.push('outside public files '+request.url())
 })
 page.on('response',response=>{
   rec.responses.push({url:response.url(),status:response.status()})
   if(!response.ok())errors.push('load failed '+response.url())
 })
 page.on('requestfailed',r=>errors.push('request failed '+r.url()))
 await page.route('**/*',r=>allowed(r.request().url())?r.continue():r.abort())
 if(anchor.protocol==='http:'){
   const privatePaths=['selfcheck','api/state','solution.json','evidence','approval.log','manifest.json','start.mjs',
     ...['solution','acceptance','layout','resources'].map(name=>'levels/lens-probe/'+i+'/'+name+'.json')]
   for(const name of privatePaths){
     const {status}=await fetch(new URL(name,path),{redirect:'error'})
     rec.forbidden.push({name,status})
     assert.equal(status,404,name)
   }
 }
 await page.goto(path);await page.locator('h1').filter({hasText:'取景核对'}).waitFor();await page.waitForTimeout(380);
 await page.locator('canvas[data-ready]').waitFor()
 assert.equal(await page.locator('#step,#physics-overlay,#view-reset').count(),0)
 assert.equal(await page.locator('body').evaluate(()=>'observe' in window),false)
 assert.equal(await page.locator('nav a').count(),1);
 assert.equal(await page.locator('nav a').getAttribute('href'),'?id=lens-probe&v='+i)
 rec.start=positions(await screenshot('start'));
 await page.mouse.move(60,170);await page.mouse.down();await page.mouse.move(155,170,{steps:16});await page.mouse.up();await page.waitForTimeout(300);
 rec.rotated=positions(await screenshot('rotated'));
 const diff=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 rec.move=diff(rec.start.blue,rec.rotated.blue);
 assert(rec.move>5,'rotation did not move target');
 await page.locator('#reset').click();
 await page.waitForTimeout(400);
 if(await page.locator('dialog[open]').count()){
  rec.resetDialog=await page.locator('dialog').innerText();
  const confirm=page.getByRole('button',{name:/确认重开|确认重置|确定|重新开始|重开关卡|确认/}).last();
  if(await confirm.count())await confirm.click();
  await page.waitForTimeout(420);
 }
 rec.reset=positions(await screenshot('reset'));
 assert(diff(rec.start.blue,rec.reset.blue)<2.1&&diff(rec.start.red,rec.reset.red)<2.1,'game reset mismatch');
 await page.mouse.move(60,170);await page.mouse.down();await page.mouse.move(155,170,{steps:16});await page.mouse.up();await page.waitForTimeout(300);
 const {blue}=positions(await screenshot('repoint'));
 await page.mouse.click(blue.x,blue.y,{delay:85});await page.waitForTimeout(990);
 rec.finish=await page.locator('body').innerText();
 await screenshot('clicked');
 assert(/命中目标|目标达成|挑战成功|过关成功|完成挑战|通关成功/.test(rec.finish),'win feedback missing');
 assert(rec.requests.length>0&&rec.responses.length>0)
 assert.deepEqual(errors,[]);
 rec.ok=true;
 }catch(e){rec.detail=String(e);await screenshot('failure').catch(()=>{});rec.body=await page.locator('body').innerText().catch(()=>{});rec.ok=false;}
 finally{await page.close();fs.writeFileSync(dir+'/reopens.json',JSON.stringify(entries,null,2));console.log(i,source,rec.ok,rec.detail||'',rec.ok?rec.move:rec.body)}
}
async function close(child){
  if(child.exitCode===null&&child.signalCode===null){
    const wait=once(child,'exit')
    child.kill()
    await wait
  }
}
try{
  assert.deepEqual(cli('list'),[])
  assert(cli('environment').graphicsReady)
  cli('doctor')
  for(let i=1;i<=9;i++)prepare(i)
  assert.equal(report.images.length,36)
  player=await chromium.launch({channel:'msedge',headless:true})
  report.browser=player.version()
  for(let i=1;i<=3;i++){
    const detached=join(dir,'public-'+i)
    fs.cpSync(kit+'output/lens-probe/'+i,detached,{recursive:true,errorOnExist:true,force:false})
    const preview=await launchPreview(i)
    try{await test(i,'preview',preview.gameUrl)}finally{await close(preview.child)}
    const single=join(dir,'offline-'+i)
    fs.mkdirSync(single)
    fs.copyFileSync(join(detached,'game.html'),join(single,'game.html'))
    await test(i,'offline',pathToFileURL(join(single,'game.html')).href)
    const server=spawn(process.execPath,['start.mjs'],{cwd:detached,windowsHide:true})
    try{
      const [message]=await once(server.stdout,'data',{signal:AbortSignal.timeout(15000)})
      const url=message.toString().trim()
      assert.equal(new URL(url).hostname,'127.0.0.1')
      await test(i,'site',url)
    }finally{await close(server)}
  }
  assert.equal(entries.length,9)
  assert(entries.every(e=>e.ok))
  report.ok=true
}finally{
  await player?.close()
  save(join(dir,'matrix.json'),report)
}
