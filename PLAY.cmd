@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Download Node.js 20 or newer to host a local game.
  echo You can also play online at https://oisiigit.github.io/ink-rush-arena/
  pause
  exit /b 1
)
if /i "%~1"=="lan" (
  node local-server.mjs --host 0.0.0.0 --share-lan --open
) else (
  node local-server.mjs --host 127.0.0.1 --open
)
if errorlevel 1 pause
