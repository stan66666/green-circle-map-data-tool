@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  echo 缺少 Electron 运行文件，请先在当前目录执行 npm.cmd install。
  pause
  exit /b 1
)

if not exist "dist\electron\main.js" (
  echo 正在进行首次构建...
  call npm.cmd run build
  if errorlevel 1 (
    echo 构建失败，请查看上方错误。
    pause
    exit /b 1
  )
)

start "" "node_modules\electron\dist\electron.exe" .
