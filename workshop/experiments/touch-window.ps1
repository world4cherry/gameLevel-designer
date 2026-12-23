# PS7. Run inside a disposable src/workshop. A sealed candidate has no approval authority.
param(
 [Parameter(Mandatory)][ValidatePattern('^touch-[a-zA-Z0-9-]+$')][string]$Run,
 [ValidateRange(1,2147483647)][int]$Mask=4095,
 [switch]$ProbeOnly,
 [string]$Candidate,
 [string]$Pin,
 [string]$TimerLog=$env:TOUCH_TIMER_LOG
)
$ErrorActionPreference='Stop'
if((Split-Path (Resolve-Path ..) -Leaf) -ne 'src' -or !(Test-Path tools/m1-touch-series.mjs)){throw 'Check source'}
if(!$IsWindows -or ![Environment]::Is64BitProcess -or $Mask -ne 4095){throw 'Requires Windows x64 and mask 4095'}
if($env:WORKSHOP_BROWSER_PATH -or $env:WORKSHOP_APPROVED_ORIGIN -or $env:WORKSHOP_APPROVED_NAV){throw 'Requires the default Edge channel and checkout'}
$id=$null
if($Candidate){
  if($Pin -cnotmatch '^[a-f0-9]{64}$'){throw 'Missing candidate pin'}
  $probeMode='engineering'
}else{
  if($Pin){throw 'Missing candidate path'}
  $probeMode='approved'
  $id=(Get-Content ../../approval.log -Raw|ConvertFrom-Json).id
}
function Test-ReplaySource {
  if($probeMode -eq 'engineering'){
    node experiments/touch-policy.mjs verify $Candidate $Pin
    if($LASTEXITCODE){throw 'Check engineering candidate identity'}
    return
  }
  node --import tsx --input-type=module -e "import {loadApproval,checkLive} from './tools/approval.ts';import {execFileSync} from 'node:child_process';const a=loadApproval(process.argv[1]);checkLive(a);const git=(...args)=>execFileSync('git',args).toString().trim();if(a.source.commit!==git('rev-parse','HEAD') || a.source.dirty!==!!git('status','--porcelain'))throw Error('source')" $id
  if($LASTEXITCODE){throw 'Check source identity'}
}
Test-ReplaySource
$root=New-Item -Path "../../$Run" -ItemType Directory
if($Candidate){Copy-Item -LiteralPath $Candidate -Destination "$root/candidate.json"}
[ordered]@{profile=$probeMode;approval=$id;pin=$Pin;probeOnly=[bool]$ProbeOnly;timerLog=$TimerLog} |
  ConvertTo-Json | Out-File "$root/session.json"
$current=[System.Diagnostics.Process]::GetCurrentProcess()
$prior=$current.ProcessorAffinity
$old=$env:TOUCH_CHECK
function Write-HostState([string]$phase){
  $current.Refresh()
  $state=Read-PowerState
  $state.phase=$phase
  $state.mask=$current.ProcessorAffinity.ToInt64()
  $state | ConvertTo-Json -Compress | Add-Content -LiteralPath "$root/host.jsonl"
  if($state.ac -ne 1 -or $state.resolutionMs -le 0 -or $state.resolutionMs -gt 1){throw 'Requires AC and paired 1 ms host timer'}
  if($phase -in 'before','restored'){
    if($state.mask -ne $prior.ToInt64()){throw 'Affinity did not restore'}
  }elseif($state.mask -ne $Mask){throw 'Unexpected affinity'}
}
if(!$TimerLog -or !(Test-Path -LiteralPath $TimerLog)){throw 'Run inside dispatch-timer.ps1'}
$timer=@(Get-Content -LiteralPath $TimerLog | ForEach-Object {ConvertFrom-Json $_})
if($timer.Count -ne 2 -or $timer[0].phase -ne 'before' -or $timer[1].phase -ne 'requested' -or
    $timer[1].ac -ne 1 -or $timer[1].resolutionMs -le 0 -or $timer[1].resolutionMs -gt 1 -or
    ($timer[1].PSObject.Properties['pid'] -and $timer[1].pid -ne $PID)){throw 'Invalid timer request'}
Write-HostState 'before'
try{
 if(($prior.ToInt64() -band $Mask) -ne $Mask){throw 'Unavailable CPU mask'}
 $current.ProcessorAffinity=[IntPtr]$Mask
 if($current.ProcessorAffinity -ne $Mask){throw 'affinity'}
 $current.ProcessorAffinity | Out-File "$root/mask.log"
 if($ProbeOnly){'No input or scored run' | Out-File "$root/probe-only.log"}
 $env:TOUCH_CHECK=$Run
 Start-Sleep -Seconds 30
 Write-HostState 'requested'
@'
import {chromium} from 'playwright'
import {profiles,acceptProbes,assertHost} from './experiments/touch-policy.mjs'
import {readFileSync} from 'node:fs'
const profile=profiles[process.argv[2]]
const host=JSON.parse(readFileSync('../../'+process.env.TOUCH_CHECK+'/host.jsonl','utf8').trim().split(/\r?\n/).at(-1))
assertHost(profile,{...host,system:process.platform,arch:process.arch})
import {preview,browserReady} from './tools/serve.mjs'
import {writeFileSync} from 'node:fs'
import {cpus} from 'node:os'
const server=preview('dist-test')
await browserReady(server)
const rows=[]
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
try{
 for(let i=1;i<=3;i++){
  const browser=await chromium.launch({channel:profile.channel})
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
   const cpuMs=draws.every(d=>Number.isFinite(d.startedAt)&&d.startedAt<=d.time)?median(draws.map(d=>d.time-d.startedAt)):null
   const row={cpuMs,at:new Date().toISOString(),browser:browser.version(),renderer:gpu.auxAttributes.glRenderer,visibility:await page.evaluate(()=>document.visibilityState),ready:z.readyAt,inputs:z.input.length,interval,lag,hz:cpus().map(c=>c.speed)}
   rows.push(row)
   console.log(i,lag,interval,row.visibility)
  }finally{await browser.close()}
 }
}finally{server.close()}
const pass=acceptProbes(rows,profile)
writeFileSync('../../'+process.env.TOUCH_CHECK+'/preflight.json',JSON.stringify({pass,rows,profile},null,2),{flag:'wx'})
if(!pass)process.exitCode=1
'@ |node --import tsx --input-type=module - $probeMode
 if($LASTEXITCODE){throw 'preflight'}
 Write-HostState 'checked'
 Test-ReplaySource
 if($ProbeOnly){return}
 $failed=0
 foreach($i in 1..5){
   if($i -gt 1){Start-Sleep -Seconds 15}
   Write-HostState "start-$i"
   $start=Get-Date -Format o
   node tools/m1-touch-series.mjs *> "$root/reg-touch-$i.log"
   $code=$LASTEXITCODE
   $failed+=[int]($code -ne 0)
   $row=[ordered]@{group=$i;start=$start;finish=Get-Date -Format o;status=$code}
   $row|ConvertTo-Json -Compress|Add-Content -LiteralPath "$root/run-history.jsonl"
   Write-HostState "end-$i"
   Write-Output "Group $i exit $code"
 }
 Test-ReplaySource
 if($failed){throw 'Inspect touch run'}
}finally{
 $env:TOUCH_CHECK=$old
 $current.ProcessorAffinity=$prior
 Write-HostState 'restored'
}
