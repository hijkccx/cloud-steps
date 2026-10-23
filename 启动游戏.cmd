@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 需要先安装 Node.js，然后重新打开此文件。
  pause
  exit /b 1
)
node server.mjs --open
if errorlevel 1 pause
