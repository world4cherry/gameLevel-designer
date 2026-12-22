@echo off
setlocal
cd /d "%~dp0"
node -e "fetch('http://127.0.0.1:4192/api/state',{signal:AbortSignal.timeout(5000),redirect:'error'}).then(r=>r.json()).then(s=>{if(!s.siteHash||!Array.isArray(s.entries)||s.mode!=='\u6f14\u7ec3')process.exitCode=3;else if(JSON.stringify(s.entries.filter(e=>e.revision===s.rehearsal?.candidate&&['history','current'].includes(e.group)).map(e=>e.key).sort())!==JSON.stringify(require('./tools/suites.json').current.sort()))process.exitCode=4}).catch(()=>process.exitCode=1)"
if errorlevel 4 (
  echo The running desk has an older selection. Close it and restart R09.cmd.
  pause
  exit /b 4
)
if errorlevel 3 (
  echo Port 4192 is not running a rehearsal. Close the other service first.
  pause
  exit /b 3
)
if not errorlevel 1 (
  start "" "http://127.0.0.1:4192/desk/"
  exit /b 0
)
if not exist "node_modules\.bin\tsx.cmd" (
  call npm ci
  if errorlevel 1 goto failed
)
if not exist "node_modules\@noble\hashes\sha2.js" (
  call npm ci
  if errorlevel 1 goto failed
)
call node --import tsx tools/m1-review.mjs
if errorlevel 1 goto failed
call npm run build
if errorlevel 1 goto failed
call npm run desk:build
if errorlevel 1 goto failed
if exist "evidence\desk-cozy-independent.json" (
  call npm run desk -- --local --open --qa evidence/desk-cozy-independent.json
) else (
  call npm run desk -- --local --open
)
if not errorlevel 1 exit /b 0
:failed
echo Start failed. Check the output above, or close the previous instance.
pause
exit /b 1
