#!/usr/bin/env bash
# 星甲娱乐官网 · 一键部署脚本（Linux / macOS）
# 用法：
#   curl -fsSL https://raw.githubusercontent.com/3671656786/xinjiaweb/main/install.sh | sudo bash
#   curl -fsSL ... | sudo bash -s -- /opt/xinjiaweb
# 功能：克隆源码 → 生成 .env → 自动安装依赖 → 启动 → 保留已有数据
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

# 1. 克隆或更新源码（保留已有 .env/.cache/sandbox/node_modules）
if [ -d "$DIR/.git" ]; then
  log "检测到已有仓库，执行 git pull（仅源码）"
  # 旧仓库迁移：sandbox 曾随 git 跟踪，但线上「更新体验插件」会修改它导致 pull 冲突。
  # 新版改为 sandbox-seed（种子随仓库）+ sandbox/（运行时目录，已 gitignore）。
  # 这里先清掉旧 sandbox 的本地改动，pull 成功后再从种子重建运行副本。
  if [ -n "$(git -C "$DIR" ls-files sandbox 2>/dev/null | head -1)" ]; then
    log "清理旧版 sandbox 本地改动（运行时副本，稍后从 sandbox-seed 重建）"
    git -C "$DIR" checkout -- sandbox/ 2>/dev/null || true
    git -C "$DIR" clean -fd sandbox/ 2>/dev/null || true
  fi
  git -C "$DIR" pull --ff-only || log "pull 失败，保留现有代码继续"
else
  # 目录存在但非空（如上次失败残留）→ 改名让位，不删除
  if [ -e "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
    OLD="${DIR}.old.$(date +%s)"
    mv "$DIR" "$OLD"
    log "原目录非空，已改名为 $OLD（未删除）"
  fi
  URL="$REPO"
  if [ "$USE_PROXY" = "1" ]; then URL="${PROXY}${REPO#https://}"; fi
  log "克隆源码: $URL"
  if ! git clone --depth 1 --branch "$BRANCH" "$URL" "$DIR" 2>/dev/null; then
    log "克隆失败，尝试直连源 / gh-proxy 源"
    if ! git clone --depth 1 --branch "$BRANCH" "$REPO" "$DIR" 2>/dev/null; then
      git clone --depth 1 --branch "$BRANCH" "${PROXY}${REPO#https://}" "$DIR" || fail "克隆失败，请检查网络或仓库地址"
    fi
  fi
fi

# 1.5 确保运行时 sandbox 存在（sandbox/ 不随仓库跟踪，由 sandbox-seed 初始化）
if [ ! -f "$DIR/sandbox/index.mjs" ] && [ -d "$DIR/sandbox-seed" ]; then
  mkdir -p "$DIR/sandbox"
  cp -r "$DIR/sandbox-seed/." "$DIR/sandbox/"
  log "已从 sandbox-seed 初始化运行副本 sandbox/"
fi

[ -f "$DIR/server.js" ] || fail "源码不完整（缺 server.js），请检查仓库"
cd "$DIR"

# 2. Node.js 检查与安装（含 npm）
if ! need node || ! need npm; then
  log "未检测到 Node.js/npm，尝试安装 Node 20..."
  if need apt-get; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt-get install -y nodejs
  elif need yum; then
    curl -fsSL https://rpm.nodesource.com/setup_20.x | bash - && yum install -y nodejs
  elif need apk; then
    apk add --no-cache nodejs npm
  else
    fail "无法自动安装 Node.js，请先手动安装 Node 18+（含 npm）"
  fi
fi
NODE_MAJ=$(node -p "process.versions.node.split('.')[0]")
[ "$NODE_MAJ" -ge 18 ] || fail "Node.js 版本过低（需 >=18），当前 $(node -v)"
log "Node.js: $(node -v), npm: $(npm -v)"

# 3. 生成 .env（不覆盖已有；模板缺失时兜底生成，避免 cp 失败中断）
if [ ! -f .env ]; then
  if [ -f .env.example ]; then
    cp .env.example .env
    log "已从 .env.example 生成 .env"
  else
    log "警告：仓库缺少 .env.example，使用内置最小模板生成 .env"
    cat > .env <<EOF
PORT=16328
GITHUB_TOKEN=
XJYL_GH_TOKEN=
TRUST_PROXY=
ADMIN_PASSWORD=
ADMIN_SESSION_SECRET=
XJYL_SAVE_KEY=
EOF
  fi
  SECRET=$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
  if grep -q '^ADMIN_PASSWORD=' .env; then
    sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$SECRET|" .env
  else
    echo "ADMIN_PASSWORD=$SECRET" >> .env
  fi
  # 存档密钥留空则自动填随机值
  if grep -q '^XJYL_SAVE_KEY=$' .env; then
    SKEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
    sed -i "s|^XJYL_SAVE_KEY=.*|XJYL_SAVE_KEY=$SKEY|" .env
  fi
  log "已生成 .env，管理密码: $SECRET （请妥善保存并修改）"
else
  log "保留已有 .env"
fi

# 4. 安装依赖（缺失自动装；优先默认源，失败切国内镜像）
if [ ! -d node_modules/express ] || [ ! -d node_modules/express-session ]; then
  log "安装依赖..."
  if ! npm install --omit=dev; then
    log "默认源失败，切国内镜像..."
    npm install --omit=dev --registry=https://registry.npmmirror.com || fail "依赖安装失败，请检查 npm 源或网络"
  fi
  log "依赖安装完成"
else
  log "依赖已存在，跳过"
fi

mkdir -p logs

# 5. 启动：优先 pm2；启动前检测端口，避免重复启动抢占端口
PORT_NUM=$(grep -E '^PORT=' .env 2>/dev/null | head -1 | cut -d= -f2)
PORT_NUM=${PORT_NUM:-16328}
port_busy() {
  if need ss; then ss -ltn 2>/dev/null | grep -q ":$PORT_NUM ";
  elif need netstat; then netstat -ltn 2>/dev/null | grep -q ":$PORT_NUM ";
  else return 1; fi
}

if port_busy; then
  log "端口 $PORT_NUM 已被占用（可能已有实例运行），跳过本次启动，避免端口冲突"
  log "如需重启：pm2 restart xinjiaweb  或  ./onekey.sh"
elif need pm2; then
  log "检测到 pm2，使用 pm2 启动"
  pm2 start ecosystem.config.js 2>/dev/null || pm2 restart xinjiaweb
else
  log "未检测到 pm2，直接后台启动（可用 ./onekey.sh 管理）"
  nohup node server-pm2.js >> logs/start.log 2>&1 &
  log "已启动，PID: $!"
fi

# 6. 注册系统命令 xinjia（root + Linux）
if [ "$(uname -s)" = "Linux" ] && [ "$(id -u)" = "0" ] && [ -f scripts/register-cli.sh ]; then
  bash scripts/register-cli.sh "$DIR" || log "系统命令注册失败（可稍后 sudo bash scripts/register-cli.sh 手动注册）"
fi

log "部署完成。管理: xinjia status | ./onekey.sh  面板: /panel.html"
