@echo off
setlocal
cd /d "%~dp0"

if defined DEEP_HR_NODE (
  "%DEEP_HR_NODE%" "scripts\start-local.mjs" %*
  exit /b %errorlevel%
)

where node >nul 2>nul
if %errorlevel%==0 (
  node "scripts\start-local.mjs" %*
  exit /b %errorlevel%
)

echo Node.js 24 was not found.
echo Install Node.js 24, or set DEEP_HR_NODE to the full path of node.exe.
pause
exit /b 1
