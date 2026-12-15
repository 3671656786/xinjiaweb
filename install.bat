@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
title 星甲娱乐官网 - 一键部署

echo [xjyl] 星甲娱乐官网一键部署（Windows）
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [xjyl] 未检测到 Node.js，请先安装 Node 18+ : https://nodejs.org/
  start https://nodejs.org/
  exit /b 1
)
for /f "tokens=1 delims=." %%v in ('node -v') do set NODEMAJ=%%v
set NODEMAJ=%NODEMAJ:~1%
if %NODEMAJ% LSS 18 (
  echo [xjyl] Node.js 版本过低，需要 18+，当前: 
  node -v
  exit /b 1
)
echo [xjyl] Node.js: 
node -v

if not exist ".env" (
  for /f %%i in ('node -e "const c=require('crypto');console.log(c.randomBytes(24).toString('hex')+' '+c.randomBytes(32).toString('hex'))"') do set SECRETS=%%i
  for /f "tokens=1" %%a in ("!SECRETS!") do set PWD=%%a
  for /f "tokens=2" %%a in ("!SECRETS!") do set SKEY=%%a
  > ".env" echo PORT=16328
  >>".env" echo GITHUB_TOKEN=
  >>".env" echo XJYL_GH_TOKEN=
  >>".env" echo TRUST_PROXY=
  >>".env" echo ADMIN_PASSWORD=!PWD!
  >>".env" echo ADMIN_SESSION_SECRET=
  >>".env" echo XJYL_SAVE_KEY=!SKEY!
  echo [xjyl] 已生成 .env，管理密码: !PWD! （请修改并保存）
) else (
  echo [xjyl] 保留已有 .env
)

if not exist "node_modules\express" (
  echo [xjyl] 安装依赖...
  call npm install --omit=dev
  if errorlevel 1 (
    echo [xjyl] 默认源失败，尝试国内镜像...
    call npm install --omit=dev --registry=https://registry.npmmirror.com
  )
) else (
  echo [xjyl] 依赖已存在，跳过
)

echo.
echo [xjyl] 部署完成。运行 onekey.bat 启动/管理，管理面板 /panel.html
pause
