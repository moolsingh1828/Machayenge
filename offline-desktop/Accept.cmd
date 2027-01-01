@echo off
setlocal DisableDelayedExpansion
if "%~1"=="" (
  echo Drag one saved acceptance JSON onto Accept.cmd.
  pause
  exit /b 1
)
if not "%~2"=="" (
  echo Please select one file.
  pause
  exit /b 1
)
node "%~dp0start.mjs" --accept "%~f1"
pause
