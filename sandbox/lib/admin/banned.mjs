// lib/admin/banned.mjs —— 群管功能迁移 4：违禁管理（源自钙妻插件 wjgl，2026-12-19 迁移）
// 适配星甲：指令全中文并带「星甲」前缀；黑白混排 UI（选项一次列齐）；dget/dset 数据层；
// 禁言/撤回复用 qq.mjs 公共函数；待验成员豁免复用 verify.mjs 的取会话；
// 融合：兼容星甲旧「违禁词.json」单库（首次读取导入为模糊词），老用户不丢数据。
import { S, dget, dset, 最高权限者 } from "./../core/base.mjs?v=v1797591139340";
import { reply, row, btn, 蓝字, delMsg, 禁言 } from "./../core/qq.mjs?v=v1797591139340";
import { isGm, uid, P } from "./../core/util.mjs?v=v1797591139340";
import { 是白名单 } from "./blacklist.mjs?v=v1797591139340";
import { 取会话 } from "./verify.mjs?v=v1797591139340";

const 档 = "游戏数据/群管/违禁管理.json";
const 旧档 = "游戏数据/群管/违禁词.json";   // 星甲旧单库，兼容导入
const 方式集 = ["撤回", "禁言", "撤回+禁言"];
const 默认 = () => ({ 开: false, 方式: "撤回", 禁言秒: 600, 模糊: [], 精准: [] });

const 夹 = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const 数 = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
function 词表(v) {
  const arr = Array.isArray(v) ? v : []; const out = [];
  for (const w of arr) { const s = S(w).trim(); if (s && out.indexOf(s) < 0) out.push(s); }
  return out.slice(0, 200);
}
function 规整(v) {
  const o = v && typeof v === "object" ? v : {};
  return {
    开: o.开 === true || o.开 === "开",
    方式: 方式集.indexOf(String(o.方式)) >= 0 ? String(o.方式) : "撤回",
    禁言秒: 夹(数(o.禁言秒, 600), 60, 86400),
    模糊: 词表(o.模糊),
    精准: 词表(o.精准)
  };
}

// 读配置：新档不存在时，把旧「违禁词.json」的词导入模糊库（一次性迁移，不丢老数据）
export function 读配置(ctx, gid) {
  const 原 = dget(ctx, 档, String(gid), null);
  if (原 && typeof 原 === "object") return 规整(原);
  const 旧 = dget(ctx, 旧档, String(gid), null);
  const 旧词 = 词表(旧);
  if (旧词.length) {
    const c = 默认(); c.模糊 = 旧词;
    dset(ctx, 档, String(gid), c);   // 落盘，完成迁移
    return c;
  }
  return 默认();
}
function 改配置(ctx, gid, fn) { const c = 读配置(ctx, gid); fn(c); dset(ctx, 档, String(gid), 规整(c)); return c; }

/* ---------- 权限 / 豁免 ---------- */
function 是我主人(ctx, ev) {
  const 本号 = S((ev && ev.author && (ev.author.member_openid || ev.author.user_openid)) || uid(ev));
  if (!本号) return false;
  if (本号 === S(最高权限者)) return true;
  const 名单 = dget(ctx, P.主人名单, "列表", []);
  return Array.isArray(名单) && 名单.indexOf(本号) >= 0;
}
function 是主人号(ctx, u) {
  if (!u) return false;
  if (u === S(最高权限者)) return true;
  const 名单 = dget(ctx, P.主人名单, "列表", []);
  return Array.isArray(名单) && 名单.indexOf(u) >= 0;
}

/* ---------- 菜单（选项一次列齐，当前项 ✓）---------- */
const 令 = (显示, 指令) => 蓝字(指令, 显示);
export function 违禁菜单(ctx, gid) {
  const c = 读配置(ctx, gid); const o = [];
  const 列 = (当前, 集合, 前缀, 显示 = (x) => x) => 集合.map((x) => 令((x === 当前 ? "✓" : "") + 显示(x), 前缀 + x)).join(" · ");
  o.push("## 违禁管理", "> " + (c.开 ? "🟢 运行中" : "🔴 已关闭") + " · 点蓝字直接设置", "");
  o.push("**▍总开关**", "> " + 列(c.开 ? "开" : "关", ["开", "关"], "违禁开关", (x) => x === "开" ? "开启" : "关闭"), "");
  const 方式令 = [["撤回", "撤回"], ["禁言", "禁言"], ["撤回+禁言", "全处理"]];
  o.push("**▍处理方式**", "> " + 方式令.map(([显示, 令名]) => 令((c.方式 === 显示 ? "✓" : "") + 显示, "违禁方式" + 令名)).join(" · "), "");
  o.push("**▍禁言时长（分）**", "> " + [5, 10, 30, 60].map((n) => 令((n === c.禁言秒 / 60 ? "✓" : "") + n, "违禁禁言" + n)).join(" · "), "");
  o.push("**▍模糊词库（包含即命中，" + c.模糊.length + " 个）**",
    "> " + 令("新增", "违禁添加模糊") + " · " + 令("列表", "违禁列表") + " · " + 令("删除", "违禁删除模糊") + " · " + 令("清空", "违禁清空模糊"));
  o.push("**▍精准词库（完全相等才命中，" + c.精准.length + " 个）**",
    "> " + 令("新增", "违禁添加精准") + " · " + 令("列表", "违禁列表") + " · " + 令("删除", "违禁删除精准") + " · " + 令("清空", "违禁清空精准"), "");
  o.push("**▍查看**", "> " + 令("词库", "违禁列表") + " · " + 令("功能介绍", "违禁介绍") + " · " + 令("恢复默认", "违禁重置"));
  return o.join("\n");
}

async function 发菜单(ctx, t, gid) {
  await reply(ctx, t, 违禁菜单(ctx, gid), {
    标题: "🚫 违禁管理",
    行组: [row(btn("wj1", "群管帮助", "群管帮助"), btn("wj2", "禁发管理", "禁发管理"))]
  });
}
async function 发词库(ctx, t, gid) {
  const c = 读配置(ctx, gid);
  const 段 = (标题, 列) => ["> **" + 标题 + "（" + 列.length + "）**", ...(列.length ? 列.slice(0, 30).map((w, i) => "> " + (i + 1) + ". " + w) : ["> （暂无）"]), ">"];
  await reply(ctx, t, [
    "## 违禁词库 · 共 " + (c.模糊.length + c.精准.length) + " 个", "",
    ...段("精准（完全匹配）", c.精准), ...段("模糊（包含匹配）", c.模糊),
    "> 添加：`星甲违禁添加模糊 词` / `星甲违禁添加精准 词`"
  ].join("\n"), { 标题: "🚫 违禁词库" });
}
const 介绍 = [
  "## 违禁管理 · 功能介绍",
  "按词库检测群消息，命中后按处理方式处置。",
  "",
  "**双词库**：模糊（包含即命中）/ 精准（整段相等才命中）",
  "**处理方式**：撤回 / 禁言 / 撤回+禁言（默认撤回，禁言默认 10 分钟）",
  "",
  "**指令**：",
  "> `星甲违禁添加模糊 词` / `星甲违禁添加精准 词`",
  "> `星甲违禁删除模糊 词` / `星甲违禁删除精准 词`",
  "> `星甲违禁清空模糊` / `星甲违禁清空精准`",
  "> `星甲违禁方式撤回/禁言/全处理` · `星甲违禁禁言 10`",
  "",
  "> 管理员 / 群主 / 机器人 / 主人 / 待验成员不处理；机器人须是本群管理员。"
].join("\n");

/* ---------- 指令 ---------- */
export async function 违禁指令(ctx, ses, m) {
  const t = ses && ses.目标, ev = ses && ses.event;
  const gid = S(t && t.group_openid);
  if (!gid || !t || t.scope !== "group") return false;
  if (!/^违禁/.test(m)) return false;
  const 余 = m.slice(2).replace(/^[\s#：:]+/, "").trim();
  const compact = 余.replace(/\s+/g, "");
  const 可管理 = isGm(ev) || 是我主人(ctx, ev);
  if (!compact || compact === "菜单" || compact === "管理" || compact === "系统") { await 发菜单(ctx, t, gid); return true; }
  if (compact === "介绍" || compact === "功能介绍") { await reply(ctx, t, 介绍, { 标题: "🚫 违禁介绍" }); return true; }
  if (compact === "列表" || compact === "词库" || compact === "违禁词" || compact === "违禁词列表") { await 发词库(ctx, t, gid); return true; }
  if (!可管理) return true;
  if (compact === "开关开" || compact === "开关关") { 改配置(ctx, gid, (c) => { c.开 = compact.endsWith("开"); }); await 发菜单(ctx, t, gid); return true; }
  if (compact === "方式全处理") { 改配置(ctx, gid, (c) => { c.方式 = "撤回+禁言"; }); await 发菜单(ctx, t, gid); return true; }
  if (方式集.indexOf(compact) >= 0) { 改配置(ctx, gid, (c) => { c.方式 = compact; }); await 发菜单(ctx, t, gid); return true; }
  if (compact === "方式切换") {
    const c = 读配置(ctx, gid); const 下 = 方式集[(方式集.indexOf(c.方式) + 1) % 方式集.length];
    改配置(ctx, gid, (x) => { x.方式 = 下; }); await 发菜单(ctx, t, gid); return true;
  }
  { const z = 余.match(/^禁言\s*(\d+)$/); if (z) { const n = 夹(数(z[1], 10), 1, 1440); 改配置(ctx, gid, (c) => { c.禁言秒 = n * 60; }); await 发菜单(ctx, t, gid); return true; } }
  if (compact === "重置") { 改配置(ctx, gid, (c) => Object.assign(c, 默认())); await 发菜单(ctx, t, gid); return true; }

  // 词库增删：添加/删除 + 模糊/精准 + 词
  const 清 = 余.match(/^(?:清空|清除)(模糊|精准)?(?:词|词库)?$/);
  if (清) {
    const 域 = 清[1] === "精准" ? "精准" : 清[1] === "模糊" ? "模糊" : "模糊";
    改配置(ctx, gid, (c) => { c[域] = []; });
    await reply(ctx, t, "✓ 已清空" + (域 === "精准" ? "精准" : "模糊") + "词库", { 标题: "🚫 违禁管理" }); return true;
  }
  const 增 = 余.match(/^(添加|新增|增加|删除|取消|减少)(模糊|精准)?(?:词|违禁词)?\s*([\s\S]*)$/);
  if (增) {
    const 加 = 增[1] === "添加" || 增[1] === "新增" || 增[1] === "增加";
    const 域 = 增[2] === "精准" ? "精准" : "模糊";
    const 词 = S(增[3]).trim();
    if (!词) { await reply(ctx, t, "✕ 词不能为空 · 例：`星甲违禁添加" + (域 === "精准" ? "精准" : "模糊") + " 广告`", { 标题: "🚫 违禁管理" }); return true; }
    const c = 读配置(ctx, gid); const 有 = c[域].indexOf(词) >= 0;
    if (加 && 有) { await reply(ctx, t, "✕ " + 域 + "词库里已有：「" + 词 + "」", { 标题: "🚫 违禁管理" }); return true; }
    if (!加 && !有) { await reply(ctx, t, "✕ " + 域 + "词库里没有：「" + 词 + "」", { 标题: "🚫 违禁管理" }); return true; }
    改配置(ctx, gid, (x) => { x[域] = 加 ? [...x[域], 词] : x[域].filter((w) => w !== 词); });
    await reply(ctx, t, "✓ 已" + (加 ? "加入" : "删除") + (域 === "精准" ? "精准" : "模糊") + "词库：「" + 词 + "」", { 标题: "🚫 违禁管理" }); return true;
  }
  await reply(ctx, t, "✕ 没有这个指令 · 发 **星甲违禁管理** 看菜单", { 标题: "🚫 违禁管理" });
  return true;
}

/* ---------- 群消息拦截：命中词库按处理方式处置，返回 true 中止后续 ---------- */
export async function 违禁检查(ctx, ev) {
  if (!ev) return false;
  const 类 = S(ev.t);
  if (类 !== "GROUP_AT_MESSAGE_CREATE" && 类 !== "GROUP_MESSAGE_CREATE") return false;
  const 发者 = (ev && ev.author) || {};
  if (发者.bot === true) return false;
  const gid = S(ev.group_openid), u = S(发者.member_openid);
  if (!gid || !u) return false;
  const role = S(发者.member_role).toLowerCase();
  if (role === "owner" || role === "admin" || role === "bot") return false;
  if (是主人号(ctx, u)) return false;
  // 待验成员豁免（复用 verify 的会话）
  try { if (取会话(ctx, gid, u)) return false; } catch (e) {}
  // 白名单豁免（黑白名单功能）
  try { if (是白名单(ctx, gid, u)) return false; } catch (e) {}
  const c = 读配置(ctx, gid);
  if (!c.开) return false;
  if (!c.模糊.length && !c.精准.length) return false;
  const 原文 = String(ev.content == null ? "" : ev.content).replace(/<qqbot-at-user[^>]*>/gi, "").replace(/<@[^>]*>/g, "").trim();
  if (!原文) return false;
  const 命中 = c.精准.some((w) => 原文 === w) || c.模糊.some((w) => 原文.indexOf(w) >= 0);
  if (!命中) return false;
  const 方式 = c.方式;
  if (方式 === "撤回" || 方式 === "撤回+禁言") { try { await delMsg(ctx, { scope: "group", group_openid: gid }, S(ev.id)); } catch (e) {} }
  if (方式 === "禁言" || 方式 === "撤回+禁言") { await 禁言(ctx, gid, u, c.禁言秒 * 1000); }
  return true;
}
