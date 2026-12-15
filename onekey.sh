#!/usr/bin/env bash
# 星甲娱乐官网 · 一键启动/管理（Linux）
set -euo pipefail
cd "$(dirname "$0")"

need() { command -v "$1" >/dev/null 2>&1; }
VERSION=$(node -p "require('./package.json').version" 2>/dev/null || echo "unknown")

echo "==== 星甲娱乐官网 v$VERSION ===="
echo " 1) 启动服务"
echo " 2) 停止服务"
echo " 3) 重启服务"
echo " 4) 查看状态"
echo " 5) 检查依赖"
echo " 6) 检查更新"
echo " 7) 立即更新"
echo " 8) 回滚"
echo " 9) 补全缺失文件"
echo " 0) 退出"
printf "请选择: "
read -r choice

case "$choice" in
  1)
    echo "[xjyl] 启动..."
    if need pm2; then pm2 start ecosystem.config.js 2>/dev/null || pm2 restart xinjiaweb; 
    else mkdir -p logs; nohup node server-pm2.js >> logs/start.log 2>&1 & echo "[xjyl] 已后台启动 (PID $!)"; fi
    ;;
  2) need pm2 && pm2 stop xinjiaweb || pkill -f "node .*server" || true ;;
  3) need pm2 && pm2 restart xinjiaweb || { pkill -f "node .*server" || true; mkdir -p logs; nohup node server-pm2.js >> logs/start.log 2>&1 & } ;;
  4) need pm2 && pm2 status || echo "[xjyl] pm2 未安装" ;;
  5) node -e "for(const m of ['express','express-session']){try{require(m);console.log(m+': OK')}catch(e){console.log(m+': 缺失')}}" ;;
  6) node scripts/auto-update.js check ;;
  7) node scripts/auto-update.js pull; echo "是否重启? (y/N)"; read -r a; [ "$a" = "y" ] && { need pm2 && pm2 restart xinjiaweb || true; } ;;
  8) node scripts/auto-update.js rollback ;;
  9) node scripts/auto-update.js fill ;;
  *) exit 0 ;;
esac
