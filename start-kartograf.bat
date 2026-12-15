@echo off
rem Launches Kartograf: installs missing dependencies, builds dist\index.html
rem and opens it in the default browser. Run it by double-clicking.
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

rem An existing node_modules can be missing packages after a project update.
call npm ls --depth=0 --include=dev --silent >nul 2>&1
if errorlevel 1 (
  echo Installing project dependencies...
  call npm install --include=dev --no-save --prefer-offline --no-audit --no-fund
  if errorlevel 1 goto :fail
)

echo Building Kartograf...
call npm run build
if errorlevel 1 goto :fail

echo Opening Kartograf in the browser...
start "" "%~dp0dist\index.html"
exit /b 0

:fail
echo.
echo Build failed. See the messages above.
pause
exit /b 1
