@echo off
cd /d "%~dp0"
node studio.js
if errorlevel 1 pause
