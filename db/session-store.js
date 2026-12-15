// db/session-store.js
// 独立持久化 Session Store（独立文件 sessions.json，与业务数据分离）
//
// 目标：管理员登录态不随进程重启丢失；不依赖原生模块，Node 18+ / Windows / Linux 通用。
// 采用原子写入（临时文件 + rename）避免并发写坏文件；定时清理过期会话。

'use strict';
const path = require('path');
const fs = require('fs');
const session = require('express-session');

class JsonSessionStore extends session.Store {
  constructor(options) {
    super();
    options = options || {};
    this.ttlMs = options.ttlMs || 24 * 60 * 60 * 1000;
    this.file = options.file || path.join(__dirname, '..', 'sessions.json');
    this.data = {};
    try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); } catch (_) {}
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw && typeof raw === 'object') this.data = raw;
    } catch (_) { this.data = {}; }
    this._dirty = false;
    this._writing = false;
    this._timer = setInterval(() => { this.prune(); this.flush(); }, 60 * 1000);
    if (this._timer.unref) this._timer.unref();
    this.prune();
  }
  _flush() {
    if (this._writing || !this._dirty) return;
    this._writing = true;
    const tmp = this.file + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(this.data), 'utf8');
      fs.renameSync(tmp, this.file);
      this._dirty = false;
    } catch (_) { try { fs.unlinkSync(tmp); } catch (__) {} }
    finally { this._writing = false; }
  }
  flush() { this._flush(); }
  _expiresOf(sess) {
    const c = sess && sess.cookie;
    if (c && c.expires) {
      const t = new Date(c.expires).getTime();
      if (!isNaN(t)) return t;
    }
    return Date.now() + this.ttlMs;
  }
  get(sid, cb) {
    try {
      const row = this.data[sid];
      if (!row) return cb(null, null);
      if (Number(row.expiresAt) <= Date.now()) {
        delete this.data[sid]; this._dirty = true; this._flush();
        return cb(null, null);
      }
      let sess = null;
      try { sess = JSON.parse(row.data); } catch (_) { return cb(null, null); }
      cb(null, sess);
    } catch (e) { cb(e); }
  }
  set(sid, sess, cb) {
    try {
      this.data[sid] = { data: JSON.stringify(sess), expiresAt: this._expiresOf(sess) };
      this._dirty = true; this._flush();
      cb && cb(null);
    } catch (e) { cb && cb(e); }
  }
  touch(sid, sess, cb) {
    try {
      if (this.data[sid]) { this.data[sid].expiresAt = this._expiresOf(sess); this._dirty = true; this._flush(); }
      cb && cb(null);
    } catch (e) { cb && cb(e); }
  }
  destroy(sid, cb) {
    try { delete this.data[sid]; this._dirty = true; this._flush(); cb && cb(null); }
    catch (e) { cb && cb(e); }
  }
  prune() {
    let n = 0;
    const now = Date.now();
    for (const k of Object.keys(this.data)) {
      if (Number(this.data[k].expiresAt) <= now) { delete this.data[k]; n++; }
    }
    if (n) { this._dirty = true; this._flush(); }
    return n;
  }
  length(cb) { cb(null, Object.keys(this.data).length); }
  clear(cb) { this.data = {}; this._dirty = true; this._flush(); cb && cb(null); }
  close() { try { clearInterval(this._timer); this._flush(); } catch (_) {} }
}

module.exports = JsonSessionStore;
