@echo off
title DarkX Launcher (dev)
cd /d "%~dp0"
set "ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/"
set "ELECTRON_BUILDER_BINARIES_MIRROR=https://cdn.npmmirror.com/binaries/electron-builder-binaries/"
if not exist "node_modules\electron\package.json" (
  call npm install --no-audit --no-fund
  if errorlevel 1 goto fail
)
call node scripts/ensure-electron.js
if errorlevel 1 goto fail
call npm start
if errorlevel 1 goto fail
pause
exit /b 0
:fail
echo.
echo Launch failed - see the error above.
pause
exit /b 1
