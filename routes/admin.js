// routes/admin.js
// 管理面板 API：登录 / 统计 / 服务器文件总大小 / 在线更新 / 插件版本拉取
// 全部需管理员登录（session.isAdmin）
'use strict';
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { isAdmin } = require('../middleware/auth');
const { getClientIp } = require('../utils/ip');

const ROOT = path.resolve(__dirname, '..');
const UPDATE_SCRIPT = path.join(ROOT, 'scripts', 'auto-update.js');
const STATS_FILE = path.join(ROOT, '.cache', 'admin-stats.json');
// 用 releases 列表（含 prerelease/rc），latest 接口不含 rc
const RELEASE_API = 'https://api.github.com/repos/3671656786/GF-plugin-xjyl/releases?per_page=10';
const UPDATE_PLUGIN_SCRIPT = path.join(ROOT, 'scripts', 'update-plugin.js');

/* ---------------- 统计（仿 notes：页面请求 + 30分钟同路径去重，防爆量） ---------------- */
const stats = (() => {
  try {
    const o = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
    if (o && Array.isArray(o.log)) return o;
  } catch (_) {}
  return { log: [], ips: {}, paths: {}, firstAt: Date.now() }; // log: [{t, ip, path}]
})();
const VISIT_DEDUP_MS = 30 * 60 * 1000;
const visitDedup = new Map(); // ip -> Map<path, ts>
function shouldSkip(path) {
  if (!path) return true;
  if (path.startsWith('/api/admin/')) return true; // 管理接口不计
  if (/\.(css|js|png|jpg|jpeg|gif|svg|ico|webp|woff2?|ttf|map)(\?.*)?$/i.test(path)) return true;
  if (/^\/api\/(latest|play|download|console|stats)/.test(path)) return true;
  return false;
}
function persistStats() {
  try { fs.mkdirSync(path.dirname(STATS_FILE), { recursive: true }); fs.writeFileSync(STATS_FILE, JSON.stringify(stats)); }
  catch (_) {}
}
function trackVisit(req) {
  const p = String(req.path || '/').slice(0, 120);
  if (shouldSkip(p)) return;
  const ip = getClientIp(req);
  let pm = visitDedup.get(ip);
  if (!pm) { pm = new Map(); visitDedup.set(ip, pm); }
  const now = Date.now();
  if (now - (pm.get(p) || 0) < VISIT_DEDUP_MS) return; // 30分钟内同 IP 同路径只算一次
  pm.set(p, now);
  stats.log.push({ t: now, ip, path: p });
  if (stats.log.length > 20000) stats.log = stats.log.slice(-15000);
  stats.ips[ip] = (stats.ips[ip] || 0) + 1;
  stats.paths[p] = (stats.paths[p] || 0) + 1;
  if (Object.keys(stats.ips).length > 500) stats.ips = Object.fromEntries(Object.entries(stats.ips).slice(-200));
  persistStats();
}
// 累计/今日/7/15/30 天（今日按本地 00:00 边界）
function visitRanges() {
  const now = Date.now();
  const d = new Date();
  const todayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ranges = { total: stats.log.length, today: 0, d7: 0, d15: 0, d30: 0 };
  for (const e of stats.log) {
    if (e.t >= todayStart) ranges.today++;
    if (e.t >= now - 7 * 86400000) ranges.d7++;
    if (e.t >= now - 15 * 86400000) ranges.d15++;
    if (e.t >= now - 30 * 86400000) ranges.d30++;
  }
  return ranges;
}

/* ---------------- 目录大小扫描（白名单目录，防任意路径读取） ---------------- */
const SIZE_TARGETS = ['public', '.cache', 'sandbox', 'node_modules', 'logs', 'data', 'routes', 'middleware', 'scripts', 'utils'];
function dirSize(dir) {
  let bytes = 0, files = 0;
  function walk(d) {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const abs = path.join(d, e.name);
      try {
        if (e.isDirectory()) walk(abs);
        else if (e.isFile()) { bytes += fs.statSync(abs).size; files++; }
      } catch (_) {}
    }
  }
  walk(dir);
  return { bytes, files };
}
function serverSizes() {
  const out = {};
  let total = 0, totalFiles = 0;
  for (const name of SIZE_TARGETS) {
    const dir = path.join(ROOT, name);
    if (!fs.existsSync(dir)) continue;
    const s = dirSize(dir);
    out[name] = s;
    total += s.bytes; totalFiles += s.files;
  }
  // 根目录代码文件
  let rootBytes = 0, rootFiles = 0;
  try {
    for (const f of fs.readdirSync(ROOT)) {
      const abs = path.join(ROOT, f);
      if (fs.statSync(abs).isFile()) { rootBytes += fs.statSync(abs).size; rootFiles++; }
    }
  } catch (_) {}
  out['(根目录文件)'] = { bytes: rootBytes, files: rootFiles };
  total += rootBytes; totalFiles += rootFiles;
  return { totalBytes: total, totalFiles, items: out, diskFree: (() => {
    try { return fs.statfsSync ? fs.statfsSync(ROOT).bavail * fs.statfsSync(ROOT).bsize : null; }
    catch (_) { return null; }
  })() };
}

/* ---------------- 更新任务（网站/插件各自独立，互不阻塞） ---------------- */
// 按脚本路径区分 job：网站更新与插件更新可同时进行，不会互相返回"进行中"
const jobs = new Map();
function jobKey(script) { return script || UPDATE_SCRIPT; }
function runUpdate(action, args, script) {
  const key = jobKey(script);
  const prev = jobs.get(key);
  if (prev && prev.running) return { running: true, job: publicJob(prev) };
  const job = { action, running: true, startedAt: new Date().toISOString(), finishedAt: null, exitCode: null, output: '' };
  jobs.set(key, job);
  const child = spawn(process.execPath, [key, action].concat(args || []), {
    cwd: ROOT, env: Object.assign({}, process.env), windowsHide: true
  });
  const append = (c) => {
    job.output += c.toString('utf8');
    if (job.output.length > 200000) job.output = job.output.slice(-100000);
  };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  child.on('close', (code) => {
    job.running = false;
    job.finishedAt = new Date().toISOString();
    job.exitCode = code;
  });
  return { running: true, job: publicJob(job) };
}
function getJob(script) { return jobs.get(jobKey(script)) || null; }
function publicJob(j) {
  if (!j) return null;
  return { action: j.action, running: j.running, startedAt: j.startedAt, finishedAt: j.finishedAt,
    exitCode: j.exitCode, output: String(j.output || '').slice(-12000) };
}

/* ---------------- 路由 ---------------- */
// 访问统计中间件（挂在所有路由之前，公开访问也计入）
router.use(function (req, res, next) { trackVisit(req); next(); });

router.get('/api/admin/stats', isAdmin, function (req, res) {
  const ips = Object.entries(stats.ips || {}).sort((a, b) => b[1] - a[1]).slice(0, 20);
  res.json({ success: true, visits: stats.log.length, uniqueIps: Object.keys(stats.ips || {}).length,
    ranges: visitRanges(),
    topIps: ips.map(([ip, n]) => ({ ip, count: n })), topPaths: Object.entries(stats.paths || {}).sort((a, b) => b[1] - a[1]).slice(0, 10),
    firstAt: stats.firstAt });
});

// 公开：首页访问统计（累计 / 30 / 15 / 7 / 今日），5 秒缓存防高频
let publicStatsCache = { data: null, ts: 0 };
router.get('/api/stats', function (req, res) {
  const now = Date.now();
  if (publicStatsCache.data && now - publicStatsCache.ts < 5000) return res.json(publicStatsCache.data);
  publicStatsCache = { data: { success: true, ranges: visitRanges() }, ts: now };
  res.json(publicStatsCache.data);
});

router.get('/api/admin/sizes', isAdmin, function (req, res) {
  res.json({ success: true, sizes: serverSizes() });
});

// 各设备码存档占用（按 .cache/play-saves/<deviceId>/ 目录统计）
router.get('/api/admin/save-by-device', isAdmin, function (req, res) {
  const root = path.join(ROOT, '.cache', 'play-saves');
  const list = [];
  try {
    for (const name of fs.readdirSync(root)) {
      const dir = path.join(root, name);
      if (!fs.statSync(dir).isDirectory() || !/^[A-Za-z0-9_-]{4,64}$/.test(name)) continue;
      const s = dirSize(dir);
      let meta = {};
      try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch (_) {}
      list.push({ deviceId: name, bytes: s.bytes, files: s.files, updatedAt: meta.updatedAt || meta.savedAt || null });
    }
  } catch (_) {}
  list.sort((a, b) => b.bytes - a.bytes);
  res.json({ success: true, total: list.reduce((n, x) => n + x.bytes, 0), list });
});

router.get('/api/admin/update/status', isAdmin, function (req, res) {
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'update-config.json'), 'utf8')); } catch (_) {}
  const scope = String((req.query && req.query.scope) || '').toLowerCase();
  const job = scope === 'plugin' ? getJob(UPDATE_PLUGIN_SCRIPT) : getJob(UPDATE_SCRIPT);
  res.json({ success: true, job: publicJob(job), config: cfg });
});
router.get('/api/admin/update/check', isAdmin, function (req, res) { res.json({ success: true, ...runUpdate('check') }); });
router.post('/api/admin/update/pull', isAdmin, function (req, res) {
  const args = req.body && req.body.restart ? ['--restart'] : [];
  res.json({ success: true, ...runUpdate('pull', args) });
});
router.post('/api/admin/update/fill', isAdmin, function (req, res) { res.json({ success: true, ...runUpdate('fill') }); });
router.post('/api/admin/update/rollback', isAdmin, function (req, res) { res.json({ success: true, ...runUpdate('rollback') }); });
router.post('/api/admin/update/source', isAdmin, function (req, res) {
  const source = String((req.body && req.body.source) || '').toLowerCase();
  // 兼容多种写法：proxy / gh-proxy / ghproxy / 直连 / token
  const normalized = /^(proxy|gh-?proxy)$/.test(source) ? 'proxy'
    : /^(token|direct|直连)$/.test(source) ? 'token' : '';
  if (!normalized) return res.status(400).json({ success: false, message: '无效的更新源：' + source });
  try {
    const f = path.join(ROOT, 'update-config.json');
    const cfg = JSON.parse(fs.readFileSync(f, 'utf8'));
    cfg.source = normalized;
    fs.writeFileSync(f, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
    res.json({ success: true, source: normalized, message: '更新源已切换为 ' + normalized });
  } catch (e) { res.status(500).json({ success: false, message: '保存配置失败: ' + e.message }); }
});

// 插件版本：拉取 GitHub Releases 最新版本（管理员可手动刷新）
router.get('/api/admin/plugin-version', isAdmin, function (req, res) {
  const https = require('https');
  const token = process.env.GITHUB_TOKEN || '';
  const headers = { 'User-Agent': 'xinjiaweb-admin', Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const url = new URL(RELEASE_API);
  const proxyPrefix = 'https://gh-proxy.com/';
  const useProxy = String(req.query.proxy || '') === '1';
  const reqUrl = useProxy ? new URL(proxyPrefix + url.href.replace(/^https?:\/\//, '')) : url;
  const r = https.get(reqUrl, { headers }, (resp) => {
    let body = '';
    resp.on('data', (d) => { body += d; if (body.length > 200000) body = body.slice(0, 200000); });
    resp.on('end', () => {
      try {
        const list = JSON.parse(body);
        const j = Array.isArray(list) ? (list[0] || {}) : list;
        res.json({ success: true, version: j.tag_name, name: j.name, publishedAt: j.published_at,
          prerelease: !!j.prerelease,
          notes: String(j.body || '').slice(0, 4000), htmlUrl: j.html_url,
          assets: (j.assets || []).map((a) => ({ name: a.name, size: a.size, url: a.browser_download_url })) });
      } catch (_) { res.status(502).json({ success: false, message: '解析版本信息失败' }); }
    });
  });
  r.on('error', (e) => res.status(502).json({ success: false, message: '拉取失败: ' + e.message }));
  r.setTimeout(15000, () => r.destroy(new Error('超时')));
});

/* 在线更新体验插件（支持 rc/prerelease）：独立 job 轮询，与网站更新互不阻塞 */
router.post('/api/admin/plugin-update/check', isAdmin, function (req, res) {
  res.json({ success: true, ...runUpdate('check', [], UPDATE_PLUGIN_SCRIPT) });
});
router.post('/api/admin/plugin-update/pull', isAdmin, function (req, res) {
  res.json({ success: true, ...runUpdate('pull', [], UPDATE_PLUGIN_SCRIPT) });
});

/* 重启服务（仿 notes）：pm2 托管直接退出由 pm2 拉起；非 pm2 交 respawn.js 守护拉起 */
let restartingAt = 0;
function underPm2() { return process.env.pm_id !== undefined && process.env.pm_id !== ''; }
router.post('/api/admin/restart', isAdmin, function (req, res) {
  const now = Date.now();
  if (now - restartingAt < 10000) {
    return res.status(429).json({ success: false, message: '重启过于频繁，请 10 秒后再试' });
  }
  restartingAt = now;
  if (underPm2()) {
    res.json({ success: true, mode: 'pm2', message: '服务正在重启，约 3 秒后恢复' });
    setTimeout(function () { process.exit(0); }, 500);
    return;
  }
  const port = parseInt(process.env.PORT, 10) || 16328;
  const respawn = path.join(ROOT, 'scripts', 'respawn.js');
  try {
    const out = fs.openSync(path.join(ROOT, 'logs', 'restart.log'), 'a');
    const helper = spawn(process.execPath, [respawn, '--port', String(port)], {
      cwd: ROOT, detached: true, stdio: ['ignore', out, out], env: process.env
    });
    helper.unref();
    res.json({ success: true, mode: 'respawn', message: '服务正在重启，约 5 秒后恢复' });
    setTimeout(function () { process.exit(0); }, 500);
  } catch (e) {
    res.status(500).json({ success: false, message: '重启失败：' + e.message });
  }
});

module.exports = router;
module.exports.trackVisit = trackVisit;
module.exports.serverSizes = serverSizes;
