@echo off
cd /d "%~dp0"
node --test check.test.mjs revise.test.mjs project.test.mjs release.test.mjs quality.test.mjs
pause
