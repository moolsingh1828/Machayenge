@echo off
cd /d "%~dp0"
node --test check.test.mjs revise.test.mjs project.test.mjs release.test.mjs quality.test.mjs desktop.test.mjs
if errorlevel 1 goto failed
py -3 -c "import tkinter,sys;assert sys.version_info >= (3,10)" >nul 2>nul
if not errorlevel 1 (
  py -3 test_desktop.py
) else (
  python test_desktop.py
)
if errorlevel 1 goto failed
echo All checks passed.
pause
exit /b 0
:failed
echo Checks failed. Review the output above.
pause
exit /b 1
