import {chromium} from 'playwright'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {validate} from '../contracts/validate'
import {setTimeout as delay} from 'node:timers/promises'
const json=(file:string)=>JSON.parse(readFileSync(file,'utf8'))
const run='evidence/replay-'+Date.now();mkdirSync(run,{recursive:true});console.log(run)
const buildHash=execFileSync(process.execPath,['tools/hash.mjs','dist-test','evidence/test.tsv'],{env:{...process.env,CHECK:'1'}}).toString().split(' ')[0]
const commit=execFileSync('git',['rev-parse','HEAD']).toString().trim()
const browser=await chromium.launch({channel:'msedge'})
try{for(const rev of process.argv.length>2?process.argv.slice(2):['1','2']){
 const root=`../production/levels/lab/${rev}/`,level=json(root+'level.json'),solution=json(root+'solution.json'),acceptance=json(root+'acceptance.json')
 validate('Solution',solution,level);validate('Acceptance',acceptance,level)
 const common={schemaVersion:1,levelId:level.id,revision:level.revision,seed:level.seed,runtimeVersion:json('package.json').version,commit,buildHash,device:`Edge ${browser.version()} CDP 390x844 touch`}
 const cases=[...acceptance.cases,{id:'solve',...solution,expected:{raw:{inZone:0},tolerance:0,settlements:1}}]
 if(rev==='1')cases.unshift({id:'timeout',...solution,timeoutMs:50,expected:{raw:{inZone:0},tolerance:0,settlements:1}})
 for(const test of cases){
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  const errors:string[]=[];page.on('pageerror',e=>errors.push(String(e)))
  const cdp=await page.context().newCDPSession(page),prefix=`${run}/${rev}-${test.id}`
  const read=()=>page.evaluate(()=> (window as any).observe())
  await page.goto(`http://127.0.0.1:4174/?id=${level.id}&v=${rev}`);await page.waitForSelector('canvas[data-ready]',{timeout:10000})
  const input:any[]=[];let x=0,y=0,code:string|null=null
  const start=performance.now(),deadline=start+(test.timeoutMs??30000)
  async function touch(type:'touchStart'|'touchMove'|'touchEnd',a:number,b:number){
   x=a;y=b;input.push({type,x,y,ms:performance.now()-start})
   await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]})
  }
  try{
   for(const s of test.steps){
    const end=Math.min(deadline,performance.now()+s.timeoutMs)
    const check=()=>{if(performance.now()>=end)throw Error('E_TIMEOUT')}
    const wait=async(ms:number)=>{await delay(Math.min(ms,Math.max(0,end-performance.now()+2)));check()}
    check()
    if(s.type==='wait'){await wait(s.durationMs);continue}
    const [a,b]=s.target?(await read()).screen[s.target]:[s.x,s.y];check()
    if(s.type==='move'){
     const u=x,v=y;for(let i=1;i<=10;i++){await wait(s.durationMs/10);await touch('touchMove',u+(a-u)*i/10,v+(b-v)*i/10)}
    }else{
     if(s.type!=='up')await touch('touchStart',a,b)
     if(s.durationMs)await wait(s.durationMs)
     if(s.type!=='down')await touch('touchEnd',a,b)
    }
    check()
   }
   if(test.observeMs)await delay(test.observeMs)
  }catch(e){code=e instanceof Error?e.message:'E_INPUT'}
  const state=await read(),frames=state.frames,actual={raw:{inZone:frames.at(-1).inZone},settlements:frames.reduce((n:number,f:any)=>n+f.events,0)}
  const expected=test.expected
  if(errors.length)code='E_BROWSER'
  if(!code&&(actual.settlements!==expected.settlements||Object.keys(expected.raw).some(k=>k!=='inZone'||Math.abs(actual.raw.inZone-expected.raw[k])>expected.tolerance)))code='E_ASSERT'
  const report={...common,caseId:test.id,input,expected,actual,result:code?'失败':'通过',errorCode:code,evidence:[prefix+'.png',prefix+'.frames.json'],elapsedMs:performance.now()-start,manual:[],failures:code?[code,...errors]:[]}
  await page.screenshot({path:prefix+'.png'});writeFileSync(prefix+'.frames.json',JSON.stringify(state));writeFileSync(prefix+'.json',JSON.stringify(report,null,2));validate('Report',report,level)
  console.log(rev,test.id,actual,report.result,code,'Report validated')
  if(test.id==='timeout'?code!=='E_TIMEOUT':!!code)process.exitCode=1
  await page.close()
 }
}}finally{await browser.close()}
