@echo off
title DarkX Launcher - build
cd /d "%~dp0"
set "ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/"
set "ELECTRON_BUILDER_BINARIES_MIRROR=https://cdn.npmmirror.com/binaries/electron-builder-binaries/"
call npm install --no-audit --no-fund
if errorlevel 1 goto fail
call node scripts/ensure-electron.js
if errorlevel 1 goto fail
call npm test
if errorlevel 1 goto fail
call npm run dist
if errorlevel 1 goto fail
echo.
echo Done. Custom Setup installer and portable build are in the dist folder.
pause
exit /b 0
:fail
echo.
echo Build failed - see the error above.
pause
exit /b 1
