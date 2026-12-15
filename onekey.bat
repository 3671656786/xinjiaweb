@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
title 星甲娱乐官网 - 一键管理
cd /d "%~dp0"

:menu
echo.
echo ==== 星甲娱乐官网 ====
echo  1) 启动服务
echo  2) 停止服务
echo  3) 重启服务
echo  4) 检查依赖
echo  5) 检查更新
echo  6) 立即更新
echo  7) 回滚
echo  8) 补全缺失文件
echo  0) 退出
set /p c=请选择: 

if "%c%"=="1" goto start
if "%c%"=="2" goto stop
if "%c%"=="3" goto restart
if "%c%"=="4" goto deps
if "%c%"=="5" goto check
if "%c%"=="6" goto pull
if "%c%"=="7" goto rollback
if "%c%"=="8" goto fill
if "%c%"=="0" exit /b 0
goto menu

:start
echo [xjyl] 启动...
where pm2 >nul 2>nul
if not errorlevel 1 (
  start /b pm2 start ecosystem.config.js
) else (
  if not exist logs mkdir logs
  start /b node server-pm2.js >> logs\start.log 2>&1
)
echo [xjyl] 已启动
pause
goto menu

:stop
where pm2 >nul 2>nul
if not errorlevel 1 ( pm2 stop xinjiaweb ) else ( taskkill /F /IM node.exe >nul 2>&1 )
echo [xjyl] 已停止
pause
goto menu

:restart
where pm2 >nul 2>nul
if not errorlevel 1 ( pm2 restart xinjiaweb ) else ( taskkill /F /IM node.exe >nul 2>&1 & start /b node server-pm2.js )
pause
goto menu

:deps
node -e "for(const m of ['express','express-session']){try{require(m);console.log(m+': OK')}catch(e){console.log(m+': 缺失, 请运行 npm install --omit=dev')}}"
pause
goto menu

:check
node scripts/auto-update.js check
pause
goto menu

:pull
node scripts/auto-update.js pull
pause
goto menu

:rollback
node scripts/auto-update.js rollback
pause
goto menu

:fill
node scripts/auto-update.js fill
pause
goto menu
