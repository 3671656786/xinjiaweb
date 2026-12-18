// scripts/control.js —— 网站运维控制中心（Windows / Linux 共用）
// 由 xinjia 系统命令 / onekey.sh / onekey.bat 调用
// 用法：
//   node scripts/control.js                 交互式菜单（仿 notes）
//   node scripts/control.js start|stop|...  直接执行
'use strict';
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT = parseInt(process.env.PORT, 10) || (function () {
  try {
    const m = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').match(/^\s*PORT\s*=\s*(\d+)/m);
    return m ? +m[1] : 16328;
  } catch (_) { return 16328; }
})();
const NAME = 'xinjiaweb';
const VERSION = (() => { try { return require('../package.json').version; } catch (_) { return '?'; } })();

// 颜色（非 TTY 自动关闭）
const C = (function () {
  const on = process.stdout.isTTY && !process.env.NO_COLOR;
  const c = (code) => (on ? '\x1b[' + code + 'm' : '');
  return { R: c('0'), G: c('32'), C: c('36'), Y: c('33'), D: c('90'), W: c('1') };
})();

function run(cmd, args, opts) {
  return spawnSync(cmd, args, Object.assign({ cwd: ROOT, encoding: 'utf8', shell: false, windowsHide: true }, opts || {}));
}
function need(cmd) { return spawnSync(cmd, ['--version'], { shell: false, windowsHide: true }).status === 0; }
function pm2Installed() { return need('pm2'); }
// pm2 在 TTY 下 status/logs 会进入持续刷新模式，必须加超时 + 非交互参数
function pm2Run(args, timeout) {
  return run('pm2', args, {
    timeout: timeout || 15000,
    env: Object.assign({}, process.env, { TERM: 'dumb', NO_COLOR: '1' })
  });
}
function pm2ProcessInfo() {
  const j = pm2Run(['jlist'], 10000); // JSON 一次性输出，不进交互表格
  try {
    const list = JSON.parse(String(j.stdout || '').trim());
    const mine = Array.isArray(list) ? list.filter(function (x) { return x && x.name === NAME; }) : [];
    if (!mine.length) return 'PM2 中未找到 ' + NAME;
    return mine.map(function (x) {
      const m = x.monit || {};
      return '  ' + NAME + ' #' + x.pm_id + '  状态=' + (m.status || '?') +
        '  重启=' + (x.restart_time || 0) + '次  内存=' + Math.round((m.memory || 0) / 1048576) + 'MB';
    }).join('\n');
  } catch (_) {
    return String(j.stdout || j.stderr || 'PM2 状态读取失败').trim().slice(0, 400);
  }
}
function portBusy() {
  const r = run(process.execPath, ['-e', `const n=require('net');const s=n.createServer();s.once('error',()=>process.exit(1));s.once('listening',()=>{s.close();process.exit(0)});s.listen(${PORT},'127.0.0.1')`]);
  return r.status !== 0;
}
function line(title) { console.log('  ' + C.D + '── ' + title + ' ' + '─'.repeat(Math.max(2, 40 - title.length)) + C.R); }

function doStart() {
  if (portBusy()) { console.log('端口 ' + PORT + ' 已被占用，跳过启动'); return; }
  if (pm2Installed()) console.log(String(pm2Run(['start', 'ecosystem.config.js']).stdout || ''));
  else { const c = spawn(process.execPath, ['server-pm2.js'], { cwd: ROOT, detached: true, stdio: 'ignore' }); c.unref(); console.log('已后台启动 PID', c.pid); }
}
function doStop() {
  if (pm2Installed()) console.log(String(pm2Run(['stop', NAME]).stdout || ''));
  else if (process.platform === 'win32') { run('taskkill', ['/F', '/IM', 'node.exe']); console.log('已停止'); }
  else { run('pkill', ['-f', 'server-pm2.js']); console.log('已停止'); }
}
function doRestart() {
  if (pm2Installed()) console.log(String(pm2Run(['restart', NAME]).stdout || ''));
  else { doStop(); doStart(); }
}
function doDeps() {
  console.log('检查依赖...');
  const r = run(process.execPath, ['-e', "for(const m of ['express','express-session']){try{require.resolve(m);console.log(m+': OK')}catch(e){console.log(m+': 缺失')}}"]);
  console.log(String(r.stdout || r.stderr || '').trim());
  if (String(r.stdout || '').includes('缺失')) {
    console.log('正在自动安装依赖...');
    const i = run('npm', ['install', '--omit=dev']);
    if (i.status !== 0) run('npm', ['install', '--omit=dev', '--registry=https://registry.npmmirror.com']);
    console.log('依赖安装完成');
  }
}
function doStatus() {
  console.log('端口占用: ' + (portBusy() ? '是（服务可能运行中）' : '否（服务未运行）'));
  if (pm2Installed()) console.log(pm2ProcessInfo());
  const r = run(process.execPath, ['scripts/auto-update.js', 'check'], { timeout: 30000 });
  console.log(String(r.stdout || r.stderr || '').trim() || '更新检查超时（不影响服务状态）');
}
function doUpdate() {
  const u = run(process.execPath, ['scripts/auto-update.js', 'pull']);
  console.log(String(u.stdout || u.stderr || '').trim());
  console.log('更新完成，可执行 restart 重启');
}
function doPluginUpdate() {
  const u = run(process.execPath, ['scripts/update-plugin.js', 'pull']);
  console.log(String(u.stdout || u.stderr || '').trim());
}
function doCheck() {
  // 加超时保护，避免网络异常时 check 卡住导致菜单不返回
  const c = run(process.execPath, ['scripts/auto-update.js', 'check'], { timeout: 30000 });
  console.log(String(c.stdout || c.stderr || '').trim() || '检查超时或失败');
}
function doFill() {
  const c = run(process.execPath, ['scripts/auto-update.js', 'fill']);
  console.log(String(c.stdout || c.stderr || '').trim());
}
function doRollback() {
  const c = run(process.execPath, ['scripts/auto-update.js', 'rollback']);
  console.log(String(c.stdout || c.stderr || '').trim());
}
function doLogs() {
  // --nostream：只输出最近 N 行后退出，避免 pm2 logs 持续跟踪卡住菜单
  if (pm2Installed()) console.log(String(pm2Run(['logs', NAME, '--lines', '30', '--nostream'], 15000).stdout || '').slice(-4000));
  else { const f = path.join(ROOT, 'logs', 'start.log'); console.log(fs.existsSync(f) ? fs.readFileSync(f, 'utf8').slice(-4000) : '无日志文件'); }
}

const ACTIONS = { '1': doStart, '2': doStop, '3': doRestart, '4': doStatus, '5': doDeps,
  '6': doUpdate, '7': doPluginUpdate, '8': doCheck, '9': doFill, '10': doRollback, '11': doLogs };
const DIRECT = { start: doStart, stop: doStop, restart: doRestart, status: doStatus, deps: doDeps,
  update: doUpdate, plugin: doPluginUpdate, check: doCheck, fill: doFill, rollback: doRollback, logs: doLogs };

function menu() {
  console.log('\n' + C.G + '星甲娱乐官网' + C.R + '  v' + VERSION + '  ' + (portBusy() ? C.G + '● 运行中' : C.Y + '○ 未运行') + C.R + '  (端口 ' + PORT + ')');
  line('服务控制');
  console.log('  ' + C.Y + '1)' + C.R + ' 启动服务');
  console.log('  ' + C.Y + '2)' + C.R + ' 停止服务');
  console.log('  ' + C.Y + '3)' + C.R + ' 重启服务');
  console.log('  ' + C.Y + '4)' + C.R + ' 查看状态  ' + C.D + '含版本与更新检测' + C.R);
  line('数据与依赖');
  console.log('  ' + C.Y + '5)' + C.R + ' 检查 / 安装依赖');
  line('代码更新');
  console.log('  ' + C.Y + '6)' + C.R + ' 全量更新    ' + C.D + '从 GitHub 拉取，不动数据' + C.R);
  console.log('  ' + C.Y + '7)' + C.R + ' 更新体验插件 ' + C.D + '含 rc 版本' + C.R);
  console.log('  ' + C.Y + '8)' + C.R + ' 检查是否有新版本');
  console.log('  ' + C.Y + '9)' + C.R + ' 补全缺失文件  ' + C.D + '不覆盖已有' + C.R);
  console.log('  ' + C.Y + '10)' + C.R + ' 回滚更新');
  console.log('  ' + C.Y + '11)' + C.R + ' 查看日志' + (pm2Installed() ? '' : C.D + '（未使用 pm2）' + C.R));
  line('退出');
  console.log('  ' + C.Y + '0)' + C.R + ' 退出');
  console.log('');
  console.log('  端口 ' + PORT + '  |  xinjia help 查看命令用法');
}

function interactive() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  function ask() {
    menu();
    rl.question(C.C + '→ 请选择 [0-11]: ' + C.R, function (ans) {
      const k = String(ans || '').trim();
      if (k === '0' || k.toLowerCase() === 'q' || k.toLowerCase() === 'exit') { rl.close(); return; }
      if (k === 'help') { console.log('命令: xinjia start|stop|restart|status|deps|update|plugin|check|fill|rollback|logs'); ask(); return; }
      const fn = ACTIONS[k];
      if (fn) {
        try { fn(); } catch (e) { console.error('失败:', e.message); }
      } else console.log('无效选择，请输入 0-11');
      // 仿 notes：执行完自动返回主菜单（加超时避免 check 卡住导致不返回）
      console.log('');
      ask();
    });
  }
  ask();
}

const cmd = (process.argv[2] || '').toLowerCase();
if (!cmd) interactive();
else if (DIRECT[cmd]) DIRECT[cmd]();
else {
  console.log('星甲娱乐官网 v' + VERSION + ' (端口 ' + PORT + ')');
  console.log('  start|stop|restart|status|deps|update|plugin|check|fill|rollback|logs');
}
