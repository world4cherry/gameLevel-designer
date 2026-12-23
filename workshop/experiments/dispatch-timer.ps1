# Windows / PowerShell 7. Run an isolated validation command under a
# temporary scheduling request. Never change the power plan, game clock
# or browser flags. The actual three-probe gate is still required.
param(
  [Parameter(Mandatory)][string]$LogPath,
  [Parameter(Mandatory)][scriptblock]$Action
)
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'Requires PowerShell 7 on Windows'}
$file=(New-Item -ItemType File -Path $LogPath -ErrorAction Stop).FullName
if(-not ('TrialStatus.Power' -as [type])){
Add-Type -Name Power -Namespace TrialStatus -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("kernel32.dll")]
public static extern bool GetSystemPowerStatus([System.Runtime.InteropServices.Out] byte[] status);
[System.Runtime.InteropServices.DllImport("ntdll.dll")]
public static extern int NtQueryTimerResolution(out uint min, out uint max, out uint current);
'@
}
function Read-PowerState {
 [byte[]]$stat=New-Object byte[] 12
 if(![TrialStatus.Power]::GetSystemPowerStatus($stat)){throw 'power state'}
 [uint32]$minimum=0;[uint32]$maximum=0;[uint32]$now=0
 if([TrialStatus.Power]::NtQueryTimerResolution([ref]$minimum,[ref]$maximum,[ref]$now) -ne 0){throw 'timer unavailable'}
 [ordered]@{date=Get-Date -Format o;ac=$stat[0];percent=$stat[2];resolutionMs=$now/10000}
}
if(-not ('LocalTrial.Scheduling' -as [type])){
Add-Type -Name Scheduling -Namespace LocalTrial -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("winmm.dll")]
public static extern uint timeBeginPeriod(uint value);
[System.Runtime.InteropServices.DllImport("winmm.dll")]
public static extern uint timeEndPeriod(uint value);
'@
}
function Write-Phase([string]$phase){
  $state=Read-PowerState
  $state.phase=$phase
  $state.pid=$PID
  $state|ConvertTo-Json -Compress|Add-Content -LiteralPath $file
  return $state
}
if((Write-Phase 'before').ac -ne 1){throw 'Requires AC before timing'}
$previousTimerLog=$env:TOUCH_TIMER_LOG
if([LocalTrial.Scheduling]::timeBeginPeriod(1) -ne 0){throw 'timing request rejected'}
try{
  $env:TOUCH_TIMER_LOG=$file
  $request=Write-Phase 'requested'
  if($request.ac -ne 1 -or $request.resolutionMs -le 0 -or $request.resolutionMs -gt 1){
    throw 'Requires AC and an effective 1 ms timer'
  }
  & $Action
}finally{
  $result=[LocalTrial.Scheduling]::timeEndPeriod(1)
  $env:TOUCH_TIMER_LOG=$previousTimerLog
  $release=Write-Phase 'released'
  if($result -ne 0){throw 'timer release failed'}
}
if($release.ac -ne 1){throw 'AC disconnected during timing'}
