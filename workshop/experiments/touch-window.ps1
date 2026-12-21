# PS7. Run from the approved checkout's workshop folder. Evidence outside src.
param(
 [Parameter(Mandatory)][ValidatePattern('^touch-[a-zA-Z0-9-]+$')][string]$Run,
 [ValidateRange(1,2147483647)][int]$Mask=4095,
 [switch]$ProbeOnly
)
$ErrorActionPreference='Stop'
if((Split-Path (Resolve-Path ..) -Leaf) -ne 'src' -or !(Test-Path tools/m1-touch-series.mjs)){throw 'Check source'}
$id=(Get-Content ../../approval.log -Raw|ConvertFrom-Json).id
function Test-ReplaySource {
  node --import tsx --input-type=module -e "import {loadApproval,checkLive} from './tools/approval.ts';import {execFileSync} from 'node:child_process';const a=loadApproval(process.argv[1]);checkLive(a);const git=(...args)=>execFileSync('git',args).toString().trim();if(a.source.commit!==git('rev-parse','HEAD') || a.source.dirty!==!!git('status','--porcelain'))throw Error('source')" $id
  if($LASTEXITCODE){throw 'Check source identity'}
}
Test-ReplaySource
$root=New-Item -Path "../../$Run" -ItemType Directory
$current=[System.Diagnostics.Process]::GetCurrentProcess()
$prior=$current.ProcessorAffinity
$old=$env:TOUCH_CHECK
try{
 if(($prior.ToInt64() -band $Mask) -ne $Mask){throw 'Unavailable CPU mask'}
 $current.ProcessorAffinity=[IntPtr]$Mask
 if($current.ProcessorAffinity -ne $Mask){throw 'affinity'}
 $current.ProcessorAffinity | Out-File "$root/mask.log"
 if($ProbeOnly){'No input or scored run' | Out-File "$root/probe-only.log"}
 $env:TOUCH_CHECK=$Run
 Start-Sleep -Seconds 30
@'
import {chromium} from 'playwright'
import {preview,browserReady} from './tools/serve.mjs'
import {writeFileSync} from 'node:fs'
import {cpus} from 'node:os'
const server=preview('dist-test')
await browserReady(server)
const rows=[]
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
try{
 for(let i=1;i<=3;i++){
  const browser=await chromium.launch({channel:'msedge'})
  try{
   const cd=await browser.newBrowserCDPSession()
   const {gpu}=await cd.send('SystemInfo.getInfo')
   const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'})
   await page.goto('http://127.0.0.1:'+server.address().port+'/?id=L03&v=6')
   await page.waitForSelector('canvas[data-ready]')
   await page.waitForTimeout(2000)
   const z=await page.evaluate(()=>window.observe())
   const draws=z.draws.filter(d=>d.time>=z.readyAt)
   const interval=median(draws.slice(1).map((d,i)=>d.time-draws[i].time))
   const lag=median(draws.map(d=>d.time-z.frames[d.tick].time))
   const row={at:new Date().toISOString(),browser:browser.version(),renderer:gpu.auxAttributes.glRenderer,visibility:await page.evaluate(()=>document.visibilityState),ready:z.readyAt,inputs:z.input.length,interval,lag,hz:cpus().map(c=>c.speed)}
   rows.push(row)
   console.log(i,lag,interval,row.visibility)
  }finally{await browser.close()}
 }
}finally{server.close()}
const pass=rows.length===3&&rows.every(q=>q.visibility==='visible'&&q.inputs===0&&q.lag<q.interval/3&&q.interval>14&&q.interval<19&&q.renderer===rows[0].renderer&&q.browser==='159.0.4402.55')
writeFileSync('../../'+process.env.TOUCH_CHECK+'/preflight.json',JSON.stringify({pass,rows},null,2),{flag:'wx'})
if(!pass)process.exitCode=1
'@ |node --import tsx --input-type=module
 if($LASTEXITCODE){throw 'preflight'}
 if($ProbeOnly){return}
 $failed=0
 foreach($i in 1..5){
   if($i -gt 1){Start-Sleep -Seconds 15}
   $start=Get-Date -Format o
   node tools/m1-touch-series.mjs *> "$root/reg-touch-$i.log"
   $code=$LASTEXITCODE
   $failed+=[int]($code -ne 0)
   $row=[ordered]@{group=$i;start=$start;finish=Get-Date -Format o;status=$code}
   $row|ConvertTo-Json -Compress|Add-Content -LiteralPath "$root/run-history.jsonl"
   Write-Output "Group $i exit $code"
 }
 Test-ReplaySource
 if($failed){throw 'Inspect touch run'}
}finally{
 $current.ProcessorAffinity=$prior
 $env:TOUCH_CHECK=$old
}
