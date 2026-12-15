/**
 * 星甲娱乐官网 · 在线体验「按设备码」服务器存档
 * -------------------------------------------------------------
 * · 每个设备码一个独立目录，互不干扰；设备码可换设备使用（数据跟随设备码）
 * · 超过 48 小时无任何「互动」才删除：聊天、上传、下载、清除文件都算互动并续期
 * · 每设备上限 5MB，超出可删除部分域（金币/背包/股票等）或全部
 * · 浏览器 localStorage 永久保留；服务器存档是跨设备可携带备份
 * · 手动上传的文件默认「不自动同步」：需用户手动开启同步后，聊天产生的状态才继续写回服务器
 *
 * 注意：这里存的是体验沙箱的状态快照（JSON），不含任何真实玩家数据。
 */

import fs from 'node:fs';
import path from 'node:path';

const SAVE_ROOT = path.join(process.cwd(), '.cache', 'play-saves');
const TTL_MS = 48 * 60 * 60 * 1000;
const MAX_BYTES = 5 * 1024 * 1024;
const DEVICE_RE = /^[A-Za-z0-9_-]{8,64}$/;

function deviceDir(deviceId) {
  if (!DEVICE_RE.test(String(deviceId || ''))) return null;
  return path.join(SAVE_ROOT, deviceId);
}

function safeReadJson(file, fb) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fb; }
}

function ensureRoot() {
  try { fs.mkdirSync(SAVE_ROOT, { recursive: true }); } catch (_) {}
}

function touch(metaFile) {
  try {
    const meta = safeReadJson(metaFile, null);
    if (!meta) return null;
    meta.lastActiveAt = Date.now(); // 互动续期
    fs.writeFileSync(metaFile, JSON.stringify(meta));
    return meta;
  } catch (_) { return null; }
}

/**
 * 保存/覆盖存档。
 * @param {string} deviceId 设备码
 * @param {object} state 状态快照 { relPath: jsonValue }
 * @param {object} opts { interactive:boolean, autoSync:boolean }
 *   interactive=true 表示本次是「互动」（聊天/上传）→ 续期
 *   autoSync=false 且已存在手动上传存档时，聊天结果不覆盖服务器（需用户手动开启同步）
 */
export function saveState(deviceId, state, opts) {
  const dir = deviceDir(deviceId);
  if (!dir) return { ok: false, error: '设备码格式不正确' };
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return { ok: false, error: '存档数据格式不正确' };
  }
  const payload = JSON.stringify(state);
  const bytes = Buffer.byteLength(payload, 'utf8');
  if (bytes > MAX_BYTES) {
    return { ok: false, error: '存档超过 5MB，请在下方删除部分数据后再试', bytes, maxBytes: MAX_BYTES };
  }
  const o = opts && typeof opts === 'object' ? opts : (typeof opts === 'boolean' ? { interactive: opts } : {});
  const interactive = o.interactive !== false;
  const autoSync = o.autoSync !== false;

  try {
    ensureRoot();
    const metaFile = path.join(dir, 'meta.json');
    const prev = safeReadJson(metaFile, {});
    // 手动上传且未开启同步：聊天产生的自动存档不覆盖服务器内容
    if (prev.manualUpload && !prev.autoSync && !o.fromUpload) {
      return { ok: true, skipped: true, meta: prev, reason: '手动上传的存档未开启同步' };
    }
    const now = Date.now();
    const meta = {
      deviceId,
      savedAt: now,
      lastActiveAt: interactive ? now : (Number(prev.lastActiveAt) || now),
      createdAt: Number(prev.createdAt) || now,
      bytes,
      manualUpload: o.fromUpload ? true : (prev.manualUpload || false),
      // 手动上传默认不同步；但用户在存档上显式开启后（prev.autoSync=true）保持开启
      autoSync: o.fromUpload ? false : (prev.manualUpload ? !!prev.autoSync : autoSync),
      hasChat: !!(o.hasChat || prev.hasChat)
    };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'state.json'), payload);
    fs.writeFileSync(metaFile, JSON.stringify(meta));
    return { ok: true, meta };
  } catch (_) {
    return { ok: false, error: '存档写入失败' };
  }
}

/** 读取存档（下载 = 互动，续期 48h） */
export function loadState(deviceId) {
  const dir = deviceDir(deviceId);
  if (!dir) return { ok: false, error: '设备码格式不正确' };
  const metaFile = path.join(dir, 'meta.json');
  const meta = safeReadJson(metaFile, null);
  const raw = safeReadJson(path.join(dir, 'state.json'), null);
  if (!meta || !raw) return { ok: false, error: '没有找到服务器存档' };
  const fresh = touch(metaFile) || meta;
  return {
    ok: true,
    state: raw,
    savedAt: Number(fresh.savedAt) || 0,
    lastActiveAt: Number(fresh.lastActiveAt) || 0,
    manualUpload: !!fresh.manualUpload,
    autoSync: !!fresh.autoSync,
    expired: false,
    bytes: Number(fresh.bytes) || 0,
    hasChat: !!fresh.hasChat
  };
}

/** 删除存档：scope=all 全部 / coins / bag / stocks / chat；清除 = 互动，续期 */
export function deleteState(deviceId, scope) {
  const dir = deviceDir(deviceId);
  if (!dir) return { ok: false, error: '设备码格式不正确' };
  if (!fs.existsSync(dir)) return { ok: false, error: '没有找到服务器存档' };
  const metaFile = path.join(dir, 'meta.json');

  if (scope === 'all') {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    return { ok: true, scope: 'all', removed: [] };
  }

  const stateFile = path.join(dir, 'state.json');
  const state = safeReadJson(stateFile, null);
  if (!state) return { ok: false, error: '存档数据损坏' };
  const GROUPS = {
    coins: ['金币.json', '存款-星羽.json', '星羽.json', '星核.json'],
    bag: ['星甲背包'],
    stocks: ['股票'],
    chat: ['最近消息.json']
  };
  const keys = GROUPS[scope];
  if (!keys) return { ok: false, error: '不支持的删除范围' };

  const removed = [];
  Object.keys(state).forEach((rel) => {
    if (keys.some((k) => rel.indexOf(k) !== -1)) { delete state[rel]; removed.push(rel); }
  });
  try {
    const payload = JSON.stringify(state);
    fs.writeFileSync(stateFile, payload);
    const meta = safeReadJson(metaFile, {});
    meta.bytes = Buffer.byteLength(payload, 'utf8');
    meta.savedAt = Date.now();
    meta.lastActiveAt = Date.now(); // 清除文件也算互动
    fs.writeFileSync(metaFile, JSON.stringify(meta));
  } catch (_) {
    return { ok: false, error: '删除后写回失败' };
  }
  return { ok: true, scope, removed, bytes: Number(safeReadJson(metaFile, {}).bytes) || 0 };
}

/** 用户手动开启/关闭同步（手动上传的存档专用） */
export function setAutoSync(deviceId, enabled) {
  const dir = deviceDir(deviceId);
  if (!dir) return { ok: false, error: '设备码格式不正确' };
  const metaFile = path.join(dir, 'meta.json');
  const meta = safeReadJson(metaFile, null);
  if (!meta) return { ok: false, error: '没有找到服务器存档' };
  meta.autoSync = !!enabled;
  meta.lastActiveAt = Date.now();
  fs.writeFileSync(metaFile, JSON.stringify(meta));
  return { ok: true, autoSync: meta.autoSync };
}

/** 定时清理：最后一次互动超过 48 小时 → 删除 */
export function cleanupExpired() {
  let removed = 0;
  try {
    ensureRoot();
    const now = Date.now();
    for (const name of fs.readdirSync(SAVE_ROOT)) {
      const dir = path.join(SAVE_ROOT, name);
      if (!DEVICE_RE.test(name)) continue;
      let st;
      try { st = fs.statSync(dir); } catch (_) { continue; }
      if (!st.isDirectory()) continue;
      const meta = safeReadJson(path.join(dir, 'meta.json'), null);
      if (!meta) continue;
      const last = Number(meta.lastActiveAt) || Number(meta.savedAt) || 0;
      if (last && now - last > TTL_MS) {
        try { fs.rmSync(dir, { recursive: true, force: true }); removed++; } catch (_) {}
      }
    }
  } catch (_) {}
  return removed;
}

export const SAVE_LIMITS = { ttlMs: TTL_MS, maxBytes: MAX_BYTES };
