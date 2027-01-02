@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
set "PROJECT_GOAL="
set /p "PROJECT_GOAL=Describe a tracker, its fields and the total to calculate: "
node run.mjs
pause
