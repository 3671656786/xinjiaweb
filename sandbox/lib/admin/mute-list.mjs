// lib/admin/mute-list.mjs —— 群管功能迁移 7：禁言查询（源自钙妻插件 jylb，2026-12-19 迁移）
// 适配星甲：指令全中文带前缀；黑白混排 UI；分页（每页6）+ 倒计时 + 头像 + 单个/全部解禁（token 防误触）。
// 复用 qq.mjs 的公共 api / 解除禁言；头像用官方 qlogo 规则内联，不依赖 misc.mjs。
import { randomBytes } from "node:crypto";
import { S, dget } from "./../core/base.mjs?v=v1797591139340";
import { api, reply, 蓝字, 蓝链 } from "./../core/qq.mjs?v=v1797591139340";
import { isGm, P, uid } from "./../core/util.mjs?v=v1797591139340";
import { isOwner } from "./admin.mjs?v=v1797591139340";

const 每页 = 6;
const 缓存毫秒 = 30000;
const token时效 = 30 * 60000;
const 缓存 = new Map();   // gid -> {列, 时}
const 令牌表 = new Map(); // token -> {gid, uid, all, 时}
const 页表 = new Map();   // gid+人 -> 页码

const 数x = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
function 倒计时(ms) {
  let s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  if (d) return d + "天" + h + "小时";
  if (h) return h + "小时" + m + "分";
  if (m) return m + "分" + s + "秒";
  return s + "秒";
}
function 时间文(v) {
  const n = 数x(v, 0); if (!n) return "未知";
  const d = new Date(n < 1e12 ? n * 1000 : n);
  if (Number.isNaN(d.getTime())) return "未知";
  const p = (x) => String(x).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
}
function 头像(ctx, openid) {
  if (!openid) return "";
  const appId = S(ctx && ctx.frameworkEnv && (ctx.frameworkEnv.appId || ctx.frameworkEnv.botAppId));
  if (appId) return "https://q.qlogo.cn/qqapp/" + appId + "/" + openid + "/640";
  if (/^\d{5,}$/.test(openid)) return "https://q4.qlogo.cn/g?b=qq&nk=" + openid + "&s=640";
  return "";
}
function 令牌(gid, u = "", all = false) {
  const now = Date.now();
  for (const [k, v] of 令牌表) if (now - v.时 > token时效) 令牌表.delete(k);
  let k = randomBytes(4).toString("hex");
  while (令牌表.has(k)) k = randomBytes(4).toString("hex");
  令牌表.set(k, { gid, uid: u, all, 时: now });
  return k;
}
function 取令牌(k) {
  const v = 令牌表.get(String(k).trim().toLowerCase());
  if (!v) return null;
  令牌表.delete(String(k).trim().toLowerCase());
  return Date.now() - v.时 > token时效 ? null : v;
}
async function 拉列表(ctx, gid, 强制 = false) {
  const 命 = 缓存.get(gid);
  if (!强制 && 命 && Date.now() - 命.时 < 缓存毫秒) return 命.列;
  const r = await api(ctx, "/v2/groups/" + gid + "/restrict_chat_setting", { __method: "GET" });
  const d = (r && (r.data || r)) || {};
  const 列 = Array.isArray(d.members) ? d.members.filter((m) => m && S(m.member_openid) && S(m.mute_expire_at)) : [];
  缓存.set(gid, { 列, 时: Date.now() });
  return 列;
}
async function 解禁(ctx, gid, u) {
  try { await api(ctx, "/v2/groups/" + gid + "/restrict_chat_setting", { members: [{ op: "del", member_openid: u }] }); return true; }
  catch (e) { return false; }
}
// 页码按钮（首末 + 当前±2，省略号）
function 页码按钮(cur, total) {
  const 集 = new Set([1, total]);
  for (let i = cur - 2; i <= cur + 2; i++) if (i >= 1 && i <= total) 集.add(i);
  const 出 = []; let 前 = 0;
  for (const n of [...集].sort((a, b) => a - b)) {
    if (前 && n - 前 > 1) 出.push("…");
    出.push(n === cur ? "**" + n + "**" : 蓝字("禁言查询页" + n, String(n)));
    前 = n;
  }
  return 出;
}
async function 渲染页(ctx, t, gid, 人, 动作) {
  let 列;
  try { 列 = await 拉列表(ctx, gid, 动作 === "start"); }
  catch (e) { await reply(ctx, t, "✕ 拉取禁言列表失败：" + String(e && e.message || e).slice(0, 80), { 标题: "🔇 禁言查询" }); return; }
  const 总页 = Math.max(1, Math.ceil(列.length / 每页));
  const 键 = gid + "|" + 人;
  let p = 页表.get(键) || 0;
  if (动作 === "start") p = 0;
  else if (动作 === "next") p += 1;
  else if (动作 === "prev") p = Math.max(0, p - 1);
  else p = 数x(动作, 1) - 1;
  p = Math.max(0, Math.min(总页 - 1, p));
  页表.set(键, p);
  if (!列.length) { await reply(ctx, t, "✓ 当前没有禁言成员", { 标题: "🔇 禁言查询" }); return; }
  const 行 = ["## 禁言查询 · " + 列.length + " 人", ""];
  for (const m of 列.slice(p * 每页, (p + 1) * 每页)) {
    const u = S(m.member_openid);
    const 名 = S(m.username) || u.slice(0, 8) + "…";
    const 到 = 时间文(Date.parse(m.mute_expire_at));
    const 剩 = 倒计时(Date.parse(m.mute_expire_at) - Date.now());
    const av = 头像(ctx, u);
    行.push("· " + (av ? "![#32px #32px](" + av + ") " : "") + "**" + 名 + "**（`" + u + "`）");
    行.push("> 禁言至 " + 到 + " · 剩 " + 剩 + " · " + 蓝字("禁言查询解禁" + 令牌(gid, u), "解禁"));
    行.push("");
  }
  const 导航 = [];
  if (p > 0) 导航.push(蓝字("禁言查询上一页", "上一页"));
  导航.push(...页码按钮(p + 1, 总页));
  if (p < 总页 - 1) 导航.push(蓝字("禁言查询下一页", "下一页"));
  导航.push(蓝字("禁言查询全部解禁" + 令牌(gid, "", true), "⚠全部解禁"));
  行.push("第 " + (p + 1) + "/" + 总页 + " 页", "", 导航.join(" · "));
  await reply(ctx, t, 行.join("\n"), { 标题: "🔇 禁言查询 · " + (p + 1) + "/" + 总页 });
}

export async function 禁言查询指令(ctx, ses, m) {
  const t = ses.目标, ev = ses.event; const gid = S(t && t.group_openid);
  if (!gid || !t || t.scope !== "group") return false;
  if (!/^禁言查询/.test(m)) return false;
  const 余 = m.slice("禁言查询".length).replace(/^[\s#：:]+/, "").trim();
  const compact = 余.replace(/\s+/g, "");
  const e = ev || { author: { user_openid: ses.userId }, user_openid: ses.userId };
  const 可管 = isGm(e) || isOwner(ctx, e);
  const 人 = S(ses.userId || uid(e));
  if (!compact || compact === "菜单") {
    if (!可管) { await reply(ctx, t, "只有群主 / 管理员 / 主人可查看禁言列表。", { 标题: "🔇 禁言查询" }); return true; }
    await 渲染页(ctx, t, gid, 人, "start"); return true;
  }
  if (compact === "上一页" || compact === "下一页" || /^页\d+$/.test(compact)) {
    if (!可管) return true;
    const 动作 = compact === "上一页" ? "prev" : compact === "下一页" ? "next" : compact.slice(1);
    await 渲染页(ctx, t, gid, 人, 动作); return true;
  }
  const 全 = compact.match(/^全部解禁([0-9a-f]{8})$/i);
  if (全) {
    if (!可管) return true;
    const it = 取令牌(全[1]);
    if (!it || it.gid !== gid || !it.all) { await reply(ctx, t, "✕ 这个解禁链接已失效", { 标题: "🔇 禁言查询" }); return true; }
    const 列 = await 拉列表(ctx, gid);
    let 成功 = 0;
    for (const m2 of 列) if (await 解禁(ctx, gid, S(m2.member_openid))) 成功++;
    缓存.delete(gid);
    const 后 = await 拉列表(ctx, gid, true);
    await reply(ctx, t, "已解禁 **" + 成功 + "** 人" + (后.length ? "，还有 **" + 后.length + "** 人未解掉（检查机器人禁言权限）" : "，当前无人被禁言"), { 标题: "🔇 全部解禁" });
    return true;
  }
  const 单 = compact.match(/^解禁([0-9a-f]{8})$/i);
  if (单) {
    if (!可管) return true;
    const it = 取令牌(单[1]);
    if (!it || it.gid !== gid || !it.uid) { await reply(ctx, t, "✕ 这个解禁链接已失效", { 标题: "🔇 禁言查询" }); return true; }
    const ok = await 解禁(ctx, gid, it.uid);
    缓存.delete(gid);
    const 后 = await 拉列表(ctx, gid, true);
    const 仍在 = 后.some((m2) => S(m2.member_openid) === it.uid);
    await reply(ctx, t, ok && !仍在 ? "✓ 已解禁 **" + it.uid.slice(0, 8) + "…**" : "✕ 解禁没成功，检查机器人禁言权限", { 标题: "🔇 解禁" });
    return true;
  }
  await reply(ctx, t, "✕ 没有这个指令 · 发 **星甲禁言查询** 看禁言列表", { 标题: "🔇 禁言查询" });
  return true;
}
