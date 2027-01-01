@echo off
setlocal DisableDelayedExpansion
node "%~dp0manage.mjs" rollback
pause
