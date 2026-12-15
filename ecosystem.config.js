// ecosystem.config.js —— PM2 配置（Windows / Linux 通用）
// 用法：pm2 start ecosystem.config.js / pm2 restart xinjiaweb / pm2 logs xinjiaweb
// 日志目录可用环境变量 PM2_LOG_DIR 覆盖；路径全部用 path.join，双端兼容。
'use strict';
const path = require('path');
const fs = require('fs');

(function loadEnv() {
  if (process.env.PM2_LOG_DIR) return;
  try {
    for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*PM2_LOG_DIR\s*=\s*(.*?)\s*$/);
      if (m) { process.env.PM2_LOG_DIR = m[1].replace(/^["']|["']$/g, ''); break; }
    }
  } catch (_) {}
})();

const LOG_DIR = process.env.PM2_LOG_DIR ? path.resolve(process.env.PM2_LOG_DIR) : path.join(__dirname, 'logs');
try { fs.mkdirSync(LOG_DIR, { recursive: true }); } catch (_) {}

module.exports = {
  apps: [{
    name: 'xinjiaweb',
    script: path.join(__dirname, 'server-pm2.js'),
    cwd: __dirname,
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    watch: false,
    max_memory_restart: '512M',
    restart_delay: 2000,
    env: { NODE_ENV: 'production', TZ: 'Asia/Shanghai' },
    error_file: path.join(LOG_DIR, 'pm2-error.log'),
    out_file: path.join(LOG_DIR, 'pm2-out.log'),
    merge_logs: true,
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z'
  }]
};
