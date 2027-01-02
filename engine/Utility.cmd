@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
node --version || goto missing
docker info >nul 2>&1 || goto missing
docker image inspect node:24-alpine >nul 2>&1 || docker pull node:24-alpine || goto missing
set "PROJECT_GOAL="
set /p "PROJECT_GOAL=Describe two to five outputs from one input: "
if not defined PROJECT_GOAL goto end
node factory.mjs
goto end
:missing
echo Start Docker Desktop with Linux containers and check Node.js 22 or later.
:end
pause
