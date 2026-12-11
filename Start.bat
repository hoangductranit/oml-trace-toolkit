@echo off
REM Starts the OML Trace Hub on this laptop. Nothing leaves the machine and no AI
REM tokens are spent: the hub reads the local SQLite cache under .oml-hub\.
setlocal
cd /d "%~dp0"

if not exist node_modules (
  echo Installing dependencies ^(first run only^)...
  call npm install || goto :fail
)

if not exist .oml-hub\trace-hub.db (
  echo No local cache found. Seeding the demo portfolio so the hub opens with data...
  call npm run seed || goto :fail
)

if "%PORT%"=="" set PORT=4398

echo.
echo OML Trace Hub: http://127.0.0.1:%PORT%
echo Press Ctrl+C to stop.
echo.
call npx next dev -H 127.0.0.1 -p %PORT%
goto :eof

:fail
echo.
echo Startup failed. Check that Node.js 20 or newer is installed and on PATH.
exit /b 1
