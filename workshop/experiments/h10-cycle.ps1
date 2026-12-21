# Run only from a disposable, built checkout with its own WSL runtime.
param([Parameter(Mandatory)][string]$Folder,[Parameter(Mandatory)][string]$Runtime,
      [Parameter(Mandatory)][string]$Approval)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$id=$Approval
$folder=$Folder
if(Test-Path -LiteralPath $folder){throw 'Use a fresh rehearsal directory'}
if($folder -notmatch '^[./a-zA-Z0-9_-]+$' -or $Runtime -notmatch '^[./a-zA-Z0-9_-]+$'){throw 'Use relative POSIX paths'}
foreach($case in 'lab-new','gallery-new','lab-repair','gallery-repair','gallery-again'){
 $sample,$stage=$case.Split('-')
 $path="$folder/$case"
 $bundle=@()
 if($stage -ne 'new'){
   $previous=if($stage -eq 'again'){'repair'}else{'new'}
   $bundle=@((Get-Content "$folder/decision-$previous/result.json" -Raw | ConvertFrom-Json).id)
 }
 node --import tsx experiments/h10-flow.mjs issue $folder $sample $stage $id @bundle
 if($LASTEXITCODE){throw "issue $case"}
 wsl -d Ubuntu --exec bash experiments/h10-author.sh $Runtime $path
 if($LASTEXITCODE){
   Get-Content "$path/session.log" -Tail 10
   Get-Content "$path/author.log" -Tail 3
   throw "author $case"
 }

 node --import tsx experiments/h10-flow.mjs receive $folder $sample $stage $id @bundle *> "$path/receive.log"
 if($LASTEXITCODE){Get-Content "$path/receive.log" -First 16;throw "intake $case"}
 Get-Content "$path/receive.log" -Tail 1
 if($sample -eq 'gallery'){
   node --import tsx experiments/h10-approval.mjs $folder $stage $id *> "$folder/decision-$stage.log"
   if($LASTEXITCODE){Get-Content "$folder/decision-$stage.log" -First 18;throw 'approval'}
   $result=Get-Content -LiteralPath "$folder/decision-$stage/result.json" -Raw |ConvertFrom-Json
   if(!$result.id -or $result.publicCases -ne 22){throw 'scope'}
   node --import tsx tools/workshop.ts test --all --approved $result.id *> "$folder/matrix-$stage.log"
   if($LASTEXITCODE){throw "matrix $stage"}
   node --import tsx experiments/h10-review.mjs $folder $stage
   if($LASTEXITCODE){throw "review $stage"}
 }
}
node --import tsx workbench/handoff.ts list "$folder/registry" "$folder/inbox.html" > "$folder/inbox.json"
if($LASTEXITCODE){throw 'list'}
$state=Get-Content "$folder/inbox.json" -Raw|ConvertFrom-Json
$state.entries|Select-Object key,cases,status
$state.issues|Select-Object key,error
if($state.entries.Count -ne 5 -or $state.issues.Count -ne 3){throw 'intake results'}
node --import tsx experiments/h10-timeline.mjs $folder
if($LASTEXITCODE){throw 'timeline'}
node --import tsx workbench/repair-browser.mjs $folder
if($LASTEXITCODE){throw 'browser'}
