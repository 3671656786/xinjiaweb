# 星甲娱乐插件官网（xinjiaweb）

星甲娱乐 QQ 官方机器人娱乐插件的官方站点。**Node.js 后端 + 原生前端**，内置下载代理，支持源码在线更新、管理面板、双端一键部署。

- 对外域名：`your-domain.example`（Nginx 反向代理 → 本机 `127.0.0.1:<PORT>`）
- 协议：Apache-2.0（见仓库 LICENSE）
- 源码仓库：`https://github.com/3671656786/xinjiaweb.git`

## 快速开始

```bash
# Linux 一行部署
curl -fsSL https://raw.githubusercontent.com/3671656786/xinjiaweb/main/install.sh | sudo bash

# Windows：双击 install.bat
# 然后启动：onekey.sh / onekey.bat
```

手动：`npm install --omit=dev` → `cp .env.example .env`（设置 ADMIN_PASSWORD）→ `node server-pm2.js`

访问：
- 官网 `/`、独立体验 `/play.html`、数据控制台 `/console.html`
- 管理面板 `/panel.html`（密码为 `.env` 的 `ADMIN_PASSWORD`）

## 页面

| 路径 | 说明 |
|---|---|
| `/` | 官网首页（功能 / 使用 / 下载 / 公告 / FAQ） |
| `/play.html` | 独立在线体验（类 QQ 群多对话，最多 10 个） |
| `/console.html` | 个人数据控制台（按设备码隔离） |
| `/panel.html` | 管理面板（登录、真实 IP 统计、文件总大小、更新、插件版本） |
| `/api/download` | Node 内置下载代理（域名白名单） |

## 管理面板功能

- **真实 IP 统计**：兼容 Nginx 反代（`X-Forwarded-For` / `X-Real-IP`），独立会话库 `db/sessions.json` 持久化登录态
- **服务器文件总大小**：实时扫描 public/.cache/sandbox/node_modules 等目录，按目录列出大小与文件数
- **源码自动更新**：从 GitHub 拉取源码，白名单覆盖代码、黑名单保护 `.env`/`.cache`/`sandbox`/`node_modules`（`sandbox-seed` 为运行副本种子，随版本更新）；支持 gh-proxy.com 代理源、检查/更新/补全/回滚（仅保留上一版本可回退）
- **插件版本**：拉取 `GF-plugin-xjyl` 的最新 GitHub Release 与公告

## 配置（.env）

见 `.env.example`。关键项：`PORT`（默认 16328（示例端口，请按实际配置））、`ADMIN_PASSWORD`（管理面板固定密码）、`GITHUB_TOKEN`、`XJYL_SAVE_KEY`（存档加密）、`TRUST_PROXY`（Nginx 在另一台机器时设 1）。

## 发布（只推源码 + 公告，不打 zip）

```bash
node scripts/publish.js "本次更新说明"
```

自动按 `*.*.*` 满 10 进 1 升版本、写 CHANGELOG.md、推送源码到 xinjiaweb 仓库 main 分支。令牌读取 `GITHUB_TOKEN` 或 `.workbuddy/tools/web.github-token`。

## PM2

```bash
pm2 start ecosystem.config.js
pm2 logs xinjiaweb
```

## 安全

- 服务只监听 127.0.0.1，公网访问由 Nginx 反向代理（见 `nginx-sites-example.conf`）
- 管理 API 全部 session 鉴权；会话独立持久化，不随重启丢失
- 存档导出用服务端 AES-256-GCM 加密，用户篡改文件导入时被拒绝
- 更新脚本只覆盖白名单代码，绝不覆盖数据文件与重要配置
