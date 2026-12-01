@echo off
setlocal
cd /d "%~dp0"
echo.
echo  Gesture Christmas Tree - local launcher
echo  ---------------------------------------
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found.
  echo Please install Node.js 20 or newer from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
if errorlevel 1 (
  echo [ERROR] Node.js 20 or newer is required. Current version: 
  node -v
  pause
  exit /b 1
)
set NEED_INSTALL=0
if not exist "node_modules" set NEED_INSTALL=1
if exist "node_modules" (
  node -e "require.resolve('gifenc'); require.resolve('three'); require.resolve('@mediapipe/tasks-vision')" >nul 2>nul
  if errorlevel 1 set NEED_INSTALL=1
)
if "%NEED_INSTALL%"=="1" (
  echo [1/3] Installing or updating project packages...
  call npm install
  if errorlevel 1 goto failed
) else (
  echo [1/3] Project packages are ready.
)
echo [2/3] Preparing local hand-tracking model and WASM...
call npm run setup
if errorlevel 1 goto failed
echo [3/3] Starting the local app...
call npm run dev -- --open
if errorlevel 1 goto failed
goto end
:failed
echo.
echo Setup did not finish. Check the error above, then double-click this file again.
pause
:end
endlocal
