@echo off
REM ==============================
REM Start Node.js server and open browser
REM ==============================

REM Change directory to project root folder
cd /d "%~dp0"

REM Start the Node.js server
echo Starting Node.js server...
start cmd /k "npm start"

REM Wait a few seconds to allow server to start
timeout /t 3 /nobreak >nul

REM Open the default browser with your frontend
echo Opening browser...
start "" "http://localhost:3000"

pause
