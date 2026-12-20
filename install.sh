#!/usr/bin/env bash
# 星甲娱乐官网 · 一键部署脚本（Linux / macOS）
# 用法：
#   curl -fsSL https://raw.githubusercontent.com/3671656786/xinjiaweb/main/install.sh | sudo bash
#   curl -fsSL ... | sudo bash -s -- /opt/xinjiaweb
# 功能：克隆源码 → 生成 .env → 自动安装依赖 → 启动 → 保留已有数据
set -euo pipefail

REPO_HTTPS="https://github.com/3671656786/xinjiaweb.git"
PLUGIN_HTTPS="https://github.com/3671656786/GF-plugin-xjyl.git"
PROXY_PREFIX="https://gh-proxy.com/"
DIR="${1:-/opt/xinjiaweb}"
BRANCH="main"

log() { echo "[xjyl] $*"; }
fail() { echo "[xjyl] 错误: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1; }

log "目标目录: $DIR"

# 0. 拉取源：先测延迟，再让用户选（代码 + 插件同一来源）
probe_ms() {
  local out code t
  out=$(curl -s -o /dev/null -w '%{http_code} %{time_total}' --connect-timeout 5 --max-time 8 "$1" 2>/dev/null || true)
  code=$(echo "$out" | awk '{print $1}')
  t=$(echo "$out" | awk '{print $2}')
  if [ -z "$code" ] || [ "$code" = "000" ] || [ -z "$t" ]; then echo -1; return; fi
  awk -v t="$t" 'BEGIN{printf "%d", t*1000}'
}
MS_API=$(probe_ms "https://api.github.com")
MS_PROXY=$(probe_ms "https://gh-proxy.com/")
log "延迟检测: GitHub API ${MS_API} ms | gh-proxy.com 代理 ${MS_PROXY} ms"

PULL_MODE="${XJYL_PULL_MODE:-}"
[ "${XJYL_USE_PROXY:-0}" = "1" ] && PULL_MODE=2
if [ -z "$PULL_MODE" ] && [ -r /dev/tty ] && [ -t 1 ]; then
  echo "  请选择拉取方式（代码 + 插件）："
  echo "    1) GitHub API / 直连拉取   延迟 ${MS_API} ms"
  echo "    2) gh-proxy.com 代理加速   延迟 ${MS_PROXY} ms（大陆推荐）"
  echo "    3) SSH 克隆                本地电脑推荐（需已配 SSH key）"
  read -r -p "  选择 [1/2/3，回车自动选最快]: " PULL_MODE < /dev/tty || PULL_MODE=""
fi
if [ -z "$PULL_MODE" ]; then
  # 自动：谁延迟低选谁（-1 表示失败）
  if [ "$MS_API" = "-1" ]; then PULL_MODE=2
  elif [ "$MS_PROXY" = "-1" ]; then PULL_MODE=1
  elif [ "$MS_API" -le "$MS_PROXY" ]; then PULL_MODE=1
  else PULL_MODE=2
  fi
  log "未选择，自动采用最快源: $PULL_MODE"
fi
case "$PULL_MODE" in
  1) CODE_URL="$REPO_HTTPS";   PLUGIN_URL="$PLUGIN_HTTPS";   MODE_NAME="GitHub API 直连" ;;
  3) CODE_URL="git@github.com:3671656786/xinjiaweb.git"; PLUGIN_URL="git@github.com:3671656786/GF-plugin-xjyl.git"; MODE_NAME="SSH" ;;
  *) PULL_MODE=2; CODE_URL="${PROXY_PREFIX}${REPO_HTTPS#https://}"; PLUGIN_URL="${PROXY_PREFIX}${PLUGIN_HTTPS#https://}"; MODE_NAME="gh-proxy.com 代理" ;;
esac
log "拉取方式: $MODE_NAME"

# 1. 克隆或更新源码（保留已有 .env/.cache/sandbox/node_modules）
if [ -d "$DIR/.git" ]; then
  log "检测到已有仓库，执行 git pull（仅源码）"
  # sandbox 不随仓库跟踪（gitignore），缺失时下面会实时拉取最新插件。
  # 这里先清掉旧 sandbox 的本地改动，pull 成功后再重建运行副本。
  if [ -n "$(git -C "$DIR" ls-files sandbox 2>/dev/null | head -1)" ]; then
    log "清理旧版 sandbox 本地改动（运行时副本，稍后重新拉取插件）"
    git -C "$DIR" checkout -- sandbox/ 2>/dev/null || true
    git -C "$DIR" clean -fd sandbox/ 2>/dev/null || true
  fi
  if ! git -C "$DIR" pull --ff-only "$CODE_URL" "$BRANCH"; then
    log "pull 失败，尝试其他源"
    git -C "$DIR" pull --ff-only "$REPO_HTTPS" "$BRANCH" 2>/dev/null       || git -C "$DIR" pull --ff-only "${PROXY_PREFIX}${REPO_HTTPS#https://}" "$BRANCH" 2>/dev/null       || log "pull 失败，保留现有代码继续"
  fi
else
  # 目录存在但非空（如上次失败残留）→ 改名让位，不删除
  if [ -e "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
    OLD="${DIR}.old.$(date +%s)"
    mv "$DIR" "$OLD"
    log "原目录非空，已改名为 $OLD（未删除）"
  fi
  log "克隆源码: $CODE_URL"
  if ! git clone --depth 1 --branch "$BRANCH" "$CODE_URL" "$DIR" 2>/dev/null; then
    log "克隆失败，尝试其他源"
    git clone --depth 1 --branch "$BRANCH" "$REPO_HTTPS" "$DIR" 2>/dev/null       || git clone --depth 1 --branch "$BRANCH" "${PROXY_PREFIX}${REPO_HTTPS#https://}" "$DIR" 2>/dev/null       || fail "克隆失败，请检查网络或仓库地址"
  fi
fi

# 1.5 拉取最新插件作为沙箱运行副本（仓库不再包含插件本体）
if [ ! -f "$DIR/sandbox/index.mjs" ]; then
  log "拉取最新插件到 sandbox（GF-plugin-xjyl，$MODE_NAME）..."
  # 有残留的半成品目录先挪开（不删除）
  if [ -d "$DIR/sandbox" ] && [ -n "$(ls -A "$DIR/sandbox" 2>/dev/null)" ]; then
    mv "$DIR/sandbox" "$DIR/.sandbox-old.$(date +%s)" 2>/dev/null || true
  fi
  if ! git clone --depth 1 "$PLUGIN_URL" "$DIR/sandbox" 2>/dev/null; then
    git clone --depth 1 "$PLUGIN_HTTPS" "$DIR/sandbox" 2>/dev/null \
      || git clone --depth 1 "${PROXY_PREFIX}${PLUGIN_HTTPS#https://}" "$DIR/sandbox" 2>/dev/null \
      || log "警告：插件拉取失败，沙箱暂不可用（服务启动时会再次尝试拉取）"
  fi
  [ -f "$DIR/sandbox/index.mjs" ] && log "插件已就绪: $(node -p "require('$DIR/sandbox/package.json').version" 2>/dev/null || echo unknown)"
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
