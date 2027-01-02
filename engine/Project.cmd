@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
set "PROJECT_GOAL="
set /p "PROJECT_GOAL=What do you want to build? "
if not defined PROJECT_GOAL exit /b
node project.mjs
pause
