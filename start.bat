@echo off
setlocal
title 星甲娱乐官网 · 本地服务
cd /d "%~dp0"

set "PORT=16328"
if exist .env (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if "%%A"=="PORT" set "PORT=%%B"
  )
)

echo === 星甲娱乐官网 · 一键启动 ===
echo.

echo [1/5] 检查 Node.js ...
where node >nul 2>&1
if errorlevel 1 goto NO_NODE
node -e "process.exit(parseInt(process.versions.node,10)>=18?0:1)" >nul 2>&1
if errorlevel 1 goto NODE_OLD
echo       已就绪
goto CHECK_DEP

:NO_NODE
echo       [错误] 未找到 Node.js，请先安装 18 或更高版本。
pause
exit /b 1

:NODE_OLD
echo       [错误] Node.js 版本过低，需要 18 或更高版本。
pause
exit /b 1

:CHECK_DEP
echo [2/5] 检查依赖 ...
node -e "require.resolve('express')" >nul 2>&1
if not errorlevel 1 goto DEP_OK
echo       未安装依赖，正在自动安装（仅 express）...
call npm install --no-audit --no-fund
if errorlevel 1 goto DEP_FAIL
goto DEP_OK

:DEP_FAIL
echo       [错误] 依赖安装失败，请检查网络或 npm 配置。
pause
exit /b 1

:DEP_OK
echo       已就绪

echo [3/5] 检查配置文件 ...
if exist .env goto ENV_CHECK
copy .env.example .env >nul
echo       已从 .env.example 创建 .env（PORT / GITHUB_TOKEN 均为可选）
goto ENV_OK

:ENV_CHECK
findstr /r "^SITE_PASSWORD= ^SESSION_SECRET=" .env >nul 2>&1
if errorlevel 1 goto ENV_OK
echo       提示: .env 中的 SITE_PASSWORD / SESSION_SECRET 已废弃（站点公开访问），可手动删除

:ENV_OK
echo       已就绪

echo [4/5] 检查端口 %PORT% ...
set "PORT=%PORT%"
node -e "const net=require('net');const p=Number(process.env.PORT)||16328;const s=net.createServer();s.once('error',()=>process.exit(1));s.once('listening',()=>{s.close();process.exit(0)});s.listen(p,'127.0.0.1')" >nul 2>&1
if errorlevel 1 goto PORT_BUSY
echo       空闲
goto START

:PORT_BUSY
echo       [错误] 端口 %PORT% 已被占用。请关闭占用程序，或修改 .env 中的 PORT。
pause
exit /b 1

:START
echo [5/5] 启动服务 ...
echo       地址: http://127.0.0.1:%PORT%/
echo       按 Ctrl+C 停止服务
echo.
node server.js
if errorlevel 1 goto START_FAIL
exit /b 0

:START_FAIL
echo.
echo       [错误] 服务启动失败，请查看上方提示。
pause
exit /b 1
