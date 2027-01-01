@echo off
setlocal DisableDelayedExpansion
echo Running the sample with your local Ollama models...
node "%~dp0revise.mjs" "%~dp0example\revision.json"
pause
