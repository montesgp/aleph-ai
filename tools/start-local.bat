@echo off
setlocal
set "ROOT=%~dp0.."
title Aleph AI - local launcher
if not exist "%ROOT%\package.json" (
  echo ERROR: Aleph AI project not found at %ROOT%.
  goto :fail
)
where node >nul 2>nul
if errorlevel 1 goto :node_missing
for /f "delims=" %%V in ('node -p "parseInt(process.versions.node,10)" 2^>nul') do set "NODE_MAJOR=%%V"
if not defined NODE_MAJOR goto :node_missing
if %NODE_MAJOR% LSS 22 goto :node_missing

rem Reuse only this version's room build. Never stop an older running session automatically.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "try{$r=Invoke-WebRequest 'http://127.0.0.1:3000/' -UseBasicParsing -TimeoutSec 1; if($r.StatusCode -eq 200 -and $r.Content -match 'aleph-build-cinematic-v3'){exit 10}; if($r.StatusCode -eq 200 -and $r.Content -match 'Consola de recursos|Mapa del mundo Aleph|aleph-build-three-room-v1|aleph-build-room-portal-v2'){exit 12}; exit 11}catch{exit 0}"
if %ERRORLEVEL% EQU 10 goto :open
if %ERRORLEVEL% EQU 12 (
  echo ERROR: A previous Aleph version is still using port 3000.
  echo Close its app console, then open this shortcut again. Nothing was stopped automatically.
  goto :fail
)
if %ERRORLEVEL% EQU 11 (
  echo ERROR: Another app is using port 3000.
  goto :fail
)

rem Keep the app console open; closing it stops the local simulation.
start "Aleph AI local" /D "%ROOT%" cmd /k "node src\start.mjs"
if errorlevel 1 goto :fail

rem Open the browser only after this Three.js room build responds.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "$ready=$false; for($i=0;$i -lt 30;$i++){try{$r=Invoke-WebRequest 'http://127.0.0.1:3000/' -UseBasicParsing -TimeoutSec 1; if($r.StatusCode -eq 200 -and $r.Content -match 'aleph-build-cinematic-v3'){$ready=$true;break}}catch{}; Start-Sleep -Milliseconds 250}; if(-not $ready){exit 1}"
if errorlevel 1 (
  echo ERROR: Aleph AI did not start on http://127.0.0.1:3000/.
  echo Check the app console for details. Port 3000 might already be in use.
  goto :fail
)
:open
start "" "http://127.0.0.1:3000/"
exit /b 0

:node_missing
echo ERROR: Node.js 22 or newer is required on PATH.
:fail
echo.
pause
exit /b 1
