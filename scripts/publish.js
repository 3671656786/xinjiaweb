// scripts/publish.js —— 官网源码发布（只推源码+公告，不打压缩包）
// 仿其他插件发布脚本：直接在本地仓库 commit + push（不 clone、不复制临时目录），几十秒完成。
// 用法：
//   node scripts/publish.js "本次公告内容"              自动升版本并发布
//   node scripts/publish.js "公告" --version 1.2.0       指定版本
//   node scripts/publish.js "公告" --no-bump             不升版本、不重复写公告
// 令牌读取顺序：环境变量 GITHUB_TOKEN → .workbuddy/tools/web.github-token
'use strict';
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const REPO = 'https://github.com/3671656786/xinjiaweb.git';
const TOKEN_FILE = path.resolve(ROOT, '..', 'tools', 'web.github-token');
const SSH_KEY = 'C:/Users/123/.ssh/id_ed25519';
const SSH_CMD = `ssh -i ${SSH_KEY} -o HostName=ssh.github.com -o Port=443 ` +
  '-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=15';
const SSH_REPO = 'git@github.com:3671656786/xinjiaweb.git';

function maskToken(text) {
  return String(text || '').replace(/ghp_[A-Za-z0-9]+/g, 'ghp_***').replace(/https:\/\/[^/@\s]+@/g, 'https://***@');
}
function run(cmd, args, opts) {
  return spawnSync(cmd, args, Object.assign({ cwd: ROOT, encoding: 'utf8', shell: false, windowsHide: true }, opts || {}));
}
function git(args, opts) {
  const r = run('git', args, opts);
  if (r.status !== 0) throw new Error('git ' + args.slice(0, 2).join(' ') + ' 失败: ' + maskToken(String(r.stderr || '').slice(0, 300)));
  return r;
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

// push：SSH 443 优先（快），失败回退 HTTPS+token（gh-proxy 加速）
function pushCode(token) {
  if (process.env.NO_SSH !== '1' && fs.existsSync(SSH_KEY)) {
    const r = run('git', ['push', SSH_REPO, 'HEAD:main'], {
      env: Object.assign({}, process.env, { GIT_SSH_COMMAND: SSH_CMD })
    });
    if (r.status === 0) { console.log('上传方式：SSH(443)'); return r; }
    console.log('SSH 上传失败，回退 HTTPS+token：' + maskToken(String(r.stderr || '').slice(0, 160)));
  }
  const url = 'https://gh-proxy.com/https://' + token + '@github.com/3671656786/xinjiaweb.git';
  const r2 = run('git', ['-c', 'http.sslVerify=false', 'push', url, 'HEAD:main']);
  if (r2.status === 0) console.log('上传方式：HTTPS+token（gh-proxy）');
  return r2;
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
  const noBump = args.includes('--no-bump');
  const pkgFile = path.join(ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const next = noBump ? pkg.version : (vi > -1 ? args[vi + 1] : bump(pkg.version));
  if (!/^\d+\.\d+\.\d+$/.test(next)) throw new Error('版本号格式必须为 *.*.*');

  if (!fs.existsSync(path.join(ROOT, '.git'))) {
    throw new Error('本地不是 git 仓库，请先 git clone ' + REPO + ' 到本项目目录');
  }
  const token = getToken();

  if (!noBump) {
    pkg.version = next;
    fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
    const changeFile = path.join(ROOT, 'CHANGELOG.md');
    let change = '';
    try { change = fs.readFileSync(changeFile, 'utf8'); } catch (_) {}
    fs.writeFileSync(changeFile, '## v' + next + '\n- ' + note + '\n\n' + change, 'utf8');
    console.log('版本 ' + pkg.version + ' → ' + next + '；公告已写入 CHANGELOG.md');
  } else {
    console.log('保持版本 ' + next + '（--no-bump）');
  }

  // 直接提交本地改动（敏感文件靠 .gitignore 排除）
  git(['add', '-A']);
  const st = git(['status', '--porcelain']).stdout.trim();
  if (st) {
    git(['-c', 'user.name=3671656786', '-c', 'user.email=3671656786@qq.com', 'commit', '-q', '-m', 'v' + next + ' ' + note]);
    console.log('已提交本地改动');
  } else {
    console.log('无新改动需要提交');
  }

  const pr = pushCode(token);
  if (pr.status !== 0) throw new Error('推送失败: ' + maskToken(String(pr.stderr || '').slice(0, 400)));
  console.log('已推送源码到 ' + REPO + ' (main)，版本 v' + next);
  console.log('本地 HEAD:', git(['rev-parse', '--short', 'HEAD']).stdout.trim());

  await createRelease(next, note, token);
}

main().catch(function (e) { console.error('发布失败:', e.message); process.exit(1); });
