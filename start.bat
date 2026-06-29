@echo off
echo 🚀 FlashPort - High-Speed UDP File Transfer System
echo ==================================================
echo.

REM Create directories
mkdir files 2>nul
mkdir files\temp 2>nul

REM Step 1: Build React frontend
echo [1/3] Building React frontend...
cd frontend
call npm install --silent
call npm run build
if errorlevel 1 (
    echo ❌ Frontend build failed
    pause
    exit /b 1
)
cd ..
echo ✅ Frontend built successfully

REM Step 2: Build Go backend
echo.
echo [2/3] Building FlashPort Go server...
cd backend
go build -o ..\flashport.exe .
if errorlevel 1 (
    echo ❌ Backend build failed
    pause
    exit /b 1
)
cd ..
echo ✅ Backend built successfully

REM Step 3: Start server (serves BOTH frontend and API from :8080)
echo.
echo [3/3] Starting FlashPort Server...
echo.
echo ================================================
echo   🌐 Laptop UI  : http://localhost:8080
echo   📱 Phone URL  : http://<YOUR-HOTSPOT-IP>:8080
echo   📡 UDP Ports  : 9000-9007
echo.
echo   HOW TO SHARE WITH PHONE:
echo   1. Make sure phone and laptop are on the same WiFi/Hotspot
echo   2. Open "My QR" in the app to get a scannable link
echo   3. Phone scans the QR code -> opens FlashPort directly
echo ================================================
echo.
echo Press Ctrl+C to stop
echo.

flashport.exe server 8081 8080 files

pause