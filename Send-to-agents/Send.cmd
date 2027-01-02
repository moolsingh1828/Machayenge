@echo off
setlocal DisableDelayedExpansion
node "%~dp0send.mjs" "%~1"
pause
