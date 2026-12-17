@echo off
setlocal
cd /d "%~dp0"
set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin"
if exist "%RUNTIME%\node.exe" set "PATH=%RUNTIME%;%PATH%"
where.exe node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 with npm. See README.md.
  pause
  exit /b 1
)
if not exist "node_modules\vite\bin\vite.js" (
  echo Run npm ci in this folder first. See README.md.
  pause
  exit /b 1
)
node.exe node_modules\vite\bin\vite.js --host 127.0.0.1 --port 5173 --strictPort --open
if errorlevel 1 pause
