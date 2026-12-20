/**
 * 星甲娱乐官网 · 在线体验沙箱引擎
 * -------------------------------------------------------------
 * 在服务端用 mock ctx 跑沙箱副本插件的指令，玩家数据不落服务器：
 *   · 每次请求创建临时 dataPath，用完即删
 *   · 玩家状态由浏览器 localStorage 持有，随请求带来、随响应带回
 *   · 体验用户固定使用插件出厂最高权限 openid（天然最高权限）
 *   · 屏蔽一切「在线更新 / 令牌 / 重载 / 诊断修复」类指令
 *
 * 模块级单例：插件只 import 一次。因存在全局态（最高权限者、时钟等），
 * 所有请求在 server.js 里通过串行队列调用本模块，不并发。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

// 基于模块文件定位（不用 process.cwd()）：避免不同启动目录导致沙箱/存档路径漂移
const SITE_ROOT = path.dirname(fileURLToPath(import.meta.url));
const SANDBOX_DIR = path.join(SITE_ROOT, 'sandbox');
const PLUGIN_ENTRY = path.join(SANDBOX_DIR, 'index.mjs');
const CHANGELOG_ENTRY = path.join(SANDBOX_DIR, 'lib', 'content', 'changelog', 'index.mjs');
const LICENSE_FILE = path.join(SANDBOX_DIR, 'LICENSE');

// 出厂最高权限者（base.mjs: 默认最高权限者）。不调 plugin_init 时全局值即为它。
const 体验者OPENID = '6E0B188704AC0611617425B687DB9034';
const 体验群 = 'SANDBOX_GROUP';

const MAX_INPUT = 200;
const MAX_STATE_BYTES = 1_500_000; //  localStorage 一般 5MB，留足余量

let pluginMod = null;
let changelog = [];
let version = 'unknown';
let licenses = [];
let licenseMeta = { status: 'unknown', format: 'XJYL-YYYY-NNN' };

// 授权编号格式：XJYL-年份(4位)-序号(3位)，唯一不重复（见 LICENSE 说明）
const LICENSE_RE = /^XJYL-(\d{4})-(\d{3})$/;

export function isLicenseCodeValid(code) {
  return LICENSE_RE.test(String(code || '').trim().toUpperCase());
}

// 从 sandbox/LICENSE 的「已授权清单」表格解析，作为唯一数据源
function parseLicenses() {
  let text;
  try { text = fs.readFileSync(LICENSE_FILE, 'utf8'); } catch (_) { return; }
  const statusMatch = text.match(/当前状态：([^\n]+)/);
  if (statusMatch) licenseMeta.status = statusMatch[1].trim();

  const rows = text.split(/\r?\n/).filter(function (line) {
    return /^\|\s*XJYL-\d{4}-\d{3}\s*\|/.test(line);
  });
  const parsed = rows.map(function (line) {
    const cells = line.split('|').map(function (c) { return c.trim(); }).filter(Boolean);
    return {
      code: cells[0] || '',
      holder: cells[1] || '',
      repo: cells[2] || '',
      date: cells[3] || '',
      note: cells[4] || ''
    };
  }).filter(function (x) { return isLicenseCodeValid(x.code); });

  licenses = parsed;
  licenseMeta.status = parsed.length ? ('已批准 ' + parsed.length + ' 项授权') : '暂无授权';
}

export function getLicenses() {
  return { status: licenseMeta.status, format: licenseMeta.format, list: licenses.slice() };
}

// 校验：格式 + 是否真的在备案表里；未列入的一律未授权
export function verifyLicense(code) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!isLicenseCodeValid(normalized)) {
    return { code: normalized, formatValid: false, authorized: false, reason: '格式不正确' };
  }
  const hit = licenses.find(function (x) { return x.code === normalized; });
  if (!hit) return { code: normalized, formatValid: true, authorized: false, reason: '未列入备案表' };
  return { code: normalized, formatValid: true, authorized: true, reason: '有效授权', entry: hit };
}

/* ------------------------------------------------------------
   初始化：只加载一次沙箱副本
   ------------------------------------------------------------ */
let loadSeq = 0;

export async function initSandbox() {
  // cache-busting：自动更新后用新 query  forc 重新 import，避开 ESM 模块缓存
  loadSeq += 1;
  const q = '?sandbox=1&n=' + loadSeq + '-' + Date.now();
  pluginMod = await import(pathToFileURL(PLUGIN_ENTRY).href + q);
  const logMod = await import(pathToFileURL(CHANGELOG_ENTRY).href + q);
  changelog = Array.isArray(logMod.更新日志) ? logMod.更新日志 : [];
  parseLicenses();

  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(SANDBOX_DIR, 'package.json'), 'utf8'));
    version = String(pkg.version || 'unknown');
  } catch (_) { /* 保留 unknown */ }

  return { version, changelogCount: changelog.length };
}

/** 沙箱副本的当前版本（用于检测更新） */
export function currentSandboxVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(SANDBOX_DIR, 'package.json'), 'utf8'));
    return String(pkg.version || 'unknown');
  } catch (_) { return 'unknown'; }
}

/** 是否正在更新（体验接口据此返回「更新中」） */
let updating = false;
export function isUpdating() { return updating; }
export function setUpdating(v) { updating = !!v; }

export function getSandboxInfo() {
  return { version, changelogCount: changelog.length, playerKey: 体验者OPENID };
}

// 3.5.x 起公告改为结构化字段（说明/新增/优化/调整/修复/升级清单），不再有单一「正文」。
// 官网 /api/changelog 只认 {版本,标题,正文}，这里把结构化字段拼成 Markdown 正文，
// 同时兼容旧格式的 x.正文，避免历史公告展开后空白。
function changelogToMarkdown(x) {
  if (x.正文) return String(x.正文);
  const parts = [];
  if (x.说明) parts.push(String(x.说明));
  const sections = [
    ['新增', x.新增], ['优化', x.优化], ['调整', x.调整],
    ['修复', x.修复], ['升级清单', x.升级清单]
  ];
  for (const [label, value] of sections) {
    const arr = Array.isArray(value) ? value : (value ? [value] : []);
    if (!arr.length) continue;
    parts.push('### ' + label);
    for (const item of arr) parts.push('- ' + String(item));
  }
  return parts.join('\n\n');
}

export function getChangelog() {
  return changelog.map((x) => ({
    版本: String(x.版本 || ''),
    标题: String(x.标题 || x.说明 || ''),
    正文: changelogToMarkdown(x)
  }));
}

/* ------------------------------------------------------------
   指令黑名单：在线更新会改写插件目录，必须拦截
   ------------------------------------------------------------ */
const BLOCK = [
  /更新插件/, /插件更新/, /检查更新/, /更新到最新版/, /更新到\s*v?\d/i,
  /更新版本/, /版本列表/, /历史版本/, /更新公告/,
  /更新源/, /下载源/, /切换下载源/, /更新测速/, /测试所选/,
  /一键ping/i, /测速/, /重载插件/, /插件重载/, /重新加载插件/,
  /设置令牌/, /GitHub令牌/i, /清除令牌/, /令牌/,
  /诊断修复/, /控制台修复/, /覆盖安装/
];

function blockedCommand(text) {
  return BLOCK.some((re) => re.test(text));
}

// 说明：QQ 消息自带的 <qqbot-cmd-input> 按钮全部保留，确保与 QQ 内显示一致。
// 真正的在线更新类指令在点击后由 blockedCommand 拦截，按钮本身仍正常显示。

/* ------------------------------------------------------------
   状态序列化：临时 dataPath 内所有 JSON 文件 → 可放 localStorage 的对象
   ------------------------------------------------------------ */
function snapshotState(dataPath) {
  const out = {};
  function walk(dir, rel) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(abs, r);
      else if (e.isFile() && e.name.endsWith('.json')) {
        try { out[r] = JSON.parse(fs.readFileSync(abs, 'utf8')); } catch (_) { /* 跳过坏文件 */ }
      }
    }
  }
  walk(dataPath, '');
  return out;
}

function restoreState(dataPath, state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return;
  for (const [rel, value] of Object.entries(state)) {
    // 防路径穿越：只允许普通相对路径 + .json
    if (typeof rel !== 'string' || !rel.endsWith('.json')) continue;
    if (rel.includes('..') || rel.includes('\\') || path.isAbsolute(rel)) continue;
    const abs = path.join(dataPath, rel);
    try {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, JSON.stringify(value));
    } catch (_) { /* 忽略单文件失败 */ }
  }
}

/* ------------------------------------------------------------
   跑一条消息：返回 { reply, state, version, blocked }
   ------------------------------------------------------------ */
// 安全化 incomingState：去掉循环引用 / 函数 / undefined，避免插件 JSON.stringify 崩溃
function sanitizeState(input) {
  const seen = new WeakSet();
  function walk(v, depth) {
    if (v == null || typeof v !== 'object') {
      if (typeof v === 'function' || typeof v === 'undefined') return null;
      return v;
    }
    if (depth > 40) return null;
    if (seen.has(v)) return null; // 循环引用 → 断开
    seen.add(v);
    if (Array.isArray(v)) {
      const out = [];
      for (const x of v) out.push(walk(x, depth + 1));
      return out;
    }
    const out = {};
    for (const k of Object.keys(v)) {
      if (!/^[A-Za-z0-9_\u4e00-\u9fa5./-]{1,120}$/.test(k)) continue; // 防恶意 key
      out[k] = walk(v[k], depth + 1);
    }
    seen.delete(v);
    return out;
  }
  try { return walk(input && typeof input === 'object' ? input : {}, 0); }
  catch (_) { return {}; }
}

export async function play(inputText, incomingState) {
  if (!pluginMod) throw new Error('沙箱未初始化');
  incomingState = sanitizeState(incomingState);
  const text = String(inputText || '').trim().slice(0, MAX_INPUT);
  if (!text) return { reply: '请输入指令，例如：星甲菜单', state: incomingState || {}, version };

  // 链接会触发「群自动解析」消耗外部请求，体验区直接拦掉
  if (/https?:\/\//i.test(text)) {
    return { reply: '在线体验不支持解析外部链接，请输入普通指令。', state: incomingState || {}, version };
  }

  // 统一补「星甲」前缀，贴近群内真实用法
  const content = /^星甲/.test(text) ? text : ('星甲' + text);

  if (blockedCommand(content)) {
    return {
      reply: '出于安全考虑，在线体验不开放「在线更新 / 令牌 / 重载 / 诊断修复」类功能。\n\n历史公告请查看官网「更新公告」专区。',
      state: incomingState || {}, version, blocked: true
    };
  }

  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'xjyl-play-'));
  const dataPath = path.join(base, 'GF-plugin-xjyl');

  try {
    fs.mkdirSync(dataPath, { recursive: true });
    restoreState(dataPath, incomingState);

    // 预置绑定反查：绕过强制绑定闸门，使用户可直接体验业务指令
    const bindFile = path.join(dataPath, 'tc', '游戏数据', '群管', '绑定反查.json');
    fs.mkdirSync(path.dirname(bindFile), { recursive: true });
    fs.writeFileSync(bindFile, JSON.stringify({ [体验者OPENID]: { qq: '10001' } }));

    const sent = [];
    const ctx = makeCtx(dataPath, sent);

    const event = {
      t: 'GROUP_AT_MESSAGE_CREATE',
      id: 'SIM' + Date.now() + Math.random().toString(36).slice(2, 8),
      content,
      group_openid: 体验群,
      timestamp: Math.floor(Date.now() / 1000),
      author: { member_openid: 体验者OPENID, username: '体验用户' }
    };

    await pluginMod.plugin_onmessage(ctx, event);
    return collectResult(sent, dataPath);
  } finally {
    try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) { /* 忽略 */ }
  }
}

// 模拟点击 QQ 键盘按钮（回调型 type=1）：构造 INTERACTION_CREATE 事件交给插件 plugin_onevent
export async function playAction(buttonData, buttonId, incomingState) {
  if (!pluginMod) throw new Error('沙箱未初始化');
  incomingState = sanitizeState(incomingState);
  const data = String(buttonData || '').slice(0, 200);
  const id = String(buttonId || '').slice(0, 64);
  if (!data && !id) return { reply: '按钮参数无效', state: incomingState || {}, version };
  if (!pluginMod.plugin_onevent) return { reply: '该按钮当前不可用', state: incomingState || {}, version };

  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'xjyl-play-'));
  const dataPath = path.join(base, 'GF-plugin-xjyl');

  try {
    fs.mkdirSync(dataPath, { recursive: true });
    restoreState(dataPath, incomingState);
    const bindFile = path.join(dataPath, 'tc', '游戏数据', '群管', '绑定反查.json');
    fs.mkdirSync(path.dirname(bindFile), { recursive: true });
    fs.writeFileSync(bindFile, JSON.stringify({ [体验者OPENID]: { qq: '10001' } }));

    const sent = [];
    const ctx = makeCtx(dataPath, sent);
    const iid = 'SIMI' + Date.now() + Math.random().toString(36).slice(2, 6);
    const event = {
      t: 'INTERACTION_CREATE',
      id: iid,
      group_openid: 体验群,
      timestamp: Math.floor(Date.now() / 1000),
      data: {
        chat_type: 1,
        scene: 'group',
        group_openid: 体验群,
        resolved: { button_data: data, button_id: id, user_openid: 体验者OPENID, member_openid: 体验者OPENID }
      },
      author: { user_openid: 体验者OPENID, member_openid: 体验者OPENID, username: '体验用户' }
    };

    await pluginMod.plugin_onevent(ctx, event);
    return collectResult(sent, dataPath);
  } finally {
    try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) { /* 忽略 */ }
  }
}

function makeCtx(dataPath, sent) {
  return {
    dataPath,
    configPath: path.join(dataPath, 'config.json'),
    pluginPath: SANDBOX_DIR,
    pluginName: 'GF-plugin-xjyl',
    adapterName: 'qq-official',
    logger: { log() {}, debug() {}, info() {}, warn() {}, error() {} },
    actions: {
      call: async (p, params) => {
        sent.push({ p, params });
        return { id: 'SIM' + (sent.length + 1), timestamp: Date.now() };
      }
    },
    // mock router：记录插件注册的路由（含管理控制台入口 /gfmk/admin），使入口探测可用
    router: {
      _routes: [],
      get(p) { this._routes.push({ method: 'GET', path: String(p) }); },
      post(p) { this._routes.push({ method: 'POST', path: String(p) }); },
      put(p) { this._routes.push({ method: 'PUT', path: String(p) }); },
      delete(p) { this._routes.push({ method: 'DELETE', path: String(p) }); },
      page(p) { this._routes.push({ method: 'PAGE', path: String(p) }); }
    },
    NapCatConfig: { text: () => ({}), number: () => ({}), boolean: () => ({}), array: () => [] },
    pluginManager: {},
    frameworkEnv: {
      frameworkId: 'kakake', frameworkVersion: '0.6.8', protocol: 'qq_official',
      projectRoot: process.cwd(), adminHost: '127.0.0.1', adminPort: 8787, ob11Mode: 'http'
    }
  };
}

// 从 send 记录里取最后一条有正文的消息，同时带回它附带的 keyboard（QQ 底部按钮）
function collectResult(sent, dataPath) {
  let reply = '';
  let keyboard = null;
  for (let i = sent.length - 1; i >= 0; i--) {
    const p = sent[i] && sent[i].params;
    if (!p) continue;
    if (p.markdown && typeof p.markdown.content === 'string' && p.markdown.content) {
      reply = p.markdown.content; keyboard = p.keyboard || null; break;
    }
    if (typeof p.content === 'string' && p.content) {
      reply = p.content; keyboard = p.keyboard || null; break;
    }
  }
  if (!reply) reply = '这条指令暂时没有返回内容，可以试试「星甲菜单」。';
  // 在线体验环境不渲染图片：过滤「图片功能未开启 / sharp 依赖 / 去控制台开启」等误导提示
  reply = String(reply).split(/\r?\n/).filter(function (line) {
    return !/(图片功能未开启|无法发送图片|sharp\s*依赖|前往插件控制台开启图片|图片渲染.*不可用)/i.test(line);
  }).join('\n').replace(/\n{3,}/g, '\n\n');

  const state = snapshotState(dataPath);
  const bytes = Buffer.byteLength(JSON.stringify(state), 'utf8');
  if (bytes > MAX_STATE_BYTES) {
    return { reply: '体验数据已超出浏览器缓存上限，请重置体验会话。', state: {}, version, overflow: true };
  }
  const out = { reply, state, version };
  if (keyboard) out.keyboard = keyboard;
  return out;
}
