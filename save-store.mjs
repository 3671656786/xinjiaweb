/**
 * 星甲娱乐官网 · 在线体验「按设备码」服务器存档
 * -------------------------------------------------------------
 * · 每个设备码一个独立目录，互不干扰；设备码可换设备使用（数据跟随设备码）
 * · 超过 72 小时无任何「互动」才删除：聊天、上传、下载、清除文件都算互动并续期
 * · 每设备上限 5MB，超出可删除部分域（金币/背包/股票等）或全部
 * · 浏览器 localStorage 永久保留；服务器存档是跨设备可携带备份
 * · 手动上传的文件默认「不自动同步」：需用户手动开启同步后，聊天产生的状态才继续写回服务器
 *
 * 注意：这里存的是体验沙箱的状态快照（JSON），不含任何真实玩家数据。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 基于模块文件定位（不用 process.cwd()）：避免不同启动目录导致存档路径漂移
const SITE_ROOT = path.dirname(fileURLToPath(import.meta.url));
const SAVE_ROOT = path.join(SITE_ROOT, '.cache', 'play-saves');
const TTL_MS = 72 * 60 * 60 * 1000;
const MAX_BYTES = 5 * 1024 * 1024;
const DEVICE_RE = /^[A-Za-z0-9_-]{8,64}$/;
// 聊天记录物理分离：玩法存档 state.json 与聊天记录 chat.json 分开存放
const CHAT_KEY = 'xjyl/聊天记录.json';
// 快捷命令与玩法数据同文件：写在 state.json 的该键下
const QUICK_KEY = 'xjyl/快捷命令.json';
const QUICK_MAX = 50;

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
  // 聊天记录与玩法数据物理分离：state.json 只存玩法，chat.json 只存聊天记录
  const chatPart = state[CHAT_KEY];
  const gameState = Object.assign({}, state);
  delete gameState[CHAT_KEY];
  // 快捷命令与玩法数据同存 state.json：本次快照没带快捷命令时，保留文件里已有的，避免被聊天结果覆盖丢失
  const stateFile = path.join(dir, 'state.json');
  if (gameState[QUICK_KEY] === undefined) {
    const prevState = safeReadJson(stateFile, null);
    if (prevState && prevState[QUICK_KEY] !== undefined) gameState[QUICK_KEY] = prevState[QUICK_KEY];
  }
  const payload = JSON.stringify(gameState);
  const bytes = Buffer.byteLength(payload, 'utf8');
  const chatPayload = chatPart === undefined ? '' : JSON.stringify(chatPart);
  const chatBytes = Buffer.byteLength(chatPayload, 'utf8');
  if (bytes > MAX_BYTES) {
    return { ok: false, error: '玩法存档超过 5MB，请在下方删除部分数据后再试', bytes, maxBytes: MAX_BYTES };
  }
  if (chatBytes > MAX_BYTES) {
    return { ok: false, error: '聊天记录超过 5MB，请删除部分对话后再试', bytes: chatBytes, maxBytes: MAX_BYTES };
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
      chatBytes: chatPart === undefined ? (Number(prev.chatBytes) || 0) : chatBytes,
      manualUpload: o.fromUpload ? true : (prev.manualUpload || false),
      // 手动上传默认不同步；但用户在存档上显式开启后（prev.autoSync=true）保持开启
      autoSync: o.fromUpload ? false : (prev.manualUpload ? !!prev.autoSync : autoSync),
      hasChat: !!(o.hasChat || prev.hasChat)
    };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(stateFile, payload);
    // 聊天记录独立文件：本次未带聊天 key 时保留原有 chat.json（避免聊天云存关闭时误删）
    if (chatPart !== undefined) fs.writeFileSync(path.join(dir, 'chat.json'), chatPayload);
    fs.writeFileSync(metaFile, JSON.stringify(meta));
    return { ok: true, meta };
  } catch (_) {
    return { ok: false, error: '存档写入失败' };
  }
}

/** 读取存档（下载 = 互动，续期 48h） */
export function loadState(deviceId, opts) {
  const dir = deviceDir(deviceId);
  if (!dir) return { ok: false, error: '设备码格式不正确' };
  const metaFile = path.join(dir, 'meta.json');
  const meta = safeReadJson(metaFile, null);
  const raw = safeReadJson(path.join(dir, 'state.json'), null);
  if (!meta || !raw) return { ok: false, error: '没有找到服务器存档' };
  // peek=true：只看用量/过期时间，不续期（避免前端定时刷新把存档永久续命）
  const peek = !!(opts && opts.peek);
  const fresh = peek ? meta : (touch(metaFile) || meta);
  // 聊天记录独立文件：合并回 state 供前端无感读取；同时给出三档大小
  const chatFile = path.join(dir, 'chat.json');
  const chat = fs.existsSync(chatFile) ? safeReadJson(chatFile, undefined) : undefined;
  const merged = Object.assign({}, raw);
  if (chat !== undefined) merged[CHAT_KEY] = chat;
  const dataBytes = Number(fresh.bytes) || 0;
  const chatBytes = Number(fresh.chatBytes) || 0;
  const lastActiveAt = Number(fresh.lastActiveAt) || 0;
  return {
    ok: true,
    state: merged,
    savedAt: Number(fresh.savedAt) || 0,
    lastActiveAt,
    // 过期时间：最后互动 + 72h（前端据此倒计时，精确到秒）
    expiresAt: lastActiveAt ? lastActiveAt + TTL_MS : 0,
    manualUpload: !!fresh.manualUpload,
    autoSync: !!fresh.autoSync,
    expired: false,
    bytes: dataBytes + chatBytes, // 总大小（兼容旧字段）
    dataBytes,                    // 玩法数据大小
    chatBytes,                    // 聊天记录大小
    hasChat: !!fresh.hasChat || chat !== undefined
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

  // 聊天记录已物理分离到 chat.json：scope=chat 直接删该文件，不动玩法 state
  if (scope === 'chat') {
    const chatFile = path.join(dir, 'chat.json');
    let removed = false;
    try { if (fs.existsSync(chatFile)) { fs.unlinkSync(chatFile); removed = true; } } catch (_) {}
    const meta = safeReadJson(metaFile, {});
    meta.chatBytes = 0;
    meta.hasChat = false;
    meta.savedAt = Date.now();
    meta.lastActiveAt = Date.now();
    try { fs.writeFileSync(metaFile, JSON.stringify(meta)); } catch (_) {}
    return { ok: true, scope: 'chat', removed: removed ? ['chat.json'] : [], bytes: 0 };
  }

  const stateFile = path.join(dir, 'state.json');
  const state = safeReadJson(stateFile, null);
  if (!state) return { ok: false, error: '存档数据损坏' };
  const GROUPS = {
    coins: ['金币.json', '存款-星羽.json', '星羽.json', '星核.json'],
    bag: ['星甲背包'],
    stocks: ['股票']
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

/**
 * 单独保存快捷命令：合并写入同一份 state.json（与玩法数据同文件）。
 * 不覆盖玩法数据，也不改 manualUpload / autoSync 标记；修改即视为互动，续期 72h。
 */
export function saveQuick(deviceId, quicks) {
  const dir = deviceDir(deviceId);
  if (!dir) return { ok: false, error: '设备码格式不正确' };
  if (!Array.isArray(quicks)) return { ok: false, error: '快捷命令格式不正确' };
  const list = [];
  for (const q of quicks) {
    if (typeof q !== 'string') continue;
    const v = q.trim().slice(0, 200);
    if (v && list.indexOf(v) === -1 && list.length < QUICK_MAX) list.push(v);
  }
  try {
    ensureRoot();
    fs.mkdirSync(dir, { recursive: true });
    const stateFile = path.join(dir, 'state.json');
    const state = safeReadJson(stateFile, null);
    const next = state && typeof state === 'object' && !Array.isArray(state) ? Object.assign({}, state) : {};
    next[QUICK_KEY] = { [deviceId]: list };
    const payload = JSON.stringify(next);
    const bytes = Buffer.byteLength(payload, 'utf8');
    if (bytes > MAX_BYTES) {
      return { ok: false, error: '玩法存档超过 5MB，请在下方删除部分数据后再试', bytes, maxBytes: MAX_BYTES };
    }
    const metaFile = path.join(dir, 'meta.json');
    const prev = safeReadJson(metaFile, null) || {};
    const now = Date.now();
    fs.writeFileSync(stateFile, payload);
    const meta = {
      deviceId,
      savedAt: now,
      lastActiveAt: now,
      createdAt: Number(prev.createdAt) || now,
      bytes,
      chatBytes: Number(prev.chatBytes) || 0,
      manualUpload: prev.manualUpload || false,
      autoSync: prev.autoSync !== undefined ? !!prev.autoSync : true,
      hasChat: !!prev.hasChat
    };
    fs.writeFileSync(metaFile, JSON.stringify(meta));
    return { ok: true, bytes, quicks: list };
  } catch (_) {
    return { ok: false, error: '快捷命令写入失败' };
  }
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

/** 定时清理：最后一次互动超过 72 小时 → 删除 */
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
