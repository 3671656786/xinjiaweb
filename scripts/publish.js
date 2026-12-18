// scripts/publish.js —— 官网源码发布（只推源码+公告，不打压缩包）
// 用法：
//   node scripts/publish.js "本次公告内容"       自动升版本并发布
//   node scripts/publish.js "公告" --version 1.2.0  指定版本
// 令牌读取顺序：环境变量 GITHUB_TOKEN → .workbuddy/tools/web.github-token
'use strict';
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TMP_ROOT = path.resolve(ROOT, '..', 'publish-tmp'); // 仓库相关临时文件统一放 .workbuddy
const REPO = 'https://github.com/3671656786/xinjiaweb.git';
// 本地直连 GitHub 失败（fetch-pack / index-pack 错误），统一走 gh-proxy.com 加速代理
const PROXY = 'https://gh-proxy.com/';
const TOKEN_FILE = path.resolve(ROOT, '..', 'tools', 'web.github-token');
const SSH_KEY = 'C:/Users/123/.ssh/id_ed25519';
// 上传走 SSH 443（22 端口常被封，仿插件发布脚本）；失败回退 HTTPS+token
const SSH_CMD = `ssh -i ${SSH_KEY} -o HostName=ssh.github.com -o Port=443 ` +
  '-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=15';
const SSH_REPO = 'git@github.com:3671656786/xinjiaweb.git';
function proxyGitUrl(token) {
  return PROXY + 'https://' + token + '@github.com/3671656786/xinjiaweb.git';
}
function maskToken(text) {
  return String(text || '').replace(/ghp_[A-Za-z0-9]+/g, 'ghp_***').replace(/https:\/\/[^/@\s]+@/g, 'https://***@');
}

function run(cmd, args, opts) {
  return spawnSync(cmd, args, Object.assign({ cwd: ROOT, encoding: 'utf8', shell: false, windowsHide: true }, opts || {}));
}

// push：SSH 443 优先，失败回退 HTTPS+token（GH_SSL_NO_VERIFY 兼容 schannel）
function pushCode(cwd, token) {
  // 默认 HTTPS+token（稳定，无需 SSH 授权）；只有显式 PREFER_SSH=1 才尝试 SSH
  if (process.env.PREFER_SSH === '1' && fs.existsSync(SSH_KEY)) {
    const r = run('git', ['push', SSH_REPO, 'HEAD:main'], {
      cwd, env: Object.assign({}, process.env, { GIT_SSH_COMMAND: SSH_CMD })
    });
    if (r.status === 0) { console.log('上传方式：SSH(443)'); return r; }
    console.log('SSH 上传失败，回退 HTTPS+token：' + maskToken(String(r.stderr || '').slice(0, 160)));
  }
  const httpsUrl = REPO.replace('https://', `https://${token}@`);
  const r2 = run('git', ['-c', 'http.sslVerify=false', 'push', httpsUrl, 'HEAD:main'], { cwd });
  if (r2.status === 0) console.log('上传方式：HTTPS+token');
  return r2;
}
function bump(v) {
  const m = String(v).match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return '1.0.0';
  let a = +m[1], b = +m[2], c = +m[3];
  c++;
  if (c >= 10) { c = 0; b++; }
  if (b >= 10) { b = 0; a++; }
  return `${a}.${b}.${c}`;
}
function getToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (_) { return ''; }
}

// 创建 GitHub Release（只有公告正文，不上传任何压缩包）
function createRelease(version, note, token) {
  return new Promise(function (resolve) {
    if (!token) return resolve(false);
    const https = require('https');
    const body = JSON.stringify({ tag_name: 'v' + version, name: 'v' + version + ' ' + note,
      body: note + '\n\n源码直达：' + REPO.replace('.git', '') + '（git clone 拉取源码，无压缩包）',
      draft: false, prerelease: false });
    const req = https.request({
      hostname: 'gh-proxy.com', path: '/https://api.github.com/repos/3671656786/xinjiaweb/releases', method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token, 'User-Agent': 'xinjiaweb-publish',
        'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body) }
    }, function (res) {
      res.resume();
      res.on('end', function () {
        if (res.statusCode === 201) { console.log('已创建 GitHub Release v' + version); resolve(true); }
        else if (res.statusCode === 422) { console.log('Release v' + version + ' 已存在，跳过'); resolve(true); }
        else { console.log('Release 创建失败（HTTP ' + res.statusCode + '），源码推送不受影响'); resolve(false); }
      });
    });
    req.setTimeout(15000, function () { req.destroy(new Error('timeout')); });
    req.on('error', function () { console.log('Release 创建失败（网络原因），源码推送不受影响'); resolve(false); });
    req.write(body);
    req.end();
  });
}

async function main() {
  const args = process.argv.slice(2);
  const note = args.find((a) => !a.startsWith('--')) || '常规更新';
  const vi = args.indexOf('--version');
  const pkgFile = path.join(ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const noBump = args.includes('--no-bump');
  const next = noBump ? pkg.version : (vi > -1 ? args[vi + 1] : bump(pkg.version));
  if (!/^\d+\.\d+\.\d+$/.test(next)) throw new Error('版本号格式必须为 *.*.*');
  pkg.version = next;
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

  // 追加公告（--no-bump 时不重复写）
  if (!noBump) {
    const changeFile = path.join(ROOT, 'CHANGELOG.md');
    let change = '';
    try { change = fs.readFileSync(changeFile, 'utf8'); } catch (_) {}
    const entry = `## v${next}\n- ${note}\n\n`;
    fs.writeFileSync(changeFile, entry + change, 'utf8');
    console.log(`版本 ${pkg.version} → ${next}`);
    console.log('公告已写入 CHANGELOG.md');
  } else {
    console.log(`保持版本 ${next}（--no-bump）`);
  }

  // 初始化临时 git 仓库，只添加源码文件（不含 .env/node_modules/数据）
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(TMP_ROOT, 'publish-'));
  try {
    // 发布专用排除表（与自动更新的 protectedPatterns 分开）：
    // 只排除真正的数据/密钥/缓存；.env.example 是模板，必须上传供 install.sh 使用。
    const protect = new Set(['.env', '.cache', '.git', 'node_modules', '.update-backup',
      'publish-tmp', 'update-tmp', 'logs', 'sessions.json', '*.zip', '*.log']);
    const files = [];
    function walk(dir, base) {
      for (const name of fs.readdirSync(dir)) {
        const rel = base ? base + '/' + name : name;
        if ([...protect].some((p) => p.endsWith('/*') ? rel.startsWith(p.slice(0, -1)) :
          p.startsWith('*.') ? rel.endsWith(p.slice(1)) : rel === p || rel.startsWith(p + '/'))) continue;
        const abs = path.join(dir, name);
        if (fs.statSync(abs).isDirectory()) walk(abs, rel);
        else files.push(rel);
      }
    }
    walk(ROOT, '');
    for (const f of files) {
      const to = path.join(tmp, f);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(ROOT, f), to);
    }
    const token = getToken();
    if (!token) { console.log('未找到令牌，源码已准备但未推送。请配置 web.github-token'); return; }
    const url = proxyGitUrl(token);

    // 关键：经 gh-proxy 克隆远程仓库（保留历史），清空索引后放入新源码，普通 push（非 -f）。
    // 用 --filter=blob:none 稀疏克隆：本地直连 GitHub 会因 index-pack 失败/超慢，代理 + 稀疏实测稳定。
    const cloneDir = tmp + '-git';
    let cl = run('git', ['clone', '-q', '--filter=blob:none', '--branch', 'main', url, cloneDir], { cwd: tmp });
    if (cl.status !== 0) cl = run('git', ['clone', '-q', '--branch', 'main', url, cloneDir], { cwd: tmp });
    if (cl.status !== 0) throw new Error('克隆远程仓库失败：' + maskToken(String(cl.stderr || '').slice(0, 200)));
    // 清空索引（纯 git 索引操作，不触碰任何文件），随后复制新源码，
    // git add -A 会自动把「仓库有、本地无」的旧文件标记为删除，保持源码与仓库一致。
    run('git', ['read-tree', '--empty'], { cwd: cloneDir });
    // 复制新源码
    for (const f of files) {
      const to = path.join(cloneDir, f);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(ROOT, f), to);
    }
    run('git', ['add', '-A'], { cwd: cloneDir });
    const cr = run('git', ['commit', '-q', '--allow-empty', '-m', `v${next} ${note}`], { cwd: cloneDir });
    if (cr.status !== 0) { console.log('无代码变更需要提交'); return; }
    const pr = pushCode(cloneDir, token);
    if (pr.status !== 0) {
      console.error('推送失败:', maskToken(String(pr.stderr || '').slice(0, 500)));
      process.exit(1);
    }
    console.log(`已推送源码到 ${REPO} (main)，版本 v${next}`);
    await createRelease(next, note, token);
  } finally {
    // 临时目录保留在 .workbuddy/publish-tmp/ 供核对，不做删除（避免权限拦截）
  }
}

main().catch(function (e) { console.error('发布失败:', e.message); process.exit(1); });
