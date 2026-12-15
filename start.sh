#!/usr/bin/env bash
# 星甲娱乐官网 · 一键启动（自动检查依赖并启动）
set -euo pipefail
cd "$(dirname "$0")"

PORT="$(grep -E '^PORT=' .env 2>/dev/null | head -n 1 | cut -d= -f2 || true)"
PORT="${PORT:-16328}"

echo "=== 星甲娱乐官网 · 一键启动 ==="
echo

echo "[1/5] 检查 Node.js ..."
if ! command -v node >/dev/null 2>&1; then
  echo "  [错误] 未找到 Node.js，请先安装 18 或更高版本。"
  exit 1
fi
NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "  [错误] Node.js 版本过低，需要 18 或更高版本。"
  exit 1
fi
echo "  已就绪"

echo "[2/5] 检查依赖 ..."
if ! node -e "require.resolve('express')" >/dev/null 2>&1; then
  echo "  未安装依赖，正在自动安装（仅 express）..."
  npm install --no-audit --no-fund
fi
echo "  已就绪"

echo "[3/5] 检查配置文件 ..."
if [ ! -f .env ]; then
  cp .env.example .env
  echo "  已从 .env.example 创建 .env（PORT / GITHUB_TOKEN 均为可选）"
elif grep -qE '^(SITE_PASSWORD|SESSION_SECRET)=' .env 2>/dev/null; then
  echo "  提示: .env 中的 SITE_PASSWORD / SESSION_SECRET 已废弃（站点公开访问），可手动删除"
fi
echo "  已就绪"

echo "[4/5] 检查端口 $PORT ..."
if ! PORT="$PORT" node -e "const net=require('net');const p=Number(process.env.PORT)||16328;const s=net.createServer();s.once('error',()=>process.exit(1));s.once('listening',()=>{s.close();process.exit(0)});s.listen(p,'127.0.0.1')" >/dev/null 2>&1; then
  echo "  [错误] 端口 $PORT 已被占用。请关闭占用程序，或修改 .env 中的 PORT。"
  exit 1
fi
echo "  空闲"

echo "[5/5] 启动服务 ..."
echo "  地址: http://127.0.0.1:$PORT/"
echo "  按 Ctrl+C 停止服务"
echo
exec node server.js
