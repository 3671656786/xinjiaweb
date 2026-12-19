// scripts/respawn.js —— 管理员重启后的守护拉起脚本（仿 notes）
// 由 /api/admin/restart 触发：轮询端口释放后再拉起 server.js，避免 EADDRINUSE。
// 用法：node scripts/respawn.js [--port 16328]
'use strict';
const net = require('net');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ENTRY = path.join(ROOT, 'server.js');
const LOG_DIR = path.join(ROOT, 'logs');
try { fs.mkdirSync(LOG_DIR, { recursive: true }); } catch (_) {}
const LOG_FILE = path.join(LOG_DIR, 'restart.log');

function log(msg) {
  const line = '[' + new Date().toISOString() + '] ' + msg + '\n';
  try { fs.appendFileSync(LOG_FILE, line); } catch (_) {}
  try { process.stdout.write(line); } catch (_) {}
}
function parsePort() {
  const i = process.argv.indexOf('--port');
  if (i > -1 && process.argv[i + 1]) return parseInt(process.argv[i + 1], 10) || 16328;
  return parseInt(process.env.PORT, 10) || 16328;
}
const PORT = parsePort();
function isPortFree(port) {
  return new Promise(function (resolve) {
    const srv = net.createServer();
    srv.once('error', function () { resolve(false); });
    srv.once('listening', function () { srv.close(function () { resolve(true); }); });
    try { srv.listen(port, '127.0.0.1'); } catch (e) { resolve(false); }
  });
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

(async function main() {
  log('respawn: 等待端口 ' + PORT + ' 释放…');
  let free = false;
  for (let i = 0; i < 40; i++) { // 最多 20 秒
    free = await isPortFree(PORT);
    if (free) break;
    await sleep(500);
  }
  if (!free) { log('respawn: 端口 20s 未释放，放弃拉起'); process.exit(1); }
  const out = fs.openSync(LOG_FILE, 'a');
  const child = spawn(process.execPath, [ENTRY], {
    cwd: ROOT, detached: true, stdio: ['ignore', out, out], env: process.env
  });
  child.unref();
  log('respawn: 已拉起 server.js PID=' + child.pid);
  process.exit(0);
})().catch(function (e) { log('respawn: 失败 ' + e.message); process.exit(1); });
