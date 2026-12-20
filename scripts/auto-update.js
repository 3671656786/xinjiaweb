// scripts/auto-update.js
// 在线更新：从 GitHub 拉取最新源码，只覆盖白名单代码文件，绝不碰数据/重要文件。
// 仿 notes 仓库方案，适配本项目。
//
// 用法：
//   node scripts/auto-update.js check            检查是否有新版本
//   node scripts/auto-update.js pull             拉取并更新（不重启）
//   node scripts/auto-update.js pull --restart   拉取更新并重启服务
//   node scripts/auto-update.js fill             补全缺失代码文件（不覆盖已有）
//   node scripts/auto-update.js rollback         回滚到上次更新前
//   node scripts/auto-update.js config           查看当前配置

'use strict';
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TMP_ROOT = path.resolve(ROOT, '..', 'update-tmp'); // 克隆临时文件放 .workbuddy
const IS_WIN = process.platform === 'win32';
const BACKUP_DIR = path.join(ROOT, '.update-backup');
const STATE_FILE = path.join(BACKUP_DIR, 'state.json');
const SNAPSHOT_FILE = path.join(BACKUP_DIR, 'last-snapshot.json'); // 单文件覆盖式备份：仅保留上一个版本
const CONFIG_FILE = path.join(ROOT, 'update-config.json');

// 零依赖读取 .env
function readEnv(file) {
  const out = {};
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch (_) {}
  return out;
}
const ENV = Object.assign({}, readEnv(path.join(ROOT, '.env')), process.env);

const DEFAULT_CONFIG = {
  source: 'token',
  repoHttps: 'https://github.com/3671656786/xinjiaweb.git',
  proxyPrefix: 'https://gh-proxy.com/',
  branch: 'main',
  codeDirs: ['public', 'routes', 'middleware', 'scripts', 'utils', 'db', 'sandbox-seed'],
  codeFiles: ['server.js', 'server-pm2.js', 'ecosystem.config.js', 'onekey.sh', 'onekey.bat',
    'install.sh', 'install.bat', 'package.json', 'package-lock.json',
    'nginx-sites-example.conf', 'update-config.json', 'LICENSE', 'README.md', 'DEPLOY.md', 'CHANGELOG.md'],
  protectedPatterns: ['.env', '.env.example', '.cache', '.git', 'node_modules', '.update-backup',
    'logs', 'data', 'sandbox', 'sessions.json', 'admin-stats.json', '*.json.bak']
};

function loadConfig() {
  let cfg = Object.assign({}, DEFAULT_CONFIG);
  try {
    const user = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    cfg = Object.assign(cfg, user);
  } catch (_) {}
  return cfg;
}

function run(cmd, args, opts) {
  opts = opts || {};
  return spawnSync(cmd, args, Object.assign({ cwd: ROOT, encoding: 'utf8', shell: false, windowsHide: true }, opts));
}

function isProtected(rel, cfg) {
  const top = rel.split(/[\\/]/)[0];
  const pats = cfg.protectedPatterns || [];
  for (const p of pats) {
    if (p.endsWith('/*')) { if (rel.startsWith(p.slice(0, -1))) return true; }
    else if (p.startsWith('*.')) { if (rel.endsWith(p.slice(1))) return true; }
    else if (top === p || rel === p) return true;
  }
  return false;
}
function isCode(rel, cfg) {
  if (isProtected(rel, cfg)) return false;
  const top = rel.split(/[\\/]/)[0];
  return (cfg.codeDirs || []).includes(top) || (cfg.codeFiles || []).includes(rel);
}

function repoUrl(cfg) {
  // source=token：直连（服务器香港节点延迟低，正常）；source=proxy：gh-proxy（本地网络受限时用）
  const clean = String(cfg.repoHttps || '').replace(/^https?:\/\//, '').replace(/^github\.com\//, '');
  const token = ENV.GITHUB_TOKEN || '';
  const auth = token ? token + '@' : '';
  if (cfg.source === 'proxy') {
    const prefix = String(cfg.proxyPrefix || 'https://gh-proxy.com/').replace(/\/$/, '');
    return prefix + '/https://' + auth + 'github.com/' + clean;
  }
  return 'https://' + auth + clean;
}

function tmpClone(cfg) {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, 'clone-'));
  const url = repoUrl(cfg);
  const args = ['clone', '--filter=blob:none', '--branch', cfg.branch || 'main', url, dir];
  let r = run('git', args);
  if (r.status !== 0) r = run('git', ['clone', '--depth', '1', '--branch', cfg.branch || 'main', url, dir]);
  if (r.status !== 0) throw new Error('克隆失败：' + String(r.stderr || '').replace(/ghp_[A-Za-z0-9]+/g, '***').slice(0, 300));
  return dir;
}

function walk(dir, base, out) {
  for (const name of fs.readdirSync(dir)) {
    const abs = path.join(dir, name);
    const rel = base ? base + '/' + name : name;
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      if (name === '.git' || name === 'node_modules') continue;
      walk(abs, rel, out);
    } else out.push(rel);
  }
}

function readVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '0.0.0'; }
  catch (_) { return '0.0.0'; }
}
function bumpVersion(v) {
  const m = String(v).match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return '1.0.0';
  let a = +m[1], b = +m[2], c = +m[3];
  c += 1;
  if (c >= 10) { c = 0; b += 1; }
  if (b >= 10) { b = 0; a += 1; }
  return `${a}.${b}.${c}`;
}
function setVersion(v) {
  const f = path.join(ROOT, 'package.json');
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  j.version = v;
  fs.writeFileSync(f, JSON.stringify(j, null, 2) + '\n', 'utf8');
}

function copyCode(srcDir, cfg, opts) {
  const files = [];
  walk(srcDir, '', files);
  let changed = 0;
  for (const rel of files) {
    if (!isCode(rel, cfg)) continue;
    const from = path.join(srcDir, rel);
    const to = path.join(ROOT, rel);
    if (opts.fill && fs.existsSync(to)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    changed++;
  }
  return changed;
}

// 备份策略：单文件覆盖式，永远只保留「上一个版本」一份。
// 用 JSON 存 { 相对路径: base64 }，每次更新前整体覆盖写入，无需删除旧目录。
function saveState(fromDir, version) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const cfg = loadConfig();
  const files = [];
  walk(ROOT, '', files);
  const snapshot = { version, at: new Date().toISOString(), files: {} };
  let n = 0;
  for (const rel of files) {
    if (!isCode(rel, cfg)) continue;
    snapshot.files[rel] = fs.readFileSync(path.join(ROOT, rel)).toString('base64');
    n++;
  }
  fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(snapshot), 'utf8');
  fs.writeFileSync(STATE_FILE, JSON.stringify({ version, files: n, at: snapshot.at, snapshot: true }, null, 2));
  console.log(`已备份 ${n} 个代码文件（仅保留上一版本，可回滚）`);
}

function rollback() {
  let snap;
  try { snap = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8')); }
  catch (_) { console.error('没有可回滚的备份'); process.exit(1); }
  const cfg = loadConfig();
  let n = 0;
  for (const rel of Object.keys(snap.files || {})) {
    if (!isCode(rel, cfg)) continue;
    const to = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, Buffer.from(snap.files[rel], 'base64'));
    n++;
  }
  console.log(`已回滚 ${n} 个代码文件到版本 ${snap.version}`);
}

// check 用 HTTP 直读远程 package.json，避免 git clone（慢且易卡）；失败回退 clone
async function quickCheck(cfg) {
  const raw = 'https://raw.githubusercontent.com/' +
    String(cfg.repoHttps).replace(/^https?:\/\/(github\.com\/)?/, '').replace(/\.git$/, '') +
    '/' + (cfg.branch || 'main') + '/package.json';
  const urls = [raw];
  if (cfg.source === 'proxy' || cfg.source === 'gh-proxy' || cfg.source === 'ghproxy') {
    urls.unshift(String(cfg.proxyPrefix || 'https://gh-proxy.com/').replace(/\/$/, '') + '/' + raw.replace(/^https?:\/\//, ''));
  } else {
    // token 源也加代理兜底：直连失败时用代理（本地网络常见）
    urls.push(String(cfg.proxyPrefix || 'https://gh-proxy.com/').replace(/\/$/, '') + '/' + raw.replace(/^https?:\/\//, ''));
  }
  for (const u of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(u, { signal: controller.signal, headers: { 'User-Agent': 'xinjiaweb-update-check' } });
      clearTimeout(timer);
      if (!res.ok) continue;
      const j = JSON.parse(await res.text());
      if (j && j.version) return j.version;
    } catch (_) { /* 试下一个源 */ }
  }
  return null;
}

async function mainAsync() {
  const action = (process.argv[2] || 'check').toLowerCase();
  const cfg = loadConfig();
  console.log('更新源:', cfg.source, '仓库:', cfg.repoHttps);

  if (action === 'config') { console.log(JSON.stringify(cfg, null, 2)); return; }
  if (action === 'rollback') { rollback(); return; }
  if (action === 'check') {
    const localVer = readVersion();
    const remoteVer = await quickCheck(cfg);
    if (remoteVer) {
      console.log('本地版本:', localVer, '仓库版本:', remoteVer);
      const cmp = (a, b) => {
        const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
        for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
        return 0;
      };
      const d = cmp(remoteVer, localVer);
      console.log(d > 0 ? `有新版本：${localVer} → ${remoteVer}` :
        (d < 0 ? '本地版本领先仓库（无需更新）' : '已是最新版本'));
      return;
    }
    console.log('快速检测失败，回退 git 克隆...');
  }

  const tmp = tmpClone(cfg);
  try {
    const remoteVer = (() => {
      try { return JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8')).version || ''; }
      catch (_) { return ''; }
    })();
    const localVer = readVersion();
    console.log('本地版本:', localVer, '仓库版本:', remoteVer || '(未知)');

    if (action === 'check') {
      console.log(remoteVer && remoteVer !== localVer ? `有新版本：${localVer} → ${remoteVer}` : '已是最新版本');
      return;
    }
    if (action === 'pull' || action === 'fill') {
      if (action === 'pull') {
        saveState(tmp, localVer);
        const n = copyCode(tmp, cfg, { fill: false });
        const next = remoteVer && remoteVer !== localVer ? remoteVer : bumpVersion(localVer);
        setVersion(next);
        console.log(`已更新 ${n} 个代码文件，版本 ${localVer} → ${next}`);
        if (process.argv.includes('--restart')) {
          console.log('检测到 --restart，请在管理面板或手动重启服务使新代码生效');
        }
      } else {
        const n = copyCode(tmp, cfg, { fill: true });
        console.log(`已补全 ${n} 个缺失代码文件`);
      }
      return;
    }
    console.log('未知操作:', action);
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  }
}

mainAsync().catch(function (e) { console.error('更新失败:', e.message); process.exit(1); });
