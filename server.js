'use strict';

/* ============================================================
   星甲娱乐插件官网 · 本地 Node.js 服务
   ------------------------------------------------------------
   · 只监听 127.0.0.1，禁止绑定 0.0.0.0；对外一律由内网穿透发布
   · 官网公开访问，不需要密码；页面本身不含任何敏感信息
   · /api/latest 每 60 秒刷新一次并落盘缓存，所有访客共享同一份结果
   · /api/changelog 查看历史公告；/api/play 在线体验沙箱（状态存浏览器）
   · 手写等价 helmet 安全头、全站限流、路径防护、通用错误页
   · 依赖仅 express，静态目录严格限定为 public/
   ============================================================ */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const express = require('express');

/* ------------------------------------------------------------
   0. 极简 .env 读取（零依赖；进程已有环境变量优先）
   ------------------------------------------------------------ */
function loadEnvFile(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return;
    process.stderr.write('[启动失败] 配置文件无法读取\n');
    process.exit(1);
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.charAt(0) === '#') continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (Object.prototype.hasOwnProperty.call(process.env, key)) continue;
    let val = line.slice(eq + 1).trim();
    if ((val.charAt(0) === '"' && val.charAt(val.length - 1) === '"') ||
        (val.charAt(0) === "'" && val.charAt(val.length - 1) === "'")) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadEnvFile(path.join(__dirname, '.env'));

function fatal(message) {
  process.stderr.write('[启动失败] ' + message + '\n');
  process.exit(1);
}

/* ------------------------------------------------------------
   1. 启动配置：只校验端口；站点不再需要访问密码
   ------------------------------------------------------------ */
const HOST = '127.0.0.1'; // 硬编码：禁止 0.0.0.0 / ::
const PORT_RAW = process.env.PORT || '16328';
if (!/^\d{2,5}$/.test(PORT_RAW)) fatal('端口配置无效');
const PORT = Number(PORT_RAW);
if (PORT < 1 || PORT > 65535) fatal('端口配置无效');

/* ------------------------------------------------------------
   2. 日志：固定事件名 + IP 脱敏；不记录凭据 / 路径 / 环境变量
   ------------------------------------------------------------ */
function maskIp(ip) {
  if (typeof ip !== 'string') return 'unknown';
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) {
    const p = ip.split('.');
    return p[0] + '.' + p[1] + '.*.*';
  }
  if (ip.indexOf(':') !== -1) {
    const p = ip.split(':').filter(Boolean);
    return (p[0] || '?') + ':' + (p[1] || '?') + '::*';
  }
  return 'unknown';
}

function logEvent(event, ip) {
  process.stdout.write(new Date().toISOString() + ' ' + event + (ip ? ' ip=' + maskIp(ip) : '') + '\n');
}

function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string') {
    const first = xff.split(',')[0].trim();
    if (/^[0-9a-fA-F.:]{1,64}$/.test(first)) return first;
  }
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && /^[0-9a-fA-F.:]{1,64}$/.test(cf.trim())) return cf.trim();
  const addr = req.socket && req.socket.remoteAddress;
  return typeof addr === 'string' ? addr : 'unknown';
}

/* ------------------------------------------------------------
   3. 全站限流（内存态；重启清零）
   ------------------------------------------------------------ */
const rateMap = new Map();

function rateHit(bucket, key, limit, windowMs) {
  const now = Date.now();
  const k = bucket + '|' + key;
  let rec = rateMap.get(k);
  if (!rec || now - rec.start >= windowMs) {
    rec = { start: now, count: 1 };
    rateMap.set(k, rec);
    return true;
  }
  rec.count += 1;
  return rec.count <= limit;
}

setInterval(function () {
  const now = Date.now();
  for (const [k, rec] of rateMap) {
    if (now - rec.start >= 30 * 60 * 1000) rateMap.delete(k);
  }
}, 60 * 1000).unref();

/* ------------------------------------------------------------
   4. 公开 Releases 同步：60 秒刷新一次，结果落盘，所有访客共享
   ------------------------------------------------------------
   设计要点（省请求）：
   · 只有一个定时器去打 GitHub，用户请求永远只读内存/磁盘缓存
   · 缓存写入 .cache/latest.json（在站点目录内、public/ 之外，静态服务访问不到）
   · 进程重启先读盘，避免重启就消耗一次请求
   · 刷新失败保留旧缓存，不外泄凭据
   ------------------------------------------------------------ */
const RELEASE_API = 'https://api.github.com/repos/3671656786/GF-plugin-xjyl/releases/latest';
const CACHE_MS = 60 * 1000;
const CACHE_DIR = path.join(__dirname, '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'latest.json');
let releaseCache = { at: 0, data: null };
let refreshing = null; // 防并发刷新

function githubToken() {
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim()) {
    return process.env.GITHUB_TOKEN.trim();
  }
  try {
    // 工具区凭据，不入库、不进响应、不进日志
    return fs.readFileSync(path.join(__dirname, '..', 'tools', '.github-token'), 'utf8').trim();
  } catch (_) {
    return '';
  }
}
const GH_TOKEN = githubToken();

function loadCacheFromDisk() {
  try {
    const o = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    if (o && o.data && typeof o.data.version === 'string') {
      releaseCache = { at: Number(o.at) || 0, data: o.data };
      return true;
    }
  } catch (_) { /* 无缓存或损坏，稍后拉取 */ }
  return false;
}

function saveCacheToDisk() {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(releaseCache));
  } catch (_) { /* 落盘失败不影响内存缓存 */ }
}

async function fetchLatestRelease() {
  const headers = {
    'User-Agent': 'xjyl-official-site',
    'Accept': 'application/vnd.github+json'
  };
  if (GH_TOKEN) headers.Authorization = 'Bearer ' + GH_TOKEN;

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 8000);
  try {
    const resp = await fetch(RELEASE_API, { headers: headers, signal: controller.signal });
    if (!resp.ok) return null;
    const raw = await resp.json();
    if (!raw || typeof raw.tag_name !== 'string') return null;
    return {
      version: raw.tag_name.replace(/^v/i, ''),
      tag: raw.tag_name,
      title: typeof raw.name === 'string' ? raw.name : '',
      body: typeof raw.body === 'string' ? raw.body : '',
      publishedAt: typeof raw.published_at === 'string' ? raw.published_at : '',
      url: typeof raw.html_url === 'string' ? raw.html_url : '',
      // 区分数据包（*-data-*.zip）与代码包（GF-plugin-xjyl-*.zip），供官网分别下载
      downloadUrl: (function () {
        var assets = Array.isArray(raw.assets) ? raw.assets : [];
        var code = assets.find(function (a) { return /\.zip$/i.test(a.name || '') && !/data/i.test(a.name); });
        var zip = code || assets.find(function (a) { return /\.zip$/i.test(a.name || ''); }) ||
                  assets.find(function (a) { return /\.json$/i.test(a.name || ''); });
        return zip && zip.browser_download_url ? zip.browser_download_url : '';
      })(),
      downloadDataUrl: (function () {
        var assets = Array.isArray(raw.assets) ? raw.assets : [];
        var a = assets.find(function (x) { return /data.*\.zip$/i.test(x.name || ''); });
        return a && a.browser_download_url ? a.browser_download_url : '';
      })(),
      downloadCodeUrl: (function () {
        var assets = Array.isArray(raw.assets) ? raw.assets : [];
        var a = assets.find(function (x) { return /\.zip$/i.test(x.name || '') && !/data/i.test(x.name); });
        return a && a.browser_download_url ? a.browser_download_url : '';
      })()
    };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function refreshRelease(force) {
  if (refreshing) return refreshing;
  if (!force && releaseCache.data && Date.now() - releaseCache.at < CACHE_MS) return;
  refreshing = (async function () {
    const fresh = await fetchLatestRelease();
    if (fresh) {
      releaseCache = { at: Date.now(), data: fresh };
      saveCacheToDisk();
      logEvent('release_refreshed');
    } else {
      logEvent(releaseCache.data ? 'release_stale_cache' : 'release_fetch_failed');
    }
  })();
  try { await refreshing; } finally { refreshing = null; }
}

/* ------------------------------------------------------------
   5. 通用页面与错误响应（无内联脚本 / 内联样式，适配严格 CSP）
   ------------------------------------------------------------ */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, function (ch) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
  });
}

function sendError(res, status, title, message) {
  res.status(status).type('html').send(
    '<!DOCTYPE html>\n<html lang="zh-CN"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + escapeHtml(title) + '</title>' +
    '<link rel="stylesheet" href="/assets/css/error.css"></head><body><main class="err">' +
    '<h1>' + escapeHtml(title) + '</h1><p>' + escapeHtml(message) + '</p>' +
    '<p><a href="/">返回首页</a></p></main></body></html>\n'
  );
}

/* ------------------------------------------------------------
   6. Express 应用
   ------------------------------------------------------------ */
const app = express();
app.disable('x-powered-by');

// 6.0d Nginx 反代：信任本机/内网代理转发头，获取真实用户 IP
app.set('trust proxy', function (peer) {
  if (!peer) return false;
  if (peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1') return true;
  if (/^10\./.test(peer) || /^192\.168\./.test(peer)) return true;
  const m = /^172\.(\d+)\./.exec(peer);
  if (m && +m[1] >= 16 && +m[1] <= 31) return true;
  return String(process.env.TRUST_PROXY || '') === '1';
});

// 6.0e 管理面板会话（密码来自 .env；会话独立持久化到 db/sessions.json）
const session = require('express-session');
const JsonSessionStore = require('./db/session-store');
app.use(session({
  store: new JsonSessionStore({ file: path.join(__dirname, 'db', 'sessions.json') }),
  name: 'xjyl_admin',
  secret: (() => {
    const s = process.env.ADMIN_SESSION_SECRET || process.env.XJYL_SAVE_KEY || process.env.ADMIN_PASSWORD || '';
    return s && s.length >= 16 ? s : 'xjyl-site-session-fallback-change-me';
  })(),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 24 * 60 * 60 * 1000, secure: false }
}));

// 6.0f 登录 / 登出 / 当前状态（密码固定存 .env）
app.post('/api/admin/login', express.json({ limit: '4kb' }), function (req, res) {
  const pwd = String((req.body && req.body.password) || '');
  const expected = process.env.ADMIN_PASSWORD || '';
  if (!expected) return res.status(500).json({ success: false, message: '管理员密码未配置（请在 .env 设置 ADMIN_PASSWORD）' });
  if (pwd !== expected) return res.status(401).json({ success: false, message: '密码错误' });
  req.session.isAdmin = true;
  res.json({ success: true, message: '登录成功' });
});
app.post('/api/admin/logout', function (req, res) {
  req.session.destroy(function () { res.json({ success: true }); });
});
app.get('/api/admin/me', function (req, res) {
  res.json({ success: true, isAdmin: !!(req.session && req.session.isAdmin) });
});

// 6.0g 管理面板 API（统计 / 大小 / 更新 / 插件版本）
// 关键：管理 POST 接口依赖 req.body，必须在挂载路由前解析 JSON
app.use('/api/admin', express.json({ limit: '2mb' }));
const adminRoutes = require('./routes/admin');
app.use(adminRoutes);

// 6.1 安全响应头（手写等价 helmet 关键项）
app.use(function (req, res, next) {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'"
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// 6.2 全站限流（每 IP 每分钟 300 次）
app.use(function (req, res, next) {
  const ip = clientIp(req);
  if (!rateHit('all', ip, 300, 60 * 1000)) {
    logEvent('rate_limited', ip);
    return sendError(res, 429, '请求过于频繁', '请求过于频繁，请稍后再试。');
  }
  next();
});

// 6.3 路径穿越 / 敏感路径探测：统一 404，不区分是否存在
app.use(function (req, res, next) {
  let target = req.originalUrl || req.url || '';
  for (let i = 0; i < 3; i++) {
    try { target = decodeURIComponent(target); } catch (_) { break; }
  }
  const lower = target.toLowerCase();
  const pathname = lower.split('?')[0];
  // /api/admin/* 为已鉴权的管理接口，放行（其余 admin 路径仍拦截）
  const isAdminApi = pathname.indexOf('/api/admin/') === 0;
  const suspicious =
    lower.indexOf('..') !== -1 ||
    lower.indexOf('%2e') !== -1 ||
    (!isAdminApi && /(?:\/|^)(?:\.env|\.git|node_modules|package(?:-lock)?\.json|server\.js|readme\.md|deploy\.md|\.npmrc)(?:$|\/|\?)/.test(pathname)) ||
    (!isAdminApi && /(?:\/|^)(?:admin|wp-admin|phpmyadmin|actuator|\.aws|\.ssh)(?:$|\/|\?)/.test(pathname)) ||
    (!isAdminApi && /\.(?:log|bak|zip|rar|sql|pem|key|toml)$/.test(pathname));
  if (suspicious) {
    logEvent('blocked_path', clientIp(req));
    return sendError(res, 404, '页面不存在', '页面不存在。');
  }
  next();
});

// 6.4 版本信息：只读缓存；缓存由后台定时器每 60 秒刷新一次
app.get('/api/latest', function (req, res) {
  if (!releaseCache.data) {
    return res.status(503).type('json').send(JSON.stringify({ error: '暂时无法获取版本信息' }));
  }
  res.setHeader('X-Cache-Age', String(Math.max(0, Math.floor((Date.now() - releaseCache.at) / 1000))));
  res.type('json').send(JSON.stringify(releaseCache.data));
});

// 6.4b 在线体验 / 历史公告 / 授权备案（ESM 模块，CommonJS 内动态 import）
let sandbox = null;
let saveStore = null;
let saveCrypto = null;
import(pathToFileURL(path.join(__dirname, 'save-crypto.mjs')).href)
  .then(function (m) { saveCrypto = m; logEvent('savecrypto_ready'); })
  .catch(function () { logEvent('savecrypto_unavailable'); });
const PLUGIN_SOURCE = path.join(__dirname, '..', '..', 'plugins', 'GF-plugin-xjyl');
const SANDBOX_DIR = path.join(__dirname, 'sandbox');
// 仓库不再包含插件本体：sandbox 缺失时实时拉取最新插件仓库（直连失败回退 gh-proxy）
const PLUGIN_REPO = 'https://github.com/3671656786/GF-plugin-xjyl.git';
const PLUGIN_REPO_PROXY = 'https://gh-proxy.com/https://github.com/3671656786/GF-plugin-xjyl.git';
function ensureSandbox() {
  if (fs.existsSync(path.join(SANDBOX_DIR, 'index.mjs'))) return true;
  const { spawnSync } = require('child_process');
  const targets = [{ url: PLUGIN_REPO, timeout: 20000 }, { url: PLUGIN_REPO_PROXY, timeout: 90000 }];
  for (const t of targets) {
    try {
      try { fs.rmSync(SANDBOX_DIR, { recursive: true, force: true }); } catch (_) {}
      const r = spawnSync('git', ['clone', '--depth', '1', t.url, SANDBOX_DIR], {
        timeout: t.timeout, windowsHide: true, encoding: 'utf8'
      });
      if (r && r.status === 0 && fs.existsSync(path.join(SANDBOX_DIR, 'index.mjs'))) {
        logEvent('sandbox_pulled');
        return true;
      }
    } catch (_) {}
  }
  return false;
}
try { ensureSandbox(); } catch (_) { /* 拉取失败不阻塞启动，沙箱会自行报不可用 */ }

// 每 1 分钟检查源插件是否有新版本，有则自动同步副本并热重载
async function autoUpdateSandbox() {
  if (!sandbox || sandbox.isUpdating()) return;
  try {
    const srcPkg = JSON.parse(fs.readFileSync(path.join(PLUGIN_SOURCE, 'package.json'), 'utf8'));
    const srcVer = String(srcPkg.version || '');
    const curVer = sandbox.currentSandboxVersion();
    if (!srcVer || srcVer === curVer) return;

    sandbox.setUpdating(true);
    logEvent('sandbox_update_started');
    // 等待在途体验请求完成（串行队列）
    await playQueue.catch(function () {});
    for (const item of ['index.mjs', 'package.json', 'plugin.json', 'LICENSE', 'lib', 'data', 'webui']) {
      const from = path.join(PLUGIN_SOURCE, item);
      const to = path.join(SANDBOX_DIR, item);
      if (!fs.existsSync(from)) continue;
      fs.cpSync(from, to, { recursive: true, force: true });
    }
    await sandbox.initSandbox();
    logEvent('sandbox_update_done');
  } catch (_) {
    logEvent('sandbox_update_failed');
  } finally {
    if (sandbox) sandbox.setUpdating(false);
  }
}

import(pathToFileURL(path.join(__dirname, 'sandbox-engine.mjs')).href)
  .then(async function (m) {
    sandbox = m;
    await m.initSandbox();
    logEvent('sandbox_ready');
    setInterval(autoUpdateSandbox, 60 * 1000).unref();
  })
  .catch(function () { logEvent('sandbox_unavailable'); });
import(pathToFileURL(path.join(__dirname, 'save-store.mjs')).href)
  .then(function (m) {
    saveStore = m;
    logEvent('savestore_ready');
    // 每 10 分钟清理超 72 小时且无聊天记录的存档
    setInterval(function () {
      const n = saveStore.cleanupExpired();
      if (n) logEvent('save_expired_cleaned');
    }, 10 * 60 * 1000).unref();
  })
  .catch(function () { logEvent('savestore_unavailable'); });

// 体验请求串行化：插件内部有模块级全局态，禁止并发
let playQueue = Promise.resolve();
function enqueuePlay(text, state) {
  const job = playQueue.then(function () {
    return sandbox ? sandbox.play(text, state) : { reply: '在线体验暂不可用，请稍后再试。', state: state || {}, version: 'unknown' };
  });
  playQueue = job.catch(function () {});
  return job;
}
// QQ 键盘回调按钮（type=1）：走插件的交互事件；无 playAction 时回退为按指令处理
function enqueuePlayAction(data, id, state) {
  const job = playQueue.then(function () {
    if (!sandbox) return { reply: '在线体验暂不可用，请稍后再试。', state: state || {}, version: 'unknown' };
    if (typeof sandbox.playAction === 'function') return sandbox.playAction(data, id, state);
    return sandbox.play(String(data || ''), state);
  });
  playQueue = job.catch(function () {});
  return job;
}

app.get('/api/play/info', function (req, res) {
  if (!sandbox) {
    return res.status(503).type('json').send(JSON.stringify({ error: '在线体验暂不可用' }));
  }
  res.type('json').send(JSON.stringify(sandbox.getSandboxInfo()));
});

app.post('/api/play', express.json({ limit: '2mb' }), async function (req, res) {
  if (!sandbox) {
    return res.status(503).type('json').send(JSON.stringify({ error: '在线体验暂不可用' }));
  }
  if (sandbox.isUpdating()) {
    return res.status(503).type('json').send(JSON.stringify({ updating: true, reply: '插件正在更新中，请稍后再试。' }));
  }
  const text = req.body && typeof req.body.text === 'string' ? req.body.text : '';
  const state = req.body && req.body.state && typeof req.body.state === 'object' ? req.body.state : {};
  const deviceId = req.body && typeof req.body.deviceId === 'string' ? req.body.deviceId : '';
  const autoSync = req.body && req.body.autoSync !== false;
  try {
    const result = await enqueuePlay(text, state);
    logEvent('play_command');
    // 聊天 = 互动（续期）；手动上传且未开启同步时不覆盖服务器存档
    if (saveStore && deviceId && !result.blocked && result.state) {
      saveStore.saveState(deviceId, result.state, { interactive: true, hasChat: true, autoSync });
    }
    res.type('json').send(JSON.stringify(result));
  } catch (_) {
    logEvent('play_error', clientIp(req));
    res.status(500).type('json').send(JSON.stringify({ error: '体验服务暂时不可用' }));
  }
});

// QQ 键盘回调按钮点击（type=1）：模拟 INTERACTION_CREATE 交插件处理
app.post('/api/play/action', express.json({ limit: '2mb' }), async function (req, res) {
  if (!sandbox) {
    return res.status(503).type('json').send(JSON.stringify({ error: '在线体验暂不可用' }));
  }
  if (sandbox.isUpdating()) {
    return res.status(503).type('json').send(JSON.stringify({ updating: true, reply: '插件正在更新中，请稍后再试。' }));
  }
  const data = req.body && typeof req.body.data === 'string' ? req.body.data : '';
  const id = req.body && typeof req.body.id === 'string' ? req.body.id : '';
  const state = req.body && req.body.state && typeof req.body.state === 'object' ? req.body.state : {};
  const deviceId = req.body && typeof req.body.deviceId === 'string' ? req.body.deviceId : '';
  const autoSync = req.body && req.body.autoSync !== false;
  try {
    const result = await enqueuePlayAction(data, id, state);
    logEvent('play_action');
    if (saveStore && deviceId && result.state) {
      saveStore.saveState(deviceId, result.state, { interactive: true, hasChat: true, autoSync });
    }
    res.type('json').send(JSON.stringify(result));
  } catch (_) {
    logEvent('play_error', clientIp(req));
    res.status(500).type('json').send(JSON.stringify({ error: '体验服务暂时不可用' }));
  }
});

// 存档：下载 / 上传 / 删除（按设备码，72 小时，5MB 上限）
app.get('/api/play/save', function (req, res) {
  if (!saveStore) return res.status(503).type('json').send(JSON.stringify({ error: '存档暂不可用' }));
  const deviceId = String(req.query.deviceId || '');
  const peek = req.query.peek === '1' || req.query.peek === 'true';
  const result = saveStore.loadState(deviceId, { peek });
  if (!result.ok) return res.status(404).type('json').send(JSON.stringify({ error: result.error }));
  // 用量需实时：禁止浏览器/代理缓存，否则发消息后刷新读到旧值
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.type('json').send(JSON.stringify(result));
});

app.post('/api/play/save', express.json({ limit: '2mb' }), function (req, res) {
  if (!saveStore) return res.status(503).type('json').send(JSON.stringify({ error: '存档暂不可用' }));
  const deviceId = req.body && typeof req.body.deviceId === 'string' ? req.body.deviceId : '';
  const state = req.body && req.body.state && typeof req.body.state === 'object' ? req.body.state : null;
  // 上传 = 互动（续期）；标记为手动上传，后续聊天需用户手动开启同步才写回
  const result = saveStore.saveState(deviceId, state, { interactive: true, fromUpload: true });
  if (!result.ok) return res.status(400).type('json').send(JSON.stringify(result));
  logEvent('save_uploaded');
  res.type('json').send(JSON.stringify(result));
});

// 快捷命令：合并写进同一份存档 state.json（与玩法数据同文件），不覆盖玩法、不改同步标记
app.post('/api/play/save/quick', express.json({ limit: '64kb' }), function (req, res) {
  if (!saveStore) return res.status(503).type('json').send(JSON.stringify({ error: '存档暂不可用' }));
  const deviceId = req.body && typeof req.body.deviceId === 'string' ? req.body.deviceId : '';
  const result = saveStore.saveQuick(deviceId, req.body && req.body.quicks);
  if (!result.ok) return res.status(400).type('json').send(JSON.stringify(result));
  logEvent('save_quick');
  res.type('json').send(JSON.stringify(result));
});

// 手动上传存档的同步开关：开启后聊天状态才会写回服务器
app.post('/api/play/save/sync', express.json({ limit: '4kb' }), function (req, res) {
  if (!saveStore) return res.status(503).type('json').send(JSON.stringify({ error: '存档暂不可用' }));
  const deviceId = req.body && typeof req.body.deviceId === 'string' ? req.body.deviceId : '';
  const enabled = !!(req.body && req.body.enabled);
  const result = saveStore.setAutoSync(deviceId, enabled);
  if (!result.ok) return res.status(400).type('json').send(JSON.stringify(result));
  logEvent('save_sync_toggled');
  res.type('json').send(JSON.stringify(result));
});

app.delete('/api/play/save', function (req, res) {
  if (!saveStore) return res.status(503).type('json').send(JSON.stringify({ error: '存档暂不可用' }));
  const deviceId = String(req.query.deviceId || '');
  const scope = String(req.query.scope || 'all');
  const result = saveStore.deleteState(deviceId, scope);
  if (!result.ok) return res.status(400).type('json').send(JSON.stringify(result));
  logEvent('save_deleted');
  res.type('json').send(JSON.stringify(result));
});

// 存档导出/导入：服务端固定加密，防用户篡改注入；跨设备可解
app.post('/api/play/export', express.json({ limit: '12mb' }), function (req, res) {
  if (!saveCrypto) return res.status(503).type('json').send(JSON.stringify({ error: '导出暂不可用' }));
  const payload = req.body && typeof req.body === 'object' ? req.body : {};
  try {
    const envelope = saveCrypto.encryptPayload(payload);
    // 两类文件分开命名：存档 / 聊天记录；旧格式（无 type）按存档处理
    const isChat = !!(payload && payload.type === 'chat');
    const fname = isChat ? 'xjyl-chat.json' : 'xjyl-save.json';
    res.setHeader('Content-Disposition', 'attachment; filename="' + fname + '"');
    res.type('json').send(JSON.stringify(envelope));
  } catch (_) {
    res.status(500).type('json').send(JSON.stringify({ error: '导出失败' }));
  }
});

app.post('/api/play/import', express.json({ limit: '12mb' }), function (req, res) {
  if (!saveCrypto) return res.status(503).type('json').send(JSON.stringify({ error: '导入暂不可用' }));
  try {
    const data = saveCrypto.decryptPayload(req.body);
    res.type('json').send(JSON.stringify(data));
  } catch (e) {
    logEvent('save_import_rejected');
    res.status(400).type('json').send(JSON.stringify({ error: e.message || '存档校验失败' }));
  }
});

// 下载代理（Node 内置）：GET /api/download?url=<encoded>
// 域名白名单 + 仅 HTTPS，流式转发，防止开放代理被滥用。
app.get('/api/download', function (req, res) {
  const https = require('https');
  const raw = String((req.query && req.query.url) || '');
  let url;
  try { url = new URL(raw); } catch (_) { return res.status(400).type('text').send('URL 无效'); }
  if (url.protocol !== 'https:') return res.status(400).type('text').send('仅允许 HTTPS');
  const allow = ['github.com', 'www.github.com', 'objects.githubusercontent.com',
    'release-assets.githubusercontent.com', 'gh-proxy.com', 'api.github.com'];
  if (allow.indexOf(url.hostname.toLowerCase()) === -1) return res.status(403).type('text').send('不允许的下载域名');
  // 跟随最多 5 次重定向（GitHub release → release-assets.githubusercontent.com）
  function fetchUrl(target, hops) {
    if (hops > 5) return res.status(502).type('text').send('重定向次数过多');
    const req = https.get(target, { headers: { 'User-Agent': 'xinjiaweb-download-proxy/1.0' } }, function (up) {
      if (up.statusCode >= 300 && up.statusCode < 400 && up.headers.location) {
        let next;
        try { next = new URL(up.headers.location, target); } catch (_) { up.resume(); return res.status(502).type('text').send('重定向无效'); }
        up.resume();
        if (allow.indexOf(next.hostname.toLowerCase()) === -1) return res.status(403).type('text').send('重定向域名不受信任');
        return fetchUrl(next, hops + 1);
      }
      ['content-type', 'content-length', 'content-disposition', 'etag', 'last-modified'].forEach(function (h) {
        if (up.headers[h]) res.setHeader(h, up.headers[h]);
      });
      res.status(up.statusCode || 200);
      up.pipe(res);
    });
    req.setTimeout(60000, function () { req.destroy(new Error('timeout')); });
    req.on('error', function () { if (!res.headersSent) res.status(502).type('text').send('下载失败'); });
  }
  fetchUrl(url, 0);
});

// 授权备案：清单 + 编号校验（数据源为 sandbox/LICENSE）
app.get('/api/licenses', function (req, res) {
  if (!sandbox) return res.status(503).type('json').send(JSON.stringify({ error: '授权信息暂不可用' }));
  res.type('json').send(JSON.stringify(sandbox.getLicenses()));
});

app.get('/api/licenses/verify', function (req, res) {
  if (!sandbox) return res.status(503).type('json').send(JSON.stringify({ error: '授权校验暂不可用' }));
  res.type('json').send(JSON.stringify(sandbox.verifyLicense(String(req.query.code || ''))));
});

app.get('/api/changelog', function (req, res) {
  if (!sandbox) {
    return res.status(503).type('json').send(JSON.stringify({ error: '公告暂不可用' }));
  }
  res.type('json').send(JSON.stringify({ version: sandbox.getSandboxInfo().version, list: sandbox.getChangelog() }));
});

// 6.5 静态服务：严格限定 public/，禁目录列表与点文件
const PUBLIC_DIR = path.join(__dirname, 'public');
app.use(express.static(PUBLIC_DIR, {
  index: 'index.html',
  dotfiles: 'deny',
  redirect: false,
  fallthrough: true,
  setHeaders: function (res) { res.setHeader('Cache-Control', 'no-store'); }
}));

// 6.6 统一兜底与错误处理：不输出堆栈、路径或技术栈
app.use(function (req, res) {
  sendError(res, 404, '页面不存在', '页面不存在。');
});

app.use(function (err, req, res, next) {
  logEvent('server_error', clientIp(req));
  if (res.headersSent) return next(err);
  return sendError(res, 500, '服务暂时不可用', '服务暂时不可用，请稍后再试。');
});

/* ------------------------------------------------------------
   7. 启动：只绑定回环地址；启动失败也只输出通用文案
   ------------------------------------------------------------ */
const server = app.listen(PORT, HOST, function () {
  logEvent('started');
  loadCacheFromDisk();
  // 启动时拉一次；之后每 60 秒定时刷新，与访客请求完全解耦
  refreshRelease(true);
  setInterval(function () { refreshRelease(false); }, CACHE_MS).unref();
});
server.on('error', function (err) {
  if (err && err.code === 'EADDRINUSE') {
    fatal('端口 ' + PORT + ' 已被占用（可能有另一个实例在运行）。请先停止旧实例：pm2 stop xinjiaweb 或结束占用进程后再启动');
  }
  fatal('服务启动失败：' + ((err && err.code) || '未知错误'));
});
