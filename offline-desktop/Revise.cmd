@echo off
setlocal DisableDelayedExpansion
if "%~1"=="" (
  echo Drag one decision JSON file onto Revise.cmd to run a local revision.
  echo Opening the review desk now.
  start "" "%~dp0Machayenge-R9.html"
  exit /b 0
)
if not "%~2"=="" (
  echo Choose only one decision file.
  pause
  exit /b 1
)
node "%~dp0revise.mjs" "%~f1"
if errorlevel 1 (
  echo Revision did not finish. Check the message above.
  pause
  exit /b 1
)
pause
