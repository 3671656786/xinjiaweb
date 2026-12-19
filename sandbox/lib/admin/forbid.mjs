// lib/admin/forbid.mjs —— 群管功能迁移 3：禁发管理（源自钙妻插件 jf，2026-12-19 迁移）
// 适配星甲：指令全中文并带「星甲」前缀；黑白混排 UI（选项一次列齐）；dget/dset 数据层；
// 禁言/撤回复用 qq.mjs 公共函数；check 钩子在「前缀闸门」之前跑（普通聊天消息也要检测）。
import { S, dget, dset, 最高权限者 } from "./../core/base.mjs?v=v1797591139340";
import { reply, row, btn, 蓝字, delMsg, 禁言 } from "./../core/qq.mjs?v=v1797591139340";
import { isGm, P } from "./../core/util.mjs?v=v1797591139340";
import { 是白名单 } from "./blacklist.mjs?v=v1797591139340";

const 档 = "游戏数据/群管/禁发管理.json";
const 默认 = () => ({
  开: false, 图片: false, 静表: false, 动表: false, 大表情: false, 小表情: false,
  视频: false, 语音: false, 卡片: false, 转发: false, 方式: "撤回", 禁言秒: 600
});
// [字段, 显示名, 指令后缀] —— 指令后缀保持钙妻的短写法，前面加「星甲禁发」
const 类型 = [
  ["图片", "图片", "图片"], ["静表", "静态表情", "静表"], ["动表", "动态表情", "动表"],
  ["大表情", "大表情", "大表情"], ["小表情", "小表情", "小表情"], ["视频", "视频", "视频"],
  ["语音", "语音", "语音"], ["卡片", "卡片", "卡片"], ["转发", "合并转发", "转发"]
];
const 方式集 = ["撤回", "禁言", "撤回+禁言"];
const 夹 = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const 数 = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

function 规整(v) {
  const o = v && typeof v === "object" ? v : {}; const b = (x) => x === true || x === "开";
  return {
    开: b(o.开), 图片: b(o.图片), 静表: b(o.静表), 动表: b(o.动表), 大表情: b(o.大表情),
    小表情: b(o.小表情), 视频: b(o.视频), 语音: b(o.语音), 卡片: b(o.卡片), 转发: b(o.转发),
    方式: 方式集.indexOf(String(o.方式)) >= 0 ? String(o.方式) : "撤回",
    禁言秒: 夹(数(o.禁言秒, 600), 60, 86400)
  };
}
function 读配置同步(ctx, gid) { return 规整(dget(ctx, 档, String(gid), null)); }
function 改配置(ctx, gid, fn) { const c = 读配置同步(ctx, gid); fn(c); dset(ctx, 档, String(gid), 规整(c)); return c; }

/* ---------- 消息类型检测（递归扫描事件，含引用消息）---------- */
function detect(ev) {
  const 命中 = new Set(); const 见过 = new WeakSet();
  const 扫 = (node, 深 = 0) => {
    if (!node || typeof node !== "object" || 深 > 8) return;
    if (见过.has(node)) return; 见过.add(node);
    if (Array.isArray(node)) { for (const el of node) 扫(el, 深 + 1); return; }
    const mt = Number(node.message_type ?? 0);
    if (mt === 3 || node.ark_data) 命中.add("卡片");
    if (mt === 102) 命中.add("转发");
    const faces = [...String(node.content ?? "").matchAll(/<faceType=(\d+)/g)].map((m) => Number(m[1]));
    if (faces.includes(1)) 命中.add("小表情");
    if (faces.includes(3) || faces.includes(4)) 命中.add("大表情");
    const 大表情 = faces.includes(6);
    const 附件 = Array.isArray(node.attachments) ? node.attachments : [];
    for (const a of 附件) {
      const ct = String(a?.content_type ?? "").toLowerCase();
      const fn = String(a?.filename ?? "").toLowerCase();
      if (ct.startsWith("image/")) {
        if (大表情) 命中.add(ct === "image/gif" ? "动表" : "静表");
        else 命中.add("图片");
      } else if (ct.startsWith("video/")) 命中.add("视频");
      else if (ct === "voice" || ct.startsWith("audio/") || /\.(amr|mp3|wav|silk)$/.test(fn)) 命中.add("语音");
    }
    for (const v of Object.values(node)) if (v && typeof v === "object") 扫(v, 深 + 1);
  };
  扫(ev);
  return [...命中];
}

/* ---------- 菜单（选项一次列齐，当前项 ✓）---------- */
const 令 = (显示, 指令) => 蓝字(指令, 显示);
export function 禁发菜单(ctx, gid) {
  const c = 读配置同步(ctx, gid); const o = [];
  const 列 = (当前, 集合, 前缀, 显示 = (x) => x) => 集合.map((x) => 令((x === 当前 ? "✓" : "") + 显示(x), 前缀 + x)).join(" · ");
  o.push("## 禁发管理", "> " + (c.开 ? "🟢 运行中" : "🔴 已关闭") + " · 点蓝字直接设置", "");
  o.push("**▍总开关**", "> " + 列(c.开 ? "开" : "关", ["开", "关"], "禁发开关", (x) => x === "开" ? "开启" : "关闭"), "");
  o.push("**▍禁发类型**", ...类型.map(([字段, 显示, 后缀]) => "> " + 显示 + "：" + 列(c[字段] ? "开" : "关", ["开", "关"], "禁发" + 后缀, (x) => x === "开" ? "禁止" : "放行")));
  const 方式令 = [["撤回", "撤回"], ["禁言", "禁言"], ["撤回+禁言", "全处理"]];
  o.push("", "**▍处理方式**", "> " + 方式令.map(([显示, 令名]) => 令((c.方式 === 显示 ? "✓" : "") + 显示, "禁发方式" + 令名)).join(" · "), "");
  o.push("**▍禁言时长（分）**", "> " + [5, 10, 30, 60].map((n) => 令((n === c.禁言秒 / 60 ? "✓" : "") + n, "禁发禁言" + n)).join(" · "), "");
  o.push("**▍查看**", "> " + 令("功能介绍", "禁发介绍") + " · " + 令("恢复默认", "禁发重置"));
  return o.join("\n");
}

async function 发菜单(ctx, t, gid) {
  await reply(ctx, t, 禁发菜单(ctx, gid), {
    标题: "🚫 禁发管理",
    行组: [row(btn("jf1", "群管帮助", "群管帮助"), btn("jf2", "刷屏检测", "刷屏检测"))]
  });
}

/* ---------- 指令 ---------- */
export async function 禁发指令(ctx, ses, m) {
  const t = ses.目标, ev = ses.event; const gid = S(t && t.group_openid);
  if (!gid || t.scope !== "group") return false;
  if (!/^禁发/.test(m)) return false;
  const 余 = m.slice(2).replace(/^[\s#：:]+/, "").trim();
  const compact = 余.replace(/\s+/g, "");
  const 可管理 = isGm(ev) || 是我主人(ctx, ev);
  if (!compact || compact === "菜单" || compact === "管理") { await 发菜单(ctx, t, gid); return true; }
  if (compact === "介绍" || compact === "功能介绍") {
    await reply(ctx, t, ["## 禁发管理 · 功能介绍", "按消息类型禁止发送，命中后按处理方式处置。", "", "**9 类**：图片 / 静态表情 / 动态表情 / 大表情 / 小表情 / 视频 / 语音 / 卡片 / 合并转发", "**处理方式**：撤回 / 禁言 / 撤回+禁言（默认撤回，禁言默认 10 分钟）", "", "> 管理员、群主、机器人自身不处理；机器人须是本群管理员。", "> 引用消息里的内容也会被一并检查。"].join("\n"), { 标题: "🚫 禁发介绍" });
    return true;
  }
  if (!可管理) return true;
  if (compact === "开关开" || compact === "开关关") { 改配置(ctx, gid, (c) => { c.开 = compact.endsWith("开"); }); await 发菜单(ctx, t, gid); return true; }
  if (compact === "重置") { 改配置(ctx, gid, (c) => Object.assign(c, 默认())); await 发菜单(ctx, t, gid); return true; }
  // 9 类开关
  for (const [字段, , 后缀] of 类型) {
    if (compact === 后缀 + "开" || compact === 后缀 + "关") { 改配置(ctx, gid, (c) => { c[字段] = compact.endsWith("开"); }); await 发菜单(ctx, t, gid); return true; }
  }
  if (compact === "方式全处理") { 改配置(ctx, gid, (c) => { c.方式 = "撤回+禁言"; }); await 发菜单(ctx, t, gid); return true; }
  if (方式集.indexOf(compact) >= 0) { 改配置(ctx, gid, (c) => { c.方式 = compact; }); await 发菜单(ctx, t, gid); return true; }
  if (/^禁言\d+$/.test(compact)) { const n = 夹(数(compact.slice(2), 10), 1, 1440); 改配置(ctx, gid, (c) => { c.禁言秒 = n * 60; }); await 发菜单(ctx, t, gid); return true; }
  await reply(ctx, t, "✕ 没有这个设置 · 发 **星甲禁发管理** 看菜单", { 标题: "🚫 禁发管理" });
  return true;
}
function 是我主人(ctx, ev) {
  const id = S((ev && ev.author && (ev.author.member_openid || ev.author.user_openid)) || "");
  if (!id) return false;
  if (id === S(最高权限者)) return true;
  try { const l = dget(ctx, P.主人名单, "列表", []); return Array.isArray(l) && l.indexOf(id) >= 0; } catch (e) { return false; }
}

/* ---------- 群消息拦截：命中禁发类型则处置，返回 true 中止后续 ---------- */
export async function 禁发检查(ctx, ev) {
  if (!ev) return false;
  const 类 = S(ev.t);
  if (类 !== "GROUP_AT_MESSAGE_CREATE" && 类 !== "GROUP_MESSAGE_CREATE") return false;
  const 发者 = (ev && ev.author) || {};
  if (发者.bot === true) return false;
  const gid = S(ev.group_openid), u = S(发者.member_openid);
  if (!gid || !u) return false;
  const role = S(发者.member_role).toLowerCase();
  if (role === "owner" || role === "admin" || role === "bot") return false;
  if (是我主人(ctx, ev)) return false;
  // 白名单豁免（黑白名单功能）
  try { if (是白名单(ctx, gid, u)) return false; } catch (e) {}
  const c = 读配置同步(ctx, gid);
  if (!c.开) return false;
  const 命中 = detect(ev).filter((k) => Boolean(c[k]));
  if (!命中.length) return false;
  const 方式 = c.方式;
  if (方式 === "撤回" || 方式 === "撤回+禁言") { try { await delMsg(ctx, { scope: "group", group_openid: gid }, S(ev.id)); } catch (e) {} }
  if (方式 === "禁言" || 方式 === "撤回+禁言") { await 禁言(ctx, gid, u, c.禁言秒 * 1000); }
  return true;
}

