@echo off
setlocal
set "ROOT=%~dp0.."
title Aleph AI - local launcher
if not exist "%ROOT%\package.json" (
  echo ERROR: Aleph AI project not found at %ROOT%.
  goto :fail
)
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js 22 or newer is required on PATH.
  goto :fail
)

rem Keep the app console open; closing it stops the local simulation.
start "Aleph AI local" /D "%ROOT%" cmd /k "node src\start.mjs"
if errorlevel 1 goto :fail

rem Open the browser only after the server responds with this application's title.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "$ready=$false; for($i=0;$i -lt 30;$i++){try{$r=Invoke-WebRequest 'http://127.0.0.1:3000/' -UseBasicParsing -TimeoutSec 1; if($r.StatusCode -eq 200 -and $r.Content -match 'Consola de recursos'){$ready=$true;break}}catch{}; Start-Sleep -Milliseconds 250}; if(-not $ready){exit 1}"
if errorlevel 1 (
  echo ERROR: Aleph AI did not start on http://127.0.0.1:3000/.
  echo Check the app console for details. Port 3000 might already be in use.
  goto :fail
)
start "" "http://127.0.0.1:3000/"
exit /b 0

:fail
echo.
pause
exit /b 1
