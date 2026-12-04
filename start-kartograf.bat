@echo off
rem Launches Kartograf: installs dependencies on the first run, builds dist\index.html
rem and opens it in the default browser. Run it by double-clicking.
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo First run: installing dependencies...
  call npm install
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
