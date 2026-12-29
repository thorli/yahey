@echo off
rem Starts the editor (YAHEY!). A double-click is enough; parameters are passed on, for example: start-app.bat -Port 8090 -NoBrowser
title YAHEY! Editor
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-app.ps1" %*
if errorlevel 1 (
  echo.
  echo The start failed, see the message above.
  pause
)
