@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or 24 and reopen Machayenge.
  pause
  exit /b 1
)
py -3 -c "import tkinter,sys;assert sys.version_info >= (3,10)" >nul 2>nul
if not errorlevel 1 (
  py -3 desktop.py
) else (
  python -c "import tkinter,sys;assert sys.version_info >= (3,10)" >nul 2>nul
  if errorlevel 1 (
    echo Python 3.10 or newer with Tcl/Tk is required.
    pause
    exit /b 1
  )
  python desktop.py
)
if errorlevel 1 pause
