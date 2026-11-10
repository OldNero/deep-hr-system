@echo off
cd /d "%~dp0"
if not exist "web\dist\index.html" (
  echo Build the interface first with: npm run build
  pause
  exit /b 1
)
echo Open http://127.0.0.1:4310 in your browser.
echo Keep this window open while using Deep HR System. Press Ctrl+C to stop.
node --env-file-if-exists=.env server/index.mjs
