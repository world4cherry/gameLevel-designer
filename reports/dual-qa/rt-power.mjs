// External AT13 guard. No imports from the tested checkout or replay harness.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {basename,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const digest=x=>createHash('sha256').update(x).digest('hex')
const equal=assert.deepEqual
const stopEvents=new Map([
  ['microsoft-windows-kernel-power',[41,42,107,109,506,507]],
  ['microsoft-windows-power-troubleshooter',[1]],
  ['microsoft-windows-kernel-general',[12,13]],
  ['microsoft-windows-eventlog',[104,1101]],
  ['eventlog',[6005,6006,6008]]
])
// Preserve Windows 100 ns precision, including clock changes within a millisecond.
function ticks(value){
  assert(typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(value),'invalid time')
  const part=value.match(/\.(\d+)/)?.[1]??''
  return BigInt(Date.parse(value))*1000000n+BigInt(part.padEnd(9,'0').slice(3))
}
function ordered(...dates){
  const values=dates.map(ticks)
  assert(values.every((t,i)=>!i||t>=values[i-1]),'time reversed or incomplete coverage')
}
function checkCapture(data){
  equal(data.channel,'System')
  equal(data.enabled,true)
  assert.match(data.machine,/^[A-F0-9]{64}$/)
  assert(Array.isArray(data.records)&&data.records.length,'empty System log')
  ordered(data.started,data.ended)
  assert(Number.isSafeInteger(data.readStart)&&Number.isSafeInteger(data.readEnd)&&
    data.readStart>=0&&data.readEnd>=data.readStart,'monotonic clock reversed')
  for(const [i,row] of data.records.entries()){
    assert(Number.isSafeInteger(row.record)&&row.record>0&&Number.isInteger(row.id)&&
      typeof row.provider==='string'&&row.provider.trim(),'malformed System record')
    if(i)assert(row.record+1===data.records[i-1].record,'System log gap')
    ordered(row.time,data.ended)
  }
}
export function guard(window,data,head){
  checkCapture(data)
  ordered(window.start,window.end,data.started)
  const anchor=data.records.at(-1)
  assert(ticks(anchor.time)<ticks(window.start),'no System record before start')
  if(head){
    checkCapture(head)
    equal(head.records.length,1)
    equal(head.machine,data.machine)
    equal(anchor,head.records[0],'missing or changed System anchor')
    ordered(head.ended,window.start)
    assert(data.readStart>=head.readEnd,'host uptime reversed')
  }
  // Event delivery order can differ from TimeCreated. Use append order
  // for coverage and explicit Windows time-change records for clock jumps.
  for(const row of data.records.slice(0,-1)){
    const provider=row.provider.toLowerCase()
    if(stopEvents.get(provider)?.includes(row.id))
      throw Error('interrupted: '+row.provider+' '+row.id+' at '+row.time+' record '+row.record)
    if(provider==='microsoft-windows-kernel-general'&&row.id===1)ordered(row.OldTime,row.NewTime)
    assert(ticks(row.time)>=ticks(anchor.time),'System timestamp predates anchor')
  }
  return {anchor:anchor.record,latest:data.records[0].record,records:data.records.length,through:data.started}
}

// Derive one continuous span from the original host records. A caller cannot
// request only the measured subintervals and thereby omit a fifteen-second gap.
export function windowFrom(root,logs,files,read=readFileSync,listNames=readdirSync){
  const raw=path=>{
    const bytes=read(path)
    files[path]=digest(bytes)
    return bytes.toString('utf8').replace(/^\uFEFF/,'').trim()
  }
  const json=path=>JSON.parse(raw(path))
  const rows=path=>raw(path).split(/\r?\n/).map(x=>JSON.parse(x))
  const pin=digest(read(join(root,'candidate.json')))
  const timers=new Map()
  for(const name of listNames(logs).filter(name=>name.endsWith('-timer.log'))){
    const list=rows(join(logs,name))
    equal(list.map(x=>x.phase),['before','requested','released'],'incomplete '+name)
    assert(list.every(x=>x.ac===1&&x.pid===list[0].pid&&Number.isSafeInteger(x.pid)),'interrupted '+name)
    ordered(...list.map(x=>x.date))
    timers.set(name,list)
  }
  const steps=rows(join(logs,'steps.jsonl'))
  function step(key,timer){
    const selected=steps.filter(x=>x.step===key)
    equal(selected.length,1,'absent or duplicated '+key)
    const item=selected[0]
    equal(item.status,0,'interrupted '+key)
    const marks=timers.get(timer+'-timer.log')
    assert(marks,'missing '+timer+' timer')
    ordered(marks[1].date,item.start,item.end,marks[2].date)
    return item
  }
  step('delay','delay')
  for(const key of ['current','history','lab','gallery'])step(key,'suites')
  step('parallel18','pressure')
  const independent=step('independent41','independent')
  const session=(name,probeOnly)=>{
    const dir=join(root,name)
    const manifest=json(join(dir,'session.json'))
    equal([manifest.pin,manifest.profile,manifest.probeOnly],[pin,'engineering',probeOnly])
    const timer=timers.get(basename(manifest.timerLog.replaceAll('\\','/')))
    assert(timer,'missing timer for '+name)
    const marks=rows(join(dir,'host.jsonl'))
    const phases=['before','requested','checked']
    if(!probeOnly)for(let i=1;i<=5;i++)phases.push('start-'+i,'end-'+i)
    phases.push('restored')
    equal(marks.map(x=>x.phase),phases,'interrupted host '+name)
    ordered(timer[1].date,...marks.map(x=>x.date),timer[2].date)
    assert(marks.every(x=>x.ac===1),'interrupted host power')
    return marks
  }
  const first=session('touch-check-env',true)
  const last=session('touch-independent',false)
  ordered(first.at(-1).date,independent.start,independent.end,last[0].date)
  const groups=rows(join(root,'touch-independent','run-history.jsonl'))
  equal(groups.length,5,'interrupted series')
  for(const [i,g] of groups.entries()){
    equal([g.group,g.status],[i+1,0],'interrupted group '+(i+1))
    ordered(last[3+i*2].date,g.start,g.finish,last[4+i*2].date)
    if(i)assert(ticks(g.start)-ticks(groups[i-1].finish)>=15000000000n,'invalid inter-group gap')
  }
  const byTime=[...timers.values()].flat().map(x=>x.date).sort((a,b)=>Number(ticks(a)-ticks(b)))
  return {pin,start:byTime[0],end:byTime.at(-1),groups:groups.length}
}

function audit(mode,root,logs,dest,previous){
  mkdirSync(dest)
  const result={mode,files:{},status:'blocked'}
  const write=(name,obj)=>writeFileSync(join(dest,name),JSON.stringify(obj,null,2)+'\n',{flag:'wx'})
  const collector=fileURLToPath(new URL('./rt-power-events.ps1',import.meta.url))
  result.script=digest(readFileSync(fileURLToPath(import.meta.url)))
  result.collector=digest(readFileSync(collector))
  try{
    assert(['before','after','retrospective'].includes(mode))
    equal(mode==='after',!!previous)
    const pin=result.pin=digest(readFileSync(join(root,'candidate.json')))
    const window=mode==='before'?undefined:windowFrom(root,logs,result.files)
    result.window=window
    if(window)result.stepsBytes=readFileSync(join(logs,'steps.jsonl')).length
    let head
    if(previous){
      const receipt=JSON.parse(readFileSync(join(previous,'result.json')))
      equal([receipt.mode,receipt.status,receipt.pin,receipt.script,receipt.collector],
        ['before','armed',pin,result.script,result.collector])
      const bytes=readFileSync(join(previous,'system.json'))
      equal(digest(bytes),receipt.capture)
      result.before=receipt.capture
      head=JSON.parse(bytes)
      checkCapture(head)
    }
    const args=head?['-Anchor',String(head.records[0].record)]:window?['-Since',window.start]:['-Head']
    const p=spawnSync('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-File',collector,...args],
      {timeout:30000,maxBuffer:32*1024*1024,windowsHide:true})
    if(p.stdout?.length)writeFileSync(join(dest,'system.json'),p.stdout,{flag:'wx'})
    if(p.stderr?.length)writeFileSync(join(dest,'collector-error.log'),p.stderr,{flag:'wx'})
    if(p.error)throw p.error
    equal(p.status,0,'System log unavailable')
    result.capture=digest(p.stdout)
    const data=JSON.parse(p.stdout)
    checkCapture(data)
    if(window){
      result.coverage=guard(window,data,head)
      const after={}
      equal(pin,window.pin)
      equal(windowFrom(root,logs,after),window)
      equal(after,result.files,'changed window records')
      result.status='passed'
    }else{
      equal(data.records.length,1)
      result.status='armed'
    }
  }catch(error){
    result.reason=String(error)
    process.exitCode=1
  }
  write('result.json',result)
  console.log(result.status,result.coverage??result.reason??'',join(dest,'result.json'))
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))audit(...process.argv.slice(2))
