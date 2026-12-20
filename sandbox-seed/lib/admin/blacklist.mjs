// lib/admin/blacklist.mjs —— 群管功能迁移 8：黑白名单（源自钙妻插件 hbmd，2026-12-19 迁移）
// 适配星甲：全局 + 本群双层名单；白名单豁免（刷屏/禁发/违禁/自动审核）、黑名单发言即踢、退群自动拉黑。
// 兼容：自动审核（group-mgr.mjs）读的档路径/格式与这里一致，无需改那边。
import { S, dget, dset } from "./../core/base.mjs?v=v1797591139340";
import { api, reply, row, btn, 蓝字 } from "./../core/qq.mjs?v=v1797591139340";
import { isGm, uid } from "./../core/util.mjs?v=v1797591139340";
import { isOwner } from "./admin.mjs?v=v1797591139340";

const 档 = "游戏数据/群管/黑白名单.json";
const 数x = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const 空域 = () => ({ 白名单: [], 黑名单: [], 理由: {} });
const 列 = (v) => { const a = Array.isArray(v) ? v : [], o = []; for (const x of a) { const s = S(x).trim(); if (s && o.indexOf(s) < 0) o.push(s); } return o.slice(0, 500); };
const 域 = (v) => {
  const o = v && typeof v === "object" ? v : {};
  return { 白名单: 列(o.白名单), 黑名单: 列(o.黑名单), 理由: o.理由 && typeof o.理由 === "object" ? o.理由 : {} };
};
function 读(ctx) {
  // ⚠️ dget 读的是 o[key]，key=null 会读 o["null"]（不是整个对象）——统一用「数据」键
  const v = dget(ctx, 档, "数据", null);
  const o = v && typeof v === "object" ? v : {};
  const 群 = {};
  const src = o.群 && typeof o.群 === "object" ? o.群 : {};
  for (const [g, x] of Object.entries(src)) 群[g] = { 开关: !!(x && x.开关), 自动拉黑: !!(x && x.自动拉黑), ...域(x) };
  return { 全局开关: o.全局开关 === true, 全局: 域(o.全局), 群 };
}
function 写(ctx, d) {
  dset(ctx, 档, "数据", { 全局开关: d.全局开关, 全局: d.全局, 群: d.群 });
  // 同步一份顶层 gid 键给自动审核读（它读 dget(ctx,档,gid) → o[gid]）
  for (const [g, x] of Object.entries(d.群)) dset(ctx, 档, g, { 白名单: x.白名单, 黑名单: x.黑名单 });
}
function 改(ctx, fn) { const d = 读(ctx); fn(d); 写(ctx, d); return d; }
function 群域(d, gid, 建 = true) {
  if (!d.群[gid] && 建) d.群[gid] = { 开关: false, 自动拉黑: false, ...空域() };
  return d.群[gid] || { 开关: false, 自动拉黑: false, ...空域() };
}

/* ---------- 判定（全局白 > 全局黑 > 本群白 > 本群黑）---------- */
export function 判定(ctx, gid, uid2) {
  const id = S(uid2); if (!id) return "none";
  const d = 读(ctx);
  if (d.全局开关) {
    if (d.全局.白名单.indexOf(id) >= 0) return "white";
    if (d.全局.黑名单.indexOf(id) >= 0) return "black";
  }
  const g = d.群[S(gid)];
  if (g && g.开关) {
    if (g.白名单.indexOf(id) >= 0) return "white";
    if (g.黑名单.indexOf(id) >= 0) return "black";
  }
  return "none";
}
export const 是白名单 = (ctx, gid, uid2) => 判定(ctx, gid, uid2) === "white";
export const 是黑名单 = (ctx, gid, uid2) => 判定(ctx, gid, uid2) === "black";
// 退群自动拉黑：返回 off/added/exists/white
export function 退群拉黑(ctx, gid, uid2, 理由 = "被动退群") {
  const d = 读(ctx); const g = d.群[S(gid)];
  if (!g || !g.开关 || !g.自动拉黑) return "off";
  const id = S(uid2); if (!id) return "off";
  if (判定(ctx, gid, id) === "white") return "white";
  if (g.黑名单.indexOf(id) >= 0) return "exists";
  g.黑名单.push(id); g.理由[id] = S(理由).slice(0, 100);
  写(ctx, d); return "added";
}
// 加黑/加白（供外部模块调用，如入群审核拉黑）
export function 加名单(ctx, gid, 域别, 类型, ids, 理由 = "") {
  const 表 = Array.isArray(ids) ? ids : [ids];
  const 目标 = 域别 === "全局" ? "全局" : gid;
  let 新增 = 0;
  改(ctx, (d) => {
    // 加名单即视为启用该域（用户加了名单显然想让它生效，避免"加了不生效"的困惑）
    if (域别 === "全局") d.全局开关 = true;
    else 群域(d, gid).开关 = true;
    const sc = 域别 === "全局" ? d.全局 : 群域(d, gid);
    const 主 = 类型 === "黑" ? sc.黑名单 : sc.白名单;
    const 副 = 类型 === "黑" ? sc.白名单 : sc.黑名单;
    for (const x of 表) {
      const id = S(x); if (!id) continue;
      const i = 副.indexOf(id); if (i >= 0) 副.splice(i, 1);
      if (主.indexOf(id) < 0) { 主.push(id); 新增++; }
      if (类型 === "黑") { if (理由) sc.理由[id] = S(理由).slice(0, 100); }
      else delete sc.理由[id];
    }
  });
  return 新增;
}

// 取事件里所有被艾特成员的 openid（官方 mentions[]，排除机器人自己 is_you）
function 取艾特(ev) {
  const 出 = [];
  const 扫 = (d) => {
    if (!d || !Array.isArray(d.mentions)) return;
    for (const x of d.mentions) {
      const id = S((x && (x.member_openid || x.id)) || "");
      if (id && x.is_you !== true && 出.indexOf(id) < 0) 出.push(id);
    }
  };
  扫(ev); 扫(ev && ev.d); 扫(ev && ev.data);
  return 出;
}

/* ---------- 发言即踢（黑名单命中）---------- */
async function 踢(ctx, gid, u) {
  try { await api(ctx, "/v2/groups/" + gid + "/batch_remove_members", { member_openids: [u] }); return true; }
  catch (e) { return false; }
}
export async function 发言检查(ctx, ev) {
  if (!ev) return false;
  const 类 = S(ev.t);
  if (类 !== "GROUP_AT_MESSAGE_CREATE" && 类 !== "GROUP_MESSAGE_CREATE") return false;
  const 发者 = (ev && ev.author) || {};
  if (发者.bot === true) return false;
  const gid = S(ev.group_openid), u = S(发者.member_openid);
  if (!gid || !u) return false;
  const role = S(发者.member_role).toLowerCase();
  if (role === "owner" || role === "admin" || role === "bot") return false;
  if (!是黑名单(ctx, gid, u)) return false;
  await 踢(ctx, gid, u);
  return true;   // 命中即中止后续指令处理
}

/* ---------- 菜单 ---------- */
const 令 = (显, 令文) => 蓝字(令文, 显);
// 主菜单：只有开关 + 查看入口；名单内容单独成页，不再堆在菜单里
export function 名单菜单(ctx, gid) {
  const d = 读(ctx); const g = d.群[S(gid)] || { 开关: false, 自动拉黑: false, ...空域() };
  return [
    "## 黑白名单", "> 白名单免检测（刷屏/禁发/违禁/审核）；黑名单发言即踢", "",
    "**▍全局名单**", "> 开关：" + 令(d.全局开关 ? "✓开启（点关闭）" : "关闭（点开启）", "名单全局" + (d.全局开关 ? "关" : "开")),
    "> 白名单 **" + d.全局.白名单.length + "** 人 · 黑名单 **" + d.全局.黑名单.length + "** 人 · " + 令("查看名单", "名单查看全局"), "",
    "**▍本群名单**", "> 开关：" + 令(g.开关 ? "✓开启（点关闭）" : "关闭（点开启）", "名单本群" + (g.开关 ? "关" : "开"))
      + " · 退群自动拉黑：" + 令(g.自动拉黑 ? "✓开启" : "关闭", "名单自动拉黑" + (g.自动拉黑 ? "关" : "开")),
    "> 白名单 **" + g.白名单.length + "** 人 · 黑名单 **" + g.黑名单.length + "** 人 · " + 令("查看名单", "名单查看本群"), "",
    "**▍说明**", "> 添加：`星甲名单添加本群黑 @某人`（可艾特多个，或写 openid / QQ 号）；全局/白同理，删除 / 清空同理。"
  ].join("\n");
}
// 名单单独页：每页 10 个、翻页、openid 纯蓝字可点击复制
const 名单每页 = 10;
const 名单页表 = new Map();   // gid|域别 -> 页码
const 蓝字复制 = (id) => '<qqbot-cmd-input text="' + S(id) + '" show="' + S(id) + '"/>';
export function 名单页(ctx, gid, 域别, 动 = "start") {
  const d = 读(ctx);
  const 是全局 = 域别 === "全局";
  const sc = 是全局 ? d.全局 : (d.群[S(gid)] || { 开关: false, 自动拉黑: false, ...空域() });
  const 域 = 是全局 ? "全局" : "本群";
  const 全部 = [
    ...sc.白名单.map((id) => ({ id, 类: "白", 由: "" })),
    ...sc.黑名单.map((id) => ({ id, 类: "黑", 由: (sc.理由 && sc.理由[id]) || "" }))
  ];
  const 总页 = Math.max(1, Math.ceil(全部.length / 名单每页));
  const 键 = gid + "|" + 域别;
  let p = 名单页表.get(键) || 0;
  if (动 === "start") p = 0;
  else if (动 === "next") p += 1;
  else if (动 === "prev") p = Math.max(0, p - 1);
  else p = 数x(动, 1) - 1;
  p = Math.max(0, Math.min(总页 - 1, p));
  名单页表.set(键, p);
  const 行 = ["## " + 域 + "名单", "> 共 **" + 全部.length + "** 人（白 " + sc.白名单.length + " · 黑 " + sc.黑名单.length + "）· 第 **" + (p + 1) + "/" + 总页 + "** 页", "> 点蓝色 ID 可填入输入框复制", ""];
  if (!全部.length) 行.push("> （暂无成员）");
  else for (const x of 全部.slice(p * 名单每页, (p + 1) * 名单每页)) {
    行.push("· [" + x.类 + "]" + (x.由 ? " " + x.由 : "") + " " + 蓝字复制(x.id) + "　" + 令("删", "名单删除" + 域 + x.类 + " " + x.id));
  }
  行.push("");
  const 导航 = [];
  if (p > 0) 导航.push(令("上一页", "名单查看" + 域 + " 上一页"));
  if (p < 总页 - 1) 导航.push(令("下一页", "名单查看" + 域 + " 下一页"));
  行.push(导航.join(" · ") || "第 1/1 页");
  行.push("> " + 令("返回设置", "名单") + " · " + 令("新增白", "名单添加" + 域 + "白 @某人") + " · " + 令("新增黑", "名单添加" + 域 + "黑 @某人"));
  return 行.join("\n");
}
export async function 名单面板(ctx, t, u) {
  const g = S(t && t.group_openid);
  if (!g) { await reply(ctx, t, "请在群里设置黑白名单。", { 标题: "🚫 黑白名单" }); return; }
  await reply(ctx, t, 名单菜单(ctx, g), {
    标题: "🚫 黑白名单", 行组: [row(btn("bl1", "群管帮助", "群管帮助"))]
  });
}
export async function 名单指令(ctx, ses, m) {
  const t = ses.目标, ev = ses.event; const gid = S(t && t.group_openid);
  if (!gid || !t || t.scope !== "group") return false;
  if (!/^名单|^黑白名单/.test(m)) return false;
  const 余 = m.replace(/^黑白名单/, "名单").slice(2).replace(/^[\s#：:]+/, "").trim();
  const compact = 余.replace(/\s+/g, "");
  const e = ev || { author: { user_openid: ses.userId }, user_openid: ses.userId };
  const 可管 = isGm(e) || isOwner(ctx, e);
  if (!compact || compact === "菜单" || compact === "管理") { await 名单面板(ctx, t, ses.userId); return true; }
  { const zz = 余.match(/^查看(全局|本群)(?:\s+(上一页|下一页|\d+))?$/); if (zz) {
      const 域别 = zz[1] === "全局" ? "全局" : "本群";
      const 动 = zz[2] || "start";
      await reply(ctx, t, 名单页(ctx, gid, 域别, 动), {
        标题: "🚫 " + 域别 + "名单",
        行组: [row(btn("blb", "返回设置", "名单"))]
      });
      return true;
    } }
  if (!可管) return true;
  if (compact === "全局开" || compact === "全局关") { 改(ctx, (d) => { d.全局开关 = compact.endsWith("开"); }); await 名单面板(ctx, t, ses.userId); return true; }
  if (compact === "本群开" || compact === "本群关") { const on = compact.endsWith("开"); 改(ctx, (d) => { 群域(d, gid).开关 = on; }); await 名单面板(ctx, t, ses.userId); return true; }
  if (compact === "自动拉黑开" || compact === "自动拉黑关") { const on = compact.endsWith("开"); 改(ctx, (d) => { 群域(d, gid).自动拉黑 = on; }); await 名单面板(ctx, t, ses.userId); return true; }
  // 添加/删除/清空 + 全局|本群 + 黑|白 + openid
  const z = compact.match(/^(添加|删除|清空)(全局|本群)(黑|白)(.*)$/);
  if (z) {
    const 动作 = z[1], 域别 = z[2], 类型 = z[3] === "黑" ? "黑" : "白";
    // 手动输入的 openid / QQ 号 + 事件里所有被艾特成员（支持多个艾特）
    const 手动 = (z[4] ? z[4].split(/[,，\s@]+/).filter(Boolean) : [])
      .filter((x) => /^[0-9A-Za-z_-]{5,}$/.test(x));   // 滤掉中文昵称等
    const 艾特 = 取艾特(ses.event);
    const ids = [...new Set([...手动, ...艾特])];
    if (动作 === "清空") {
      if (域别 === "全局") 改(ctx, (d) => { d.全局[类型 === "黑" ? "黑名单" : "白名单"] = []; if (类型 === "黑") d.全局.理由 = {}; });
      else 改(ctx, (d) => { const g = 群域(d, gid); g[类型 === "黑" ? "黑名单" : "白名单"] = []; if (类型 === "黑") g.理由 = {}; });
      await reply(ctx, t, "✓ 已清空" + 域别 + (类型 === "黑" ? "黑" : "白") + "名单", { 标题: "🚫 黑白名单" }); return true;
    }
    if (!ids.length) { await reply(ctx, t, "✕ 请带 openid 或艾特成员（可艾特多个）· 例：`星甲名单添加本群黑 @某人 @某人`", { 标题: "🚫 黑白名单" }); return true; }
    if (动作 === "添加") {
      const n = 加名单(ctx, 域别 === "全局" ? "全局" : gid, 域别, 类型, ids);
      await reply(ctx, t, "✓ 已添加 " + n + " 个到" + 域别 + (类型 === "黑" ? "黑" : "白") + "名单", { 标题: "🚫 黑白名单" }); return true;
    }
    // 删除
    let n = 0;
    改(ctx, (d) => {
      const sc = 域别 === "全局" ? d.全局 : 群域(d, gid);
      const li = 类型 === "黑" ? sc.黑名单 : sc.白名单;
      for (const id of ids) { const i = li.indexOf(id); if (i >= 0) { li.splice(i, 1); n++; } }
    });
    await reply(ctx, t, "✓ 已删除 " + n + " 个", { 标题: "🚫 黑白名单" }); return true;
  }
  await reply(ctx, t, "✕ 没有这个指令 · 发 **星甲名单** 看菜单", { 标题: "🚫 黑白名单" });
  return true;
}
