#!/usr/bin/env bash
# scripts/register-cli.sh —— 注册系统命令 xinjia（仅 Linux root）
# 用法：sudo bash scripts/register-cli.sh [安装目录]
# 注册后任意目录执行：xinjia start|stop|restart|status|update|check|logs
set -euo pipefail

DIR="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
BIN="/usr/local/bin/xinjia"

if [ "$(uname -s)" != "Linux" ]; then echo "仅 Linux 支持系统命令注册"; exit 0; fi
if [ "$(id -u)" != "0" ]; then echo "需要 root 权限：sudo bash $0 $DIR"; exit 1; fi

cat > "$BIN" <<EOF
#!/usr/bin/env bash
# 星甲娱乐官网运维命令
SITE="$DIR"
case "\${1:-}" in
  start)   cd "\$SITE" && node scripts/control.js start ;;
  stop)    cd "\$SITE" && node scripts/control.js stop ;;
  restart) cd "\$SITE" && node scripts/control.js restart ;;
  status)  cd "\$SITE" && node scripts/control.js status ;;
  update)  cd "\$SITE" && node scripts/control.js update ;;
  check)   cd "\$SITE" && node scripts/control.js check ;;
  logs)    cd "\$SITE" && node scripts/control.js logs ;;
  *)       cd "\$SITE" && node scripts/control.js help ;;
esac
EOF
chmod +x "$BIN"
echo "[xjyl] 已注册系统命令：$BIN"
echo "[xjyl] 用法：xinjia start|stop|restart|status|update|check|logs"
