#!/usr/bin/env bash
# 星甲娱乐官网 · 一键部署脚本（Linux / macOS）
# 用法：
#   curl -fsSL https://raw.githubusercontent.com/3671656786/xinjiaweb/main/install.sh | sudo bash
#   curl -fsSL ... | sudo bash -s -- /opt/xinjiaweb
# 功能：克隆源码 → 生成 .env → 安装依赖（含缺失自动下载）→ 可选 pm2 → 保留已有数据
set -euo pipefail

REPO="https://github.com/3671656786/xinjiaweb.git"
PROXY="https://gh-proxy.com/"
DIR="${1:-/opt/xinjiaweb}"
BRANCH="main"
USE_PROXY=0
[ "${XJYL_USE_PROXY:-0}" = "1" ] && USE_PROXY=1

log() { echo "[xjyl] $*"; }
fail() { echo "[xjyl] 错误: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1; }

log "目标目录: $DIR"
mkdir -p "$DIR"

# 1. 克隆或更新源码（保留已有 .env/.cache/sandbox/node_modules）
if [ -d "$DIR/.git" ]; then
  log "检测到已有仓库，执行 git pull（仅源码）"
  git -C "$DIR" pull --ff-only || log "pull 失败，保留现有代码继续"
else
  URL="$REPO"
  if [ "$USE_PROXY" = "1" ]; then URL="${PROXY}${REPO#https://}"; fi
  log "克隆源码: $URL"
  if ! git clone --depth 1 --branch "$BRANCH" "$URL" "$DIR" 2>/dev/null; then
    log "克隆失败，尝试直连源"
    git clone --depth 1 --branch "$BRANCH" "$REPO" "$DIR" || fail "克隆失败，请检查网络或仓库地址"
  fi
fi

cd "$DIR"

# 2. Node.js 检查与安装
if ! need node; then
  log "未检测到 Node.js，尝试安装..."
  if need apt-get; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt-get install -y nodejs
  elif need yum; then
    curl -fsSL https://rpm.nodesource.com/setup_20.x | bash - && yum install -y nodejs
  else
    fail "无法自动安装 Node.js，请先手动安装 Node 18+"
  fi
fi
NODE_MAJ=$(node -p "process.versions.node.split('.')[0]")
[ "$NODE_MAJ" -ge 18 ] || fail "Node.js 版本过低（需 >=18），当前 $(node -v)"
log "Node.js: $(node -v)"

# 3. 生成 .env（不覆盖已有）
if [ ! -f .env ]; then
  cp .env.example .env
  SECRET=$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
  echo "ADMIN_PASSWORD=$SECRET" >> .env
  log "已生成 .env，管理密码: $SECRET （请妥善保存并修改）"
else
  log "保留已有 .env"
fi

# 4. 安装依赖（缺失自动装）
if [ ! -d node_modules/express ] || [ ! -d node_modules/express-session ]; then
  log "安装依赖..."
  npm install --omit=dev || npm install --omit=dev --registry=https://registry.npmmirror.com || fail "依赖安装失败"
else
  log "依赖已存在，跳过"
fi

# 5. pm2（可选）
if need pm2; then
  log "检测到 pm2，使用 pm2 启动"
  pm2 start ecosystem.config.js || pm2 restart xinjiaweb
else
  log "未检测到 pm2，直接启动（可用 onekey.sh 管理）"
  nohup node server-pm2.js >> logs/start.log 2>&1 &
fi

log "部署完成。查看: ./onekey.sh  管理面板: /panel.html"
