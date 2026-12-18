// scripts/update-plugin.js —— 在线更新体验插件副本（sandbox），支持 rc/prerelease
// 用法：node scripts/update-plugin.js [check|pull]
// check: 打印最新 Release（含 rc）与当前沙箱版本
// pull : 下载最新代码包 zip → 仅覆盖 sandbox 代码文件（不含图片资源）→ 输出新版本
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SANDBOX = path.join(ROOT, 'sandbox');
const TMP = path.resolve(ROOT, '..', 'plugin-tmp');
const RELEASES_API = 'https://api.github.com/repos/3671656786/GF-plugin-xjyl/releases?per_page=10';
const PROXY = 'https://gh-proxy.com/';
const TOKEN_FILE = path.resolve(ROOT, '..', 'tools', '.github-token');

function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (_) { return ''; }
}
function getJson(url) {
  return new Promise(function (resolve, reject) {
    const target = url.startsWith('https://api.github.com') ? PROXY + url.replace(/^https:\/\//, '') : url;
    const u = new URL(target);
    const headers = { 'User-Agent': 'xinjiaweb-plugin-update', Accept: 'application/vnd.github+json' };
    const t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    const r = https.get(u, { headers }, function (res) {
      let body = '';
      res.on('data', function (d) { body += d; });
      res.on('end', function () {
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode + ' ' + body.slice(0, 120)));
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    r.setTimeout(20000, function () { r.destroy(new Error('超时')); });
    r.on('error', reject);
  });
}
function download(url, dest) {
  return new Promise(function (resolve, reject) {
    const target = PROXY + url.replace(/^https:\/\//, '');
    const file = fs.createWriteStream(dest);
    const r = https.get(target, { headers: { 'User-Agent': 'xinjiaweb-plugin-update' } }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        file.close();
        return download(res.headers.location, dest).then(resolve, reject);
      }
      if (res.statusCode !== 200) { file.close(); return reject(new Error('HTTP ' + res.statusCode)); }
      res.pipe(file);
      file.on('finish', function () { file.close(resolve); });
    });
    r.setTimeout(120000, function () { r.destroy(new Error('下载超时')); });
    r.on('error', function (e) { file.close(); reject(e); });
  });
}
function currentVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(SANDBOX, 'package.json'), 'utf8')).version || ''; }
  catch (_) { return ''; }
}
function unzip(zipPath, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  if (process.platform === 'win32') {
    const r = spawnSync('powershell', ['-NoProfile', '-Command',
      `Expand-Archive -LiteralPath '${zipPath}' -DestinationPath '${outDir}' -Force`], { encoding: 'utf8', windowsHide: true });
    if (r.status !== 0) throw new Error('解压失败: ' + String(r.stderr || '').slice(0, 200));
  } else {
    const r = spawnSync('unzip', ['-oq', zipPath, '-d', outDir], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('解压失败: ' + String(r.stderr || '').slice(0, 200));
  }
}
// 找 zip 解压后的插件根目录（可能含一层文件夹）
function findPluginRoot(dir) {
  if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
  for (const name of fs.readdirSync(dir)) {
    const sub = path.join(dir, name);
    if (fs.statSync(sub).isDirectory() && fs.existsSync(path.join(sub, 'package.json'))) return sub;
  }
  return null;
}
async function main() {
  const cmd = process.argv[2] || 'check';
  const releases = await getJson(RELEASES_API);
  if (!Array.isArray(releases) || !releases.length) throw new Error('未找到 Release');
  const cur = currentVersion();
  const latest = releases[0]; // releases 列表按创建时间倒序，含 prerelease(rc)
  const version = String(latest.tag_name || '').replace(/^v/i, '');
  console.log('当前沙箱版本:', cur || '(未知)');
  console.log('最新插件版本:', version, latest.prerelease ? '(rc/预览版)' : '(正式版)');
  if (cmd === 'check') {
    console.log(JSON.stringify({ current: cur, latest: version, prerelease: !!latest.prerelease,
      needUpdate: version !== cur, body: String(latest.body || '').slice(0, 4000) }));
    return;
  }
  if (version === cur) { console.log('已是最新，无需更新'); return; }
  const asset = (latest.assets || []).find(function (a) {
    return /\.zip$/i.test(a.name || '') && !/data/i.test(a.name);
  });
  if (!asset) throw new Error('最新 Release 无代码包 zip');
  fs.mkdirSync(TMP, { recursive: true });
  const zipPath = path.join(TMP, 'plugin-' + version + '.zip');
  const outDir = path.join(TMP, 'extract-' + version);
  console.log('下载代码包:', asset.name);
  await download(asset.browser_download_url, zipPath);
  unzip(zipPath, outDir);
  const root = findPluginRoot(outDir);
  if (!root) throw new Error('解压后未找到 package.json');
  // 仅拉取代码包：覆盖代码文件，不拉取/覆盖图片资源（data/ 图片由插件出厂资源提供，存档也不含图片）
  for (const item of ['index.mjs', 'package.json', 'plugin.json', 'LICENSE', 'lib', 'webui']) {
    const from = path.join(root, item);
    const to = path.join(SANDBOX, item);
    if (!fs.existsSync(from)) continue;
    if (fs.statSync(from).isDirectory()) fs.cpSync(from, to, { recursive: true, force: true });
    else { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); }
  }
  // 补齐 changelog：rc 发布包常只含当前公告，但 index.mjs import 了全部历史公告 → 缺文件会崩
  const changelogDir = path.join(SANDBOX, 'lib', 'content', 'changelog');
  const indexFile = path.join(changelogDir, 'index.mjs');
  if (fs.existsSync(indexFile)) {
    const src = fs.readFileSync(indexFile, 'utf8');
    const refs = [...src.matchAll(/from\s+["']\.\/([\w.-]+\.mjs)/g)].map((m) => m[1]);
    let missing = refs.filter((f) => !fs.existsSync(path.join(changelogDir, f)));
    if (missing.length) {
      // 先从本地插件源码补齐（开发机）；否则从 GitHub raw 下载
      const localDir = path.resolve(ROOT, '..', '..', 'plugins', 'GF-plugin-xjyl', 'lib', 'content', 'changelog');
      const still = [];
      for (const f of missing) {
        const local = path.join(localDir, f);
        if (fs.existsSync(local)) { fs.copyFileSync(local, path.join(changelogDir, f)); continue; }
        still.push(f);
      }
      for (const f of still) {
        try {
          const raw = 'https://raw.githubusercontent.com/3671656786/GF-plugin-xjyl/main/lib/content/changelog/' + f;
          const tmp = path.join(TMP, 'changelog-' + f);
          await download(raw, tmp);
          fs.copyFileSync(tmp, path.join(changelogDir, f));
        } catch (_) { console.log('补齐公告失败（可忽略）:', f); }
      }
      console.log('已补齐 changelog 文件:', missing.length - still.length, '本地 +', still.length, '远程');
    }
  }
  console.log('已更新沙箱到', version, '（仅代码包，不含图片资源；玩家存档在浏览器，不受影响）');
}
main().catch(function (e) { console.error('失败:', e.message); process.exit(1); });
