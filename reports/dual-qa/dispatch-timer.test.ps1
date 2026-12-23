# Invoke in a fresh pwsh -NoProfile -File session, never in a scoring host.
param([Parameter(Mandatory)][string]$Workshop,[Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
if(('TrialStatus.Power' -as [type]) -or ('LocalTrial.Scheduling' -as [type])){throw 'Fresh process only'}
New-Item -ItemType Directory -Path $Output|Out-Null
Add-Type -TypeDefinition @'
namespace TrialStatus {
 public static class Power {
  public static int reads,cut,resolution;
  public static bool GetSystemPowerStatus(byte[] s) { s[0]=(byte)(++reads==cut?0:1);return true; }
  public static int NtQueryTimerResolution(out uint a,out uint b,out uint c) {a=b=0;c=(uint)resolution;return 0;}
 }
}
namespace LocalTrial {
 public static class Scheduling {
  public static int begin,end;
  public static uint timeBeginPeriod(uint n){begin++;return 0;}
  public static uint timeEndPeriod(uint n){end++;return 0;}
 }
}
'@
foreach($name in 'before','request','released','slow','action','normal'){
  $log=Join-Path $Output ($name+'.jsonl')
  [TrialStatus.Power]::reads=0
  [TrialStatus.Power]::cut=@{before=1;request=2;released=3}[$name]
  [TrialStatus.Power]::resolution=if($name -eq 'slow'){156250}else{10000}
  [LocalTrial.Scheduling]::begin=0
  [LocalTrial.Scheduling]::end=0
  $old=$env:TOUCH_TIMER_LOG
  $call=@{ran=$false}
  $errorText=''
  try{
    & (Join-Path $Workshop 'experiments/dispatch-timer.ps1') -LogPath $log -Action {
      $call.ran=$true
      if($name -eq 'action'){throw 'primary action failure'}
    }
  }catch{$errorText=$_.Exception.Message}
  $phases=(Get-Content $log|ConvertFrom-Json).phase -join ','
  $expectedCalls=[int]($name -ne 'before')
  if($env:TOUCH_TIMER_LOG -ne $old -or [LocalTrial.Scheduling]::begin -ne $expectedCalls -or
      [LocalTrial.Scheduling]::end -ne $expectedCalls -or
      $call.ran -ne ($name -in 'released','action','normal') -or
      ($name -eq 'normal') -ne ($errorText -eq '') -or
      ($name -eq 'action' -and $errorText -ne 'primary action failure') -or
      $phases -ne @('before','before,requested,released')[$expectedCalls]){throw "$name $phases $errorText"}
  Write-Output "synthetic $name OK"
}
