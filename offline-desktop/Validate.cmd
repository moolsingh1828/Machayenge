@echo off
setlocal DisableDelayedExpansion
node "%~dp0quality.mjs" validate
pause
