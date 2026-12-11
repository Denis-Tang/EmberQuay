@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 22 LTS is required. Install it from nodejs.org, then try again.
  pause
  exit /b 1
)
if not exist "node_modules\vite\package.json" (
  echo Local dependencies are missing. Run npm ci in this folder, then try again.
  pause
  exit /b 1
)
node scripts\start-lan.mjs --open %*
set "LAN_EXIT=%errorlevel%"
if "%LAN_EXIT%"=="0" exit /b 0
if "%LAN_EXIT%"=="130" exit /b 130
if "%LAN_EXIT%"=="143" exit /b 143
pause
exit /b %LAN_EXIT%
