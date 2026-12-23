import {root,eq,assert,json,lines,jsonl,expected,save,o,dir,identity,refs,expList,stepLogs,hash,sha,tree,fs,key,windowArgs,planHash} from './rt-base.mjs'
import {failure,inspect,checkContent} from './rt-observe.mjs'
import {overlay} from './rt-base.mjs'
const seal=json(dir+'/seal.json'),name='engineered',history=false
const file=dir+'/review.json';assert(!fs.existsSync(file))
const seen=new Set(),paths=new Set(),shots=[],issues=[],reports={},groups=[]
const out={name,history,at:new Date().toISOString(),issues,reports,groups,shots}
const stage=(k,f)=>{try{return f()}catch(e){issues.push({stage:k,reason:String(e.message).slice(0,250),at:e.stack.split('\n').find(x=>x.includes('file:///'))?.split('/').at(-1)})}}
const series=jsonl(o.log+'/steps.jsonl')
const step=k=>{const rows=series.filter(v=>v.step===k);eq(rows.length,1);eq(rows[0].status,0);return rows[0]}
const start=v=>Date.parse(v.start),finish=v=>Date.parse(v.end||v.finish)
const pth=s=>{assert(/^evidence\/replay-\d+-[\w-]+$/.test(s));assert(!paths.has(s));paths.add(s);assert(!seal.preexisting.includes(s.slice(9)));return Number(s.split('-')[1])}
process.chdir(o.work)
const manifest=identity(o);out.manifest=manifest
stage('seal',()=>{
 eq(manifest,seal.identities);eq(planHash,seal.planHash)
 eq(hash(o.log+'/pin.json'),seal.pin);eq(hash(o.platformRoot+'/candidate.json'),seal.candidate)
 // Old seals must be checked against the original scripts in the frozen clone.
 const source=overlay?root:o.src+'/reports/dual-qa'
 eq(seal.checks.map(([k])=>k),overlay?['base','oracle','seal','registration']:['base','oracle','seal'])
 for(const [key,h] of seal.checks)eq(hash(source+'/rt-'+key+'.mjs'),h)
 for(const x of json(o.log+'/pin.json'))eq(hash(o.src+'/'+x.name),x.sha.toLowerCase())
 for(const id of ['review','observe','challenge','oracle','base'])out[id+'Hash']=hash(root+'/rt-'+id+'.mjs')
 assert(expList.every(([name])=>start(step(name))>=Date.parse(seal.at)))
})
const verify=(d,s)=>{eq(s.buildHash,manifest['dist-test']);eq(hash(d+'/build.tsv'),s.buildHash);eq(s.commit,seal.commit);eq(s.dirty,seal.dirty);eq(s.errors,[])}
function trial(d,n,sm,v,scope,meta,content){
 const x={scope,d,n,...v,...meta};shots.push(x)
 const imageSize=['lab','gallery'].includes(scope)||v.mode==='touch'?[390,844]:[1280,720]
 try{
 inspect({d,n,sm,row:x,seen,imageSize,trial:v,window:scope==='window'||scope==='pressure',content})
 eq(json(d+'/case-'+n+'.json').device,'Edge '+seal.edge+' '+imageSize.join('x')+' '+v.mode)
 }catch(e){failure(x,e.message.slice(0,240));x.source=e.stack.split('\n').find(a=>a.includes('file:///'))?.split('/').at(-1)}
 return x
}
for(const [label,scope] of expList)stage(label,()=>{
 const run=step(label),review=step(stepLogs[label]);assert(finish(run)<=start(review))
 const s=lines(o.log+'/'+label+'.log')[0],a=lines(o.log+'/'+stepLogs[label]+'.log')[0].split(' ')[2].replace('.md','.json')
 assert(/^evidence\/suite-\d+-[\w-]+$/.test(s));assert(a.startsWith(s+'/audit-'));assert(!seal.preexisting.includes(s.slice(9)))
 eq(hash(s+'/plan.json'),refs[scope])
 eq(hash(a),hash(s+'/report.json'));const r=json(a),index=json(s+'/index.json'),pl=json(s+'/plan.json')
 eq(index,r.groups);eq(pl.scope,scope);eq(r.scope,scope);eq(pl.command,r.command);eq(index.length,pl.jobs.length)
 const wanted=expected.filter(x=>x.scope===label),actual=[]
 assert(r.result==='通过','R07 report failed')
 const info={directory:s,review:a,plan:refs[scope],index:hash(s+'/index.json'),report:hash(a),start:run.start,end:review.end,expected:wanted.length};reports[label]=info
 for(let [i,b] of index.entries()){
 const d=b.path,stamp=pth(d);assert(stamp>=start(run)&&stamp<finish(run))
 eq(sha(tree(d)),b.tree);eq(hash(s+'/'+(i+1)+'.tsv'),b.tree);eq(hash(d+'/summary.json'),b.digest)
 eq(b.exit,0);eq(b.errors,[]);eq(b.failed,[])
 const sm=json(d+'/summary.json');verify(d,sm);eq(sm.command,pl.jobs[i].args);eq(sm.cases.length,b.count)
 const code=b.id+'@'+b.rev,content=checkContent(d,'../production',code,sm.cases[0].seed)
 for(const [j,c] of sm.cases.entries()){
 const row=r.cases[actual.length];eq(row.path,c.path);eq(row.result,c.result);eq(row.content,content)
 const v={key:code,group:b.group,mode:c.mode,seed:c.seed,caseId:c.caseId,expectedSettlements:+(c.kind==='solution'),offset:b.group==='offset'?4:0}
 const x=trial(d,j+1,sm,v,label,{},content);eq(row.tick,x.first);actual.push(key(v))
 }}
 eq(actual.sort(),wanted.map(key).sort());eq(actual.length,r.cases.length);info.checked=actual.length
})
stage('pressure',()=>{
 const pressure=step('parallel18'),[path,...rows]=lines(o.log+'/parallel18.log')
 assert(/^evidence\/m1-touch-[\w-]+$/.test(path));assert(!seal.preexisting.includes(path.slice(9)))
 assert(start(pressure)>=Date.parse(seal.at))
 assert(expList.slice(0,4).some(([k])=>start(step(k))<finish(pressure)&&start(pressure)<finish(step(k))),'missing concurrent load')
 const data=json(path+'/index.json'),wanted=expected.filter(x=>x.scope==='pressure')
 eq(data.identity,[seal.commit,seal.dirty,manifest['dist-test']]);eq(data.results.length,18)
 eq(rows.length,18)
 let prev=start(pressure)
 for(const [j,x] of data.results.entries()){
  const d=x.path,stamp=pth(d);assert(stamp>prev&&stamp<finish(pressure));prev=stamp
  const {scope:_,...v}=wanted[j];eq([x.round,x.seed,x.offset],[v.round,v.seed,v.offset])
  const sm=json(d+'/summary.json');verify(d,sm);eq(sm.command,windowArgs(v.seed,v.offset));eq(sm.cases.length,1)
  const content=checkContent(d,'../production',v.key,v.seed)
  const row=trial(d,1,sm,v,'pressure',{order:j+1,indexExit:x.exit},content)
  eq(lines(path+'/'+(j+1)+'.log'),[d,'L03 6 '+v.seed+' touch solution solve 通过  '+d+'/case-1.json'])
  eq(x.exit,0);eq(rows[j],[x.round,x.seed,x.offset,d,'OK'].join(' '));eq(row.ticks,x.ticks)
 }
 out.pressure={path,index:hash(path+'/index.json')}
})
const pre=json(o.win+'/preflight.json'),ledger=jsonl(o.win+'/run-history.jsonl')
stage('sequence',()=>{
 assert(expList.slice(0,4).every(([label])=>finish(step(stepLogs[label]))<=start(step('independent41'))))
 eq(pre.pass,true);eq(pre.rows.length,3);eq(ledger.length,5)
 const delta=Date.parse(pre.rows[0].at)-finish(step('review41'));out.toFirstProbeMs=delta;assert(delta>=30000)
 for(const [i,p] of pre.rows.entries()){
 eq(p.visibility,'visible');eq(p.inputs,0);eq(p.browser,seal.edge);eq(p.renderer,pre.rows[0].renderer)
 assert(p.interval>14&&p.interval<19&&p.lag<p.interval/3)
 assert(Date.parse(p.at)<start(ledger[0]));if(i)assert(Date.parse(p.at)>Date.parse(pre.rows[i-1].at))
 }
 out.preflight=hash(o.win+'/preflight.json');out.series=hash(o.win+'/run-history.jsonl')
})
for(let [i,g] of ledger.entries())stage('group '+(i+1),()=>{
 const group=i+1;eq(group,g.group)
 const gap=i?start(g)-finish(ledger[i-1]):null
 if(i)assert(gap>=15000)
 const log=o.win+'/reg-touch-'+group+'.log',[path,...records]=lines(log)
 assert(/^evidence\/m1-touch-[\w-]+$/.test(path));assert(!seal.preexisting.includes(path.slice(9)))
 const data=json(path+'/index.json')
 eq(data.identity,[seal.commit,seal.dirty,manifest['dist-test']]);eq(data.results.length,18)
 const rows=records.filter(y=>/^[123] 4[234] [04] /.test(y));eq(rows.length,18)
 if(!g.status)eq(records.length,18)
 const entry={...g,gap,path,index:hash(path+'/index.json'),log:hash(log),failed:0}
 groups.push(entry)
 let prev=start(g)
 const jobs=expected.filter(x=>x.scope==='window'&&x.group===group)
 for(let [j,x] of data.results.entries()){
 const d=x.path,stamp=pth(d);assert(stamp>prev&&stamp<finish(g));prev=stamp
 const {scope:_,...v}=jobs[j];eq([x.round,x.seed,x.offset],[v.round,v.seed,v.offset])
 const sm=json(d+'/summary.json');verify(d,sm);eq(sm.command,windowArgs(v.seed,v.offset));eq(sm.cases.length,1)
 const content=checkContent(d,'../production',v.key,v.seed)
 const row=trial(d,1,sm,v,'window',{order:j+1,indexExit:x.exit},content)
 const trace=lines(path+'/'+(j+1)+'.log');eq(trace[0],d)
 const prefix=[x.round,x.seed,x.offset,d].join(' ');assert(rows[j].startsWith(prefix+' '))
 if(x.exit||x.error||row.reported!=='通过'){
  entry.failed++;failure(row,'window failure');row.indexError=String(x.error??'').slice(0,180)
 }else{
 eq(x.exit,0);eq(rows[j],prefix+' OK');eq(row.ticks,x.ticks)
 eq(trace,[d,'L03 6 '+v.seed+' touch solution solve 通过  '+d+'/case-1.json'])
 }
 }
 eq(g.status,entry.failed?1:0)
})
stage('lifecycle',()=>{
 const inputs=[...expList.map(([k])=>k),'parallel18']
 const timers=fs.readdirSync(o.log).filter(x=>/-timer\.log$/.test(x)).map(path=>{
   const rows=jsonl(o.log+'/'+path)
   eq(rows.map(r=>r.phase),['before','requested','released'])
   assert(rows.every(r=>r.pid===rows[0].pid&&Number.isSafeInteger(r.pid)&&r.ac===1))
   assert(rows[1].resolutionMs>0&&rows[1].resolutionMs<=1)
   const [before,request,release]=rows.map(r=>Date.parse(r.date))
   assert(before<=request&&request<release)
   return {path,request,release,raw:hash(o.log+'/'+path),ac:rows[1].ac,resolutionMs:rows[1].resolutionMs}
 })
 out.timers=timers
 for(const k of inputs)assert(timers.some(row=>row.request<=start(step(k))&&row.release>=finish(step(k))),'timer missing '+k)
 const first=json(o.probe+'/preflight.json')
 let probeStart=0,probeEnd=0
 for(const [where,record,probe] of [[o.probe,first,true],[o.win,pre,false]]){
   eq(record.pass,true);eq(record.rows.length,3)
   eq(record.profile,json(where+'/candidate.json').environment)
   eq(+lines(where+'/mask.log')[0],4095)
   const session=json(where+'/session.json'),host=jsonl(where+'/host.jsonl')
   eq(hash(where+'/candidate.json'),seal.candidate)
   eq([session.pin,session.profile,session.probeOnly],[seal.candidate,'engineering',probe])
   const timerName=session.timerLog.split(/[\\/]/).at(-1)
   const timer=timers.find(r=>r.path===timerName)
   assert(timer)
   const stages=['before','requested','checked']
   if(!probe)for(let i=1;i<=5;i++)stages.push('start-'+i,'end-'+i)
   stages.push('restored')
   eq(host.map(x=>x.phase),stages)
   eq(host.at(-1).mask,host[0].mask)
   let time=timer.request
   for(const [i,h] of host.entries()){
     assert(h.ac===1&&h.resolutionMs>0&&h.resolutionMs<=1)
     assert(Date.parse(h.date)>=time&&Date.parse(h.date)<=timer.release)
     time=Date.parse(h.date)
     if(i>0&&i<host.length-1)eq(h.mask,4095)
   }
   let previous=Date.parse(host[1].date)
   for(const x of record.rows){
     assert(x.renderer&&x.renderer===first.rows[0].renderer&&x.browser===seal.edge)
     assert(x.lag>=0&&x.lag<x.interval/3&&x.interval>14&&x.interval<19&&x.visibility==='visible'&&x.inputs===0)
     assert(Date.parse(x.at)>previous&&Date.parse(x.at)<Date.parse(host[2].date))
     previous=Date.parse(x.at)
   }
   if(probe){
     probeStart=Date.parse(host[0].date);probeEnd=Date.parse(host.at(-1).date)
     assert(probeEnd<start(step('independent41')))
   }else{
     assert(start(ledger[0])>=Date.parse(host[2].date)&&finish(ledger[4])<=time)
     for(const [i,g] of ledger.entries()){
       assert(start(g)>=Date.parse(host[i*2+3].date)&&finish(g)<=Date.parse(host[i*2+4].date))
     }
   }
 }
 for(const [k] of expList.slice(0,4))assert(finish(step(stepLogs[k]))<probeStart)
 assert(finish(step('parallel18'))<probeStart)
 out.firstProbe=hash(o.probe+'/preflight.json')
})
out.counts={}
for(const label of [...expList.map(x=>x[0]),'window','pressure']){
 const rows=shots.filter(x=>x.scope===label)
 out.counts[label]={cases:rows.length,passed:rows.filter(x=>!x.issues).length,events:rows.reduce((sum,x)=>sum+x.received,0),successes:rows.reduce((sum,x)=>sum+(x.actual||0),0)}
}
const target=shots.filter(x=>['independent41','window'].includes(x.scope)),win=shots.filter(x=>x.scope==='window')
stage('totals',()=>{
 eq(seen.size,336);eq(new Set(shots.map(x=>x.trace)).size,336);eq(new Set(target.map(x=>x.fingerprint)).size,131)
 for(const o of [0,4])eq(win.filter(x=>x.offset===o).length,45)
})
const fails=shots.filter(x=>x.issues),rawFailure=fails.some(x=>x.reported==='失败'||x.indexExit)
if(!rawFailure)stage('window totals',()=>{eq(out.counts.window.events,360);eq(out.counts.window.successes,90)})
out.result=rawFailure?'失败':issues.length||fails.length?'阻塞':'通过'
save(file,out);console.log(out.result,out.counts,issues.slice(0,4),fails.slice(0,3).map(x=>[x.scope,x.d,x.issues,x.source]))
if(out.result!=='通过')process.exitCode=1
