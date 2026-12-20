# 星甲娱乐插件官网 · 部署与内网穿透指南

> 目标：在本机启动一个**只监听 127.0.0.1:<PORT>** 的 Node.js 服务，**公开访问、无需密码**；对外访问全部由内网穿透工具发布。版本号与更新公告实时来自公开 GitHub Releases。
>
> 下文命令以 Git Bash / POSIX shell 为例；Windows PowerShell 等价命令见文末备注。

---

## 1. 前提

- Node.js **18+**（推荐 20 / 22），npm 可用
- 已具备 `cloudflared`、`ngrok` 或 `frpc` 之一（三选一）
- 当前目录：`.workbuddy/official-site/`（本文所有命令均在此执行）

```bash
cd /e/kakake-0.6.10/.workbuddy/official-site
node -v
```

---

## 2. 快速部署（四步）

> **一键启动（推荐）**：Windows 双击 `start.bat`；Git Bash / Linux / macOS 运行 `bash start.sh`。脚本会自动检查 Node.js（≥18）、自动安装缺失的 `express`、补齐 `.env`、检查端口占用并启动服务。下面四步是等价的手动流程，适合自定义配置或排障。
>
> ⚠️ `start.bat` 采用 **GBK / ANSI 编码**（Windows cmd 默认代码页），且没有 `chcp` 切换。若用编辑器修改，请仍以 ANSI / GBK 保存；一旦存成 UTF-8，cmd 会把中文按 GBK 拆成命令残片，脚本会报「不是内部或外部命令」而启动失败。

### 步骤 1：安装依赖

依赖仅 `express`，版本精确锁定，`package-lock.json` 锁定传递依赖。

```bash
npm install
```

### 步骤 2：可选配置 `.env`

```bash
cp .env.example .env
```

| 变量 | 是否必填 | 说明 |
|---|---|---|
| `PORT` | 否，默认 `16328` | 服务端口。**监听地址固定 `127.0.0.1`，不受此项影响** |
| `GITHUB_TOKEN` | 否 | 仅用于提高 GitHub Releases API 额度。留空时自动读取 `.workbuddy/tools/.github-token`；两者都无则使用未认证 API（60 次/小时，配合 5 分钟缓存足够） |

> 站点现在**公开访问**，不再需要 `SITE_PASSWORD` / `SESSION_SECRET`。页面与接口响应中不含任何凭据，令牌只在服务端内存里使用，不进页面、不进响应、不进日志。

### 步骤 3：启动服务

```bash
node server.js
```

成功时终端只输出一行固定事件日志（时间戳 + `started`），不打印监听地址、内网 IP 或任何敏感值。另开终端继续验证，停止用 `Ctrl + C`。

### 步骤 4：确认只绑定回环地址

```bash
# Linux / Git Bash
netstat -ano | grep 16328 | grep LISTEN
# Windows PowerShell
# Get-NetTCPConnection -LocalPort 16328 -State Listen | Select LocalAddress,LocalPort
```

期望 `LocalAddress` 为 `127.0.0.1`。**绝不能出现 `0.0.0.0` 或 `::`。**

---

## 3. 本地 curl 验证

### 3.1 公开访问且不含敏感信息

```bash
# 首页应直接 200（无需登录）
curl -s -o /dev/null -w "home = %{http_code}\n" http://127.0.0.1:<PORT>/

# 六大板块齐全
curl -s http://127.0.0.1:<PORT>/ | grep -o 'id="\(home\|features\|usage\|download\|faq\|contact\)"' | sort -u

# 页面源码中不应出现敏感串（应无输出）
curl -s http://127.0.0.1:<PORT>/ | grep -iE 'token|appid|appsecret|openid|192\.168\.|10\.[0-9]+\.|E:\\\\|C:\\Users|GITHUB_TOKEN|/home/' || echo "PASS: 未发现敏感信息"
```

浏览器打开 `http://127.0.0.1:<PORT>/`，应能直接浏览六个板块；用手机或 DevTools 设备模拟检查窄屏布局。

### 3.2 版本号与更新公告实时同步

```bash
curl -s http://127.0.0.1:<PORT>/api/latest
```

期望返回 JSON，含 `version`（如 `3.3.23`）、`tag`、`title`、`body`（最新公告正文）、`publishedAt`、`url`。

- 服务端缓存 **60 秒**：后台定时器每 60 秒刷新一次并写入 `.cache/latest.json`，所有访客请求只读缓存，不单独打 GitHub API。进程重启先读盘，避免重复消耗请求额度。响应头 `X-Cache-Age` 显示缓存已存在秒数。
- 拉取失败且有旧缓存时返回旧数据（后台日志 `release_stale_cache`）；完全没有缓存时返回 503，前端静默保留 HTML 中的兜底版本号与 GitHub 链接。
- 页面加载时由 `assets/js/main.js` 拉取该接口，自动替换所有版本号并渲染「下载获取 → 最新版本更新」的公告正文。

### 3.3 安全响应头与路径防护

```bash
curl -sI http://127.0.0.1:<PORT>/ | grep -iE 'content-security-policy|x-content-type-options|x-frame-options|referrer-policy|cache-control|x-powered-by'

for p in "/../server.js" "/%2e%2e/.env" "/.env" "/package.json" "/node_modules/express/package.json" "/admin"; do
  curl -s --path-as-is -o /dev/null -w "$p -> %{http_code}\n" "http://127.0.0.1:<PORT>$p"
done
```

期望：安全头齐全、无 `X-Powered-By`、上述路径全部 `404`。

---

## 4. 内网穿透（对外发布）

三种方案**统一指向 `http://127.0.0.1:<PORT>`**。不要改服务端监听地址，也不要在防火墙直接放行 16328。

### 4.1 cloudflared（推荐：默认 HTTPS）

临时随机域名：

```bash
cloudflared tunnel --url http://127.0.0.1:<PORT>
```

输出形如 `https://<随机名>.trycloudflare.com` 即为站点入口。

固定域名用命名隧道，配置 `config.yml`：

```yaml
tunnel: <你的隧道 UUID>
credentials-file: <你的凭据文件>
ingress:
  - hostname: site.example.com
    service: http://127.0.0.1:<PORT>
  - service: http_status:404
```

`cloudflared tunnel run <隧道名>`，并把域名 CNAME 到 `<隧道 UUID>.cfargotunnel.com`。

### 4.2 ngrok（HTTPS）

```bash
ngrok http http://127.0.0.1:<PORT>
```

取 `Forwarding https://xxxx.ngrok-free.app -> http://127.0.0.1:<PORT>` 中的 HTTPS 地址。有账号可固定域名：

```bash
ngrok http 127.0.0.1:<PORT> --domain=site.example.com
```

### 4.3 frp（自建，HTTPS 在 frps 侧或前置反代终结）

`frpc.toml`（frp v2）：

```toml
serverAddr = "your.frps.host"
serverPort = 7000
auth.token = "替换为你的 frp 凭据"

[[proxies]]
name = "xingjia-site"
type = "http"
localIP = "127.0.0.1"
localPort = 16328
customDomains = ["site.example.com"]
```

启动：`frpc -c frpc.toml`

HTTPS 二选一：frps 配置 `vhostHTTPSPort = 443` 并为域名放证书；或用 Nginx / Caddy 终结 TLS 后反代到 frp 的 HTTP 端口。

---

## 4.5 在线体验沙箱与公告

- 沙箱插件副本在 `sandbox/`（运行时目录，不随 git 跟踪，已 gitignore）；仓库不再包含插件本体，首次启动或 sandbox 缺失时 install.sh/server.js 会实时拉取 `https://github.com/3671656786/GF-plugin-xjyl` 最新代码。
- 更新副本：可用管理面板「更新体验插件（含 rc）」（`scripts/update-plugin.js`），或手动从 `plugins/GF-plugin-xjyl/` 复制 `index.mjs` / `package.json` / `plugin.json` / `lib/` / `data/`（不要复制玩家数据）。
- 更新副本后重启服务，页面「在线体验」区会显示新版本号；历史公告从 `sandbox/lib/content/changelog/` 读取。
- 体验用户固定为插件出厂最高权限 openid，拥有最高权限；「在线更新 / 令牌 / 重载 / 诊断修复」类指令已被服务端拦截。
- 体验状态只存浏览器 `localStorage`（key `xjyl_play_state_v1`），24 小时过期自动重置；服务端每次请求用临时目录，用完即删，不持久化任何玩家数据。
- 相关接口：`/api/play/info`、`POST /api/play`、`/api/changelog`。
- 服务器存档（可选）：按设备码保留 48 小时、每设备 1MB 上限；`GET /api/play/save?deviceId=` 下载、`POST /api/play/save` 上传、`DELETE /api/play/save?deviceId=&scope=all|coins|bag|stocks|chat` 删除；超期且无聊天记录由定时器（每 10 分钟）自动清理。存档在 `.cache/play-saves/`，不入库。
- 授权编号：`sandbox/LICENSE` 为唯一数据源，`GET /api/licenses` 与 `GET /api/licenses/verify?code=` 提供清单与校验。管理员更新授权时只需改 LICENSE 并重启服务，官网展示与校验自动同步。
- 在线体验支持「放大游玩」，按 Esc 或再点按钮还原。

---

## 5. 上线前检查清单

- [ ] `npm install` 成功，`package-lock.json` 保留；`.env` 不含任何明文凭据
- [ ] `netstat` 确认只监听 `127.0.0.1:<PORT>`，无 `0.0.0.0`
- [ ] 未登录可直接打开首页，六大板块与手机端布局正常
- [ ] 页面源码、接口响应中搜不到 Token / AppID / Secret / openid / 内网 IP / 服务器路径
- [ ] `/api/latest` 返回与 GitHub Releases 一致的最新版本号和公告正文
- [ ] 安全头齐全（CSP / nosniff / DENY / no-referrer），无 `X-Powered-By`
- [ ] 路径穿越与 `.env`、`package.json`、`node_modules` 等探测均返回 404
- [ ] 穿透地址使用 HTTPS；防火墙 / 安全组未直接放行 16328
- [ ] 无第三方统计或追踪脚本；错误页为通用文案

---

## 6. 故障排查

| 现象 | 原因 | 处理 |
|---|---|---|
| 版本号显示的是 3.3.23 但 GitHub 已更新 | 服务端 5 分钟缓存 | 等待 5 分钟或重启服务；刷新页面 |
| 公告区只显示 GitHub 链接 | `/api/latest` 拉取失败，前端静默降级 | 看服务端日志 `release_fetch_failed`；确认可访问 `api.github.com`；配 `GITHUB_TOKEN` |
| 启动即退出，提示"端口配置无效" | `.env` 中 `PORT` 格式错误 | 只填数字，如 `16328` |
| 启动即退出，提示"端口不可用或服务启动失败" | 16328 被占用 | 修改 `PORT`，或结束占用进程 |
| 页面能打开但样式丢失 | CSP 拦截了外部/内联样式 | 确认前端仍是 `assets/css/style.css`，未引入 CDN 或内联 `style` 标签 |
| 浏览器控制台出现 `/api/latest` 报错 | 接口被限流或网络异常 | 全站限流为 300 次/分钟，刷新即可；页面会自动降级 |
| 访问某些路径返回 404 | 命中穿越 / 敏感路径防护 | 属预期；确认是正常路径（如 `favicon.svg`）后再反馈 |
| 日志出现 `rate_limited` | 正常防护事件 | 检查是否有异常来源或误配的健康检查 |

**Windows PowerShell 备注**：`cp` 用 `Copy-Item`；`curl` 是 `Invoke-WebRequest` 的别名，建议用 `curl.exe`；`grep` 用 `Select-String`。端口检查用 `Get-NetTCPConnection -LocalPort 16328 -State Listen`。
