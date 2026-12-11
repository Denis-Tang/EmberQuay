@echo off
setlocal
cd /d "%~dp0"
echo Starting EmberQuay 3D Armory & Redesigned Viewmodels on http://127.0.0.1:4175/ ...
echo   - 3D Armory Showcase: http://127.0.0.1:4175/armory.html
echo   - Main Game (with new models): http://127.0.0.1:4175/
start "" "http://127.0.0.1:4175/armory.html"
npm run dev:armory
