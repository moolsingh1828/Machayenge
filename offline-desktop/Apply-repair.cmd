@echo off
setlocal DisableDelayedExpansion
if "%~1"=="" (
  echo Drag proposal.json onto Apply-repair.cmd.
  pause
  exit /b 1
)
if not "%~2"=="" exit /b 1
node "%~dp0quality.mjs" apply "%~f1"
pause
