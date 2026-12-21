# PowerShell 7, only from a new disposable checkout. No user home argument.
param(
  [Parameter(Mandatory)][ValidateSet('prepare','replay','return','repair','accept','release')][string]$Step,
  [Parameter(Mandatory)][string]$Folder,
  [Parameter(Mandatory)][string]$Approval,
  [string]$Runtime
)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
if($Approval -notmatch '^[a-f0-9]{64}$' -or $Folder -notmatch '^[./a-zA-Z0-9_-]+$'){throw 'Invalid rehearsal parameters'}
function Invoke-ChainNode([string[]]$Arguments){
  & node --import tsx @Arguments
  if($LASTEXITCODE){throw "Failed $($Arguments[0]) $($Arguments[1])"}
}
if($Step -in 'prepare','repair' -and (!$Runtime -or $Runtime -notmatch '^[./a-zA-Z0-9_-]+$')){
  throw 'Use relative POSIX runtime path'
}
Invoke-ChainNode @('experiments/h10-chain-root.mjs',$Step,$Folder,$Approval)
if($Step -in 'prepare','repair'){
  $revisions=if($Step -eq 'prepare'){@(201,202)}else{@(203,204)}
  foreach($revision in $revisions){
    $dir="$Folder/gallery-$revision"
    Invoke-ChainNode @('experiments/h10-retry.mjs','issue',$Folder,$revision,$Approval)
    wsl -d Ubuntu --exec bash experiments/h10-author.sh $Runtime $dir
    if($LASTEXITCODE){throw "Author failed $revision, see $dir/session.log"}
    Invoke-ChainNode @('experiments/h10-retry.mjs','receive',$Folder,$revision,$Approval)
  }
  Invoke-ChainNode @('experiments/h10-chain.mjs','approve',$Folder,$revisions[-1],$Approval)
}elseif($Step -eq 'replay'){
  $revision=if(Test-Path -LiteralPath "$Folder/gallery-204/decision.json"){204}else{202}
  $dir="$Folder/gallery-$revision"
  $id=Invoke-ChainNode @('experiments/h10-chain.mjs','sealed',$Folder,$revision,$Approval)
  if($id -notmatch '^[a-f0-9]{64}$'){throw 'Missing QA seal'}
  node --import tsx tools/workshop.ts test --all --approved $id *> "$dir/matrix.log"
  if($LASTEXITCODE){throw "Replay failed, see $dir/matrix.log"}
  Get-Content -LiteralPath "$dir/matrix.log" -Tail 1
}elseif($Step -in 'return','accept'){
  $revision=if($Step -eq 'return'){202}else{204}
  Invoke-ChainNode @('experiments/h10-chain.mjs','review',$Folder,$revision,$Approval)
}else{
  Invoke-ChainNode @('experiments/h10-release.mjs',$Folder)
  Invoke-ChainNode @('experiments/h10-chain-ledger.mjs',$Folder)
}
