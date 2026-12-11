@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 22 LTS is required. Install it from nodejs.org, then try again.
  pause
  exit /b 1
)
if not exist node_modules\vite\bin\vite.js (
  echo Installing local dependencies. This is needed only once and needs Internet.
  call npm ci --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
curl.exe --max-time 2 -fsS http://127.0.0.1:4173/ 2>nul | findstr /c:"Ember Quay" >nul
if not errorlevel 1 (
  start "" "http://127.0.0.1:4173/"
  exit /b 0
)
call npm run dev -- --open
if errorlevel 1 pause
