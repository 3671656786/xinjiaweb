// scripts/control.js —— 网站运维控制中心（Windows / Linux 共用）
// 由 xinjia 系统命令 / onekey.sh / onekey.bat 调用
// 用法：node scripts/control.js start|stop|restart|status|update|check|logs|help
'use strict';
const path = require('path');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT = parseInt(process.env.PORT, 10) || (function () {
  try {
    const m = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').match(/^\s*PORT\s*=\s*(\d+)/m);
    return m ? +m[1] : 16328;
  } catch (_) { return 16328; }
})();
const NAME = 'xinjiaweb';

function run(cmd, args, opts) {
  return spawnSync(cmd, args, Object.assign({ cwd: ROOT, encoding: 'utf8', shell: false, windowsHide: true }, opts || {}));
}
function need(cmd) { return run('node', ['-e', '0']).status === 0 && spawnSync(cmd, ['--version'], { shell: false, windowsHide: true }).status === 0; }
function pm2Installed() { return need('pm2'); }
function portBusy() {
  const r = run('node', ['-e', `const n=require('net');const s=n.createServer();s.once('error',()=>process.exit(1));s.once('listening',()=>{s.close();process.exit(0)});s.listen(${PORT},'127.0.0.1')`]);
  return r.status !== 0;
}
function help() {
  console.log(`星甲娱乐官网 v${require('../package.json').version} (端口 ${PORT})`);
  console.log('  start   启动服务');
  console.log('  stop    停止服务');
  console.log('  restart 重启服务');
  console.log('  status  查看状态（含实时更新检测）');
  console.log('  update  拉取最新源码并更新');
  console.log('  check   检查是否有新版本');
  console.log('  logs    查看 pm2 日志（若使用 pm2）');
}

const cmd = (process.argv[2] || 'help').toLowerCase();
switch (cmd) {
  case 'start':
    if (portBusy()) { console.log(`端口 ${PORT} 已被占用，跳过启动`); break; }
    if (pm2Installed()) { console.log(String(run('pm2', ['start', 'ecosystem.config.js']).stdout || '')); }
    else { const c = spawn(process.execPath, ['server-pm2.js'], { cwd: ROOT, detached: true, stdio: 'ignore' }); c.unref(); console.log('已后台启动 PID', c.pid); }
    break;
  case 'stop':
    if (pm2Installed()) console.log(String(run('pm2', ['stop', NAME]).stdout || ''));
    else { const p = spawnSync('taskkill', ['/F', '/IM', 'node.exe'], { windowsHide: true }); if (p.status !== 0) spawnSync('pkill', ['-f', 'server-pm2.js']); console.log('已停止'); }
    break;
  case 'restart':
    if (pm2Installed()) console.log(String(run('pm2', ['restart', NAME]).stdout || ''));
    else { console.log('请先 stop 再 start'); }
    break;
  case 'status':
    console.log('端口占用:', portBusy() ? '是（服务可能运行中）' : '否（服务未运行）');
    if (pm2Installed()) console.log(String(run('pm2', ['status', NAME]).stdout || ''));
    // 实时更新检测
    const r = run(process.execPath, ['scripts/auto-update.js', 'check']);
    console.log(String(r.stdout || r.stderr || '').trim());
    break;
  case 'update':
    const u = run(process.execPath, ['scripts/auto-update.js', 'pull']);
    console.log(String(u.stdout || u.stderr || '').trim());
    console.log('更新完成，可执行 xinjia restart 重启');
    break;
  case 'check':
    const c = run(process.execPath, ['scripts/auto-update.js', 'check']);
    console.log(String(c.stdout || c.stderr || '').trim());
    break;
  case 'logs':
    if (pm2Installed()) console.log(String(run('pm2', ['logs', NAME, '--lines', '30']).stdout || '').slice(-4000));
    else { const f = path.join(ROOT, 'logs', 'start.log'); console.log(fs.existsSync(f) ? fs.readFileSync(f, 'utf8').slice(-4000) : '无日志文件'); }
    break;
  default: help();
}
