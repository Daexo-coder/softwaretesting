@echo off
echo Starting Datamak Technologies E-Commerce System...
echo.
echo  Admin Panel     -> http://localhost:5175
echo  Customer Web    -> http://localhost:5173
echo  Mobile App      -> http://localhost:5174
echo.

REM Check node is installed
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo ERROR: Node.js is not installed.
    echo Download it from https://nodejs.org
    pause
    exit /b 1
)

REM Install if node_modules missing
if not exist "node_modules" (
    echo Installing dependencies...
    call npm install
    echo.
)

REM Start all three servers in separate windows
start "ICT Admin (5175)" cmd /c "npm run dev:admin & pause"
timeout /t 1 /nobreak >nul
start "ICT Web App (5173)" cmd /c "npm run dev:web & pause"
timeout /t 1 /nobreak >nul
start "ICT Mobile (5174)" cmd /c "npm run dev:mobile & pause"

REM Wait a moment then open browsers
timeout /t 3 /nobreak >nul
start http://localhost:5175
timeout /t 1 /nobreak >nul
start http://localhost:5173
timeout /t 1 /nobreak >nul
start http://localhost:5174

echo.
echo All apps started. Close the terminal windows to stop the servers.
