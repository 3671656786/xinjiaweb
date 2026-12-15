## v1.0.5
- 修复滚动/代理下载/管理入口，Linux命令 Xinjia 与连续历史发布

## v1.0.5
- 修复在线体验页长消息无法滚动：固定视口高度，滚动交给消息区容器。
- 修复代理下载：放行 GitHub Release 资产域名，支持多次重定向（实测下载 28MB zip 成功）。
- 修复管理面板入口：首页导航与页脚均可进入；登录提示明确密码来源。
- Linux 部署脚本增强：注册 `xinjia` 系统命令（start/stop/status/update/check/logs），实时检查更新；启动前检测端口避免冲突。
- 发布流程改为连续历史（非强推），线上 `git pull` 可正常快进。

## v1.0.4
- 修复部署端口冲突与非快进推送，改用连续历史

## v1.0.3
- 修复一键部署：发布包含 .env.example，增强依赖自动安装

## v1.0.2
- 文档脱敏，移除PHP改用Node内置下载代理，发布带Release

## v1.0.2
- 文档脱敏：移除公开仓库中的域名与本机端口信息。
- 移除 PHP 依赖：下载代理改为 Node.js 内置路由 `/api/download`（域名白名单 + 仅 HTTPS），不再需要 PHP-FPM。
- 发布流程新增 GitHub Release（带公告正文，不上传代码压缩包）。

## v1.0.1
- 清理开发过程文档，仅保留运行所需源码；自动更新单版本备份支持回退

# 更新公告

## v1.0.0
- 官网源码迁移至仓库 `3671656786/xinjiaweb`，采用 Apache-2.0 协议（仓库现有 LICENSE）。
- 新增源码自动更新：只覆盖代码白名单，绝不覆盖 `.env` / `.cache` / `sandbox` / `node_modules` 等数据；支持 gh-proxy.com 代理源与一键回滚。
- 新增管理面板 `/panel.html`：密码取自 `.env` 的 `ADMIN_PASSWORD`；会话独立持久化到 `db/sessions.json`。
- 管理面板新增：访客真实 IP 统计（兼容 Nginx 反代）、服务器实时文件数据总大小、源码检查/更新/回滚、插件版本（GitHub Releases）拉取。
- 下载区新增 gh-proxy.com 代理下载入口；PHP 8.3 可选下载代理 `proxy.php`。
- 新增一键部署脚本（install.sh / install.bat）、一键管理（onekey.sh / onekey.bat）、PM2 配置（ecosystem.config.js）。
- 版本号规则：*.*.*，满 10 进 1。
