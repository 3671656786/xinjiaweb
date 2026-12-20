// lib/admin/spam.mjs —— 群管功能迁移 1：刷屏检测（源自钙妻插件 spjc，2026-12-19 迁移）
// 适配星甲：指令全中文并统一「星甲」前缀；黑白混排 UI；ctx.actions.call / dget/dset 数据层；
// 权限用 isGm + 群管理员判断；check 钩子插在「前缀闸门」之前（普通聊天消息也要检测）。
import { S, dget, dset, 最高权限者 } from "./../core/base.mjs?v=v1797591139340";
import { api, btn, reply, row, 蓝字, delMsg } from "./../core/qq.mjs?v=v1797591139340";
import { isGm, uid, P } from "./../core/util.mjs?v=v1797591139340";
import { 是白名单 } from "./blacklist.mjs?v=v1797591139340";

const 档配置 = "游戏数据/群管/刷屏检测.json";

// 默认配置（与钙妻一致）：短窗 10 秒 6 条、长窗 60 秒 12 条、禁言 10 分钟、撤回开、通知关
const 默认 = {
  开: false,
  短秒: 10, 短条: 6,
  长秒: 60, 长条: 12,
  禁言: true, 禁言秒: 600,
  撤回: true, 通知: false
};

const 上限 = {
  短秒: [1, 60], 短条: [2, 20],
  长秒: [30, 300], 长条: [5, 60],
  禁言秒: [60, 86400]
};

const 夹 = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const 数 = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

// 是否星甲主人（最高权限者或主人名单）——内联，避免引入 admin.mjs 的整条依赖链
function 是我主人(ctx, ev) {
  const 本号 = S((ev && ev.author && (ev.author.member_openid || ev.author.user_openid)) || uid(ev));
  if (!本号) return false;
  if (本号 === S(最高权限者)) return true;
  const 名单 = dget(ctx, P.主人名单, "列表", []);
  return Array.isArray(名单) && 名单.indexOf(本号) >= 0;
}
// 消息作者是否主人（check 里用 u 直接比对，不必再回 ev）
function 是主人号(ctx, u) {
  if (!u || u === S(最高权限者)) return !!u;
  const 名单 = dget(ctx, P.主人名单, "列表", []);
  return Array.isArray(名单) && 名单.indexOf(u) >= 0;
}

function 规整(v) {
  const o = v && typeof v === "object" ? v : {};
  return {
    开: o.开 === true || o.开 === "开",
    短秒: 夹(数(o.短秒, 默认.短秒), ...上限.短秒),
    短条: 夹(数(o.短条, 默认.短条), ...上限.短条),
    长秒: 夹(数(o.长秒, 默认.长秒), ...上限.长秒),
    长条: 夹(数(o.长条, 默认.长条), ...上限.长条),
    禁言: o.禁言 !== false && o.禁言 !== "关",
    禁言秒: 夹(数(o.禁言秒, 默认.禁言秒), ...上限.禁言秒),
    撤回: o.撤回 !== false && o.撤回 !== "关",
    通知: o.通知 === true || o.通知 === "开"
  };
}

function 读配置(ctx, gid) { return 规整(dget(ctx, 档配置, String(gid || "默认"), null)); }
function 写配置(ctx, gid, c) { dset(ctx, 档配置, String(gid || "默认"), 规整(c)); }

/* ---------- 运行时状态（内存，不落盘）---------- */
const 状态表 = new Map();      // gid:uid -> {短窗,长窗,上次处罚,末次活跃}
const 群活跃 = new Map();      // gid -> 最近消息时间戳
const 清理上限 = 10000;
const 空闲秒 = 120;
const 群空闲清理秒 = 30 * 60;
const 处罚冷却秒 = 30;
const 键 = (gid, u) => gid + ":" + u;

function 跳窗(窗, 秒, 现在) {
  if (现在 >= 窗.结束) { 窗.结束 = 现在 + 秒; 窗.计数 = 1; }
  else 窗.计数 += 1;
}
function 重置窗(s, c, 现在) {
  s.短窗 = { 结束: 现在 + c.短秒, 计数: 0 };
  s.长窗 = { 结束: 现在 + c.长秒, 计数: 0 };
}
function 扫描() {
  const 现在 = Math.floor(Date.now() / 1000);
  for (const [k, s] of [...状态表.entries()]) {
    if (现在 > Math.max(s.短窗.结束, s.长窗.结束) + 空闲秒) 状态表.delete(k);
  }
  for (const [gid, at] of [...群活跃.entries()]) {
    if (现在 - at > 群空闲清理秒) {
      const 前缀 = gid + ":";
      for (const k of [...状态表.keys()]) if (k.indexOf(前缀) === 0) 状态表.delete(k);
      群活跃.delete(gid);
    }
  }
}
let 清理钟 = null;
export function 启动刷屏清理时钟() {
  if (清理钟) return;
  清理钟 = setInterval(() => { try { 扫描(); } catch (e) {} }, 60000);
  清理钟.unref?.();
}
export function 停止刷屏清理时钟() {
  if (清理钟) { clearInterval(清理钟); 清理钟 = null; }
  状态表.clear(); 群活跃.clear();
}

/* ---------- 发送与 UI ---------- */
function 设置蓝字(显示, 指令) { return 蓝字(指令, 显示); }

export function 刷屏菜单(ctx, gid) {
  const c = 读配置(ctx, gid);
  const 行 = [
    "## 刷屏检测",
    "> " + (c.开 ? "🟢 运行中" : "🔴 已关闭") + " · 点蓝字改设置（发送后生效）",
    ""
  ];
  行.push(
    "**▍总开关**",
    "> 当前：**" + (c.开 ? "开启" : "关闭") + "** · " + 设置蓝字(c.开 ? "点此关闭" : "点此开启", c.开 ? "刷屏开关关" : "刷屏开关开"),
    "",
    "**▍判定窗口**",
    "> 短窗口：**" + c.短秒 + " 秒 " + c.短条 + " 条** · " + 设置蓝字("改短窗", "刷屏短窗口 " + c.短秒 + " " + c.短条),
    "> 长窗口：**" + c.长秒 + " 秒 " + c.长条 + " 条** · " + 设置蓝字("改长窗", "刷屏长窗口 " + c.长秒 + " " + c.长条),
    "",
    "**▍处罚方式**",
    "> 禁言：**" + (c.禁言 ? "开" : "关") + "** " + Math.round(c.禁言秒 / 60) + " 分钟 · " + 设置蓝字("改禁言", "刷屏禁言 " + Math.round(c.禁言秒 / 60)),
    "> 撤回：**" + (c.撤回 ? "开" : "关") + "** · " + 设置蓝字(c.撤回 ? "关闭撤回" : "开启撤回", c.撤回 ? "刷屏撤回关" : "刷屏撤回开"),
    "> 通知：**" + (c.通知 ? "开" : "关") + "** · " + 设置蓝字(c.通知 ? "关闭通知" : "开启通知", c.通知 ? "刷屏通知关" : "刷屏通知开"),
    "",
    "> " + 设置蓝字("恢复默认", "刷屏重置")
  );
  if (!c.禁言 && !c.撤回 && !c.通知) 行.push("", "> ! 三种处罚都关着，检测会自动跳过。");
  return 行.join("\n");
}

async function 发菜单(ctx, t, gid) {
  await reply(ctx, t, 刷屏菜单(ctx, gid), {
    标题: "🛡️ 刷屏检测",
    行组: [row(btn("sp1", "群管帮助", "群管帮助"), btn("sp2", "违禁系统", "违禁系统"))]
  });
}

/* ---------- 指令处理 ---------- */
export async function 刷屏指令(ctx, ses, m) {
  const t = ses.目标, ev = ses.event;
  const gid = S(t && t.group_openid);
  if (!gid || t.scope !== "group") return false;
  if (!/^刷屏/.test(m)) return false;
  const 余 = m.slice(2).replace(/^[\s#：:]+/, "").trim();
  const compact = 余.replace(/\s+/g, "");
  const 部件 = 余.split(/\s+/).filter(Boolean);
  const 可管理 = isGm(ev) || 是我主人(ctx, ev);

  if (!compact || compact === "菜单" || compact === "检测") {
    await 发菜单(ctx, t, gid);
    return true;
  }
  if (!可管理) return true;   // 普通成员静默忽略（与钙妻一致）

  if (compact === "开关开" || compact === "开关关") {
    写配置(ctx, gid, Object.assign(读配置(ctx, gid), { 开: compact.endsWith("开") }));
    await 发菜单(ctx, t, gid); return true;
  }
  if (compact === "撤回开" || compact === "撤回关") {
    写配置(ctx, gid, Object.assign(读配置(ctx, gid), { 撤回: compact.endsWith("开") }));
    await 发菜单(ctx, t, gid); return true;
  }
  if (compact === "通知开" || compact === "通知关") {
    写配置(ctx, gid, Object.assign(读配置(ctx, gid), { 通知: compact.endsWith("开") }));
    await 发菜单(ctx, t, gid); return true;
  }
  if (compact === "禁言开" || compact === "禁言关") {
    写配置(ctx, gid, Object.assign(读配置(ctx, gid), { 禁言: compact.endsWith("开") }));
    await 发菜单(ctx, t, gid); return true;
  }
  if (compact === "重置") {
    写配置(ctx, gid, 默认);
    await 发菜单(ctx, t, gid); return true;
  }
  if (/^短窗口/.test(compact) && 部件.length === 3) {
    const c = 读配置(ctx, gid);
    c.短秒 = 夹(数(部件[1], c.短秒), ...上限.短秒);
    c.短条 = 夹(数(部件[2], c.短条), ...上限.短条);
    写配置(ctx, gid, c); await 发菜单(ctx, t, gid); return true;
  }
  if (/^长窗口/.test(compact) && 部件.length === 3) {
    const c = 读配置(ctx, gid);
    c.长秒 = 夹(数(部件[1], c.长秒), ...上限.长秒);
    c.长条 = 夹(数(部件[2], c.长条), ...上限.长条);
    写配置(ctx, gid, c); await 发菜单(ctx, t, gid); return true;
  }
  if (/^禁言\d+$/.test(compact)) {
    const c = 读配置(ctx, gid);
    c.禁言秒 = 夹(数(部件[1], 10) * 60, ...上限.禁言秒);
    写配置(ctx, gid, c); await 发菜单(ctx, t, gid); return true;
  }
  await reply(ctx, t, "## 刷屏检测\n> 没这个设置项。发 **星甲刷屏检测** 看菜单。", { 标题: "🛡️ 刷屏检测" });
  return true;
}

/* ---------- 群消息拦截：返回 true 表示已处罚并中止后续处理 ---------- */
export async function 刷屏检查(ctx, ev) {
  if (!ev) return false;
  const 类 = S(ev && ev.t);
  if (类 !== "GROUP_AT_MESSAGE_CREATE" && 类 !== "GROUP_MESSAGE_CREATE") return false;
  const 发者 = (ev && ev.author) || {};
  if (发者.bot === true) return false;
  const gid = S(ev && ev.group_openid);
  const u = S(发者.member_openid || 发者.user_openid);
  if (!gid || !u) return false;
  const 角色 = S(发者.member_role).toLowerCase();
  if (角色 === "owner" || 角色 === "admin" || 角色 === "bot") return false;
  // 主人 / 最高权限者免检测
  if (是主人号(ctx, u)) return false;
  // 白名单豁免（黑白名单功能）
  try { if (是白名单(ctx, gid, u)) return false; } catch (e) {}
  const c = 读配置(ctx, gid);
  if (!c.开) return false;
  if (!c.禁言 && !c.撤回 && !c.通知) return false;
  if (!await 机器人是管理员(ctx, gid)) return false;

  const 现在 = Math.floor(Date.now() / 1000);
  群活跃.set(gid, 现在);
  const k = 键(gid, u);
  let s = 状态表.get(k);
  if (!s) {
    if (状态表.size >= 清理上限) { const 首 = 状态表.keys().next().value; if (首) 状态表.delete(首); }
    s = { 短窗: { 结束: 0, 计数: 0 }, 长窗: { 结束: 0, 计数: 0 }, 上次处罚: 0 };
    状态表.set(k, s);
  }
  跳窗(s.短窗, c.短秒, 现在);
  跳窗(s.长窗, c.长秒, 现在);
  const 短命中 = s.短窗.计数 >= c.短条;
  const 长命中 = s.长窗.计数 >= c.长条;
  if ((短命中 || 长命中) && 现在 - s.上次处罚 >= 处罚冷却秒) {
    const 原因 = 短命中 ? "短窗口" : "长窗口";
    const t = { scope: "group", group_openid: gid };
    if (c.撤回) { try { await delMsg(ctx, t, S(ev && ev.id)); } catch (e) {} }
    let 结果 = "已处理";
    if (c.禁言) {
      const ok = await 禁言(ctx, gid, u, c.禁言秒);
      if (!ok) 结果 = "禁言没成功，请检查机器人权限";
    } else 结果 = "已撤回消息（未禁言）";
    if (c.通知) {
      try {
        await reply(ctx, t, '<qqbot-at-user id="' + u + '" /> 检测到刷屏行为（' + 原因 + "），" + 结果 + "。", { 标题: "🛡️ 刷屏提醒" });
      } catch (e) {}
    }
    s.上次处罚 = 现在;
    重置窗(s, c, 现在);
    return true;
  }
  return false;
}

function rfc3339(毫秒) { return new Date(毫秒).toISOString().replace(/\.\d{3}Z$/, "Z"); }

async function 禁言(ctx, gid, u, 秒) {
  try {
    const 路径 = "/v2/groups/" + gid + "/restrict_chat_setting";
    const r = await api(ctx, 路径, {
      members: [{ op: "add", member_openid: u, mute_expire_at: rfc3339(Date.now() + 秒 * 1000) }]
    });
    return !r || r.status !== "failed";
  } catch (e) { return false; }
}

// 机器人是否本群管理员：读官方 bot_state，带缓存（成功 5 分钟 / 失败 1 分钟），
// 避免每条消息都打一次 API。与钙妻实现一致。
const 管理员缓存 = new Map();
async function 机器人是管理员(ctx, gid) {
  const 命 = 管理员缓存.get(gid);
  const 有效期 = 命 && 命.行 ? 300000 : 60000;
  if (命 && Date.now() - 命.时 < 有效期) return 命.行;
  let 行 = false;
  try {
    const r = await api(ctx, "/v2/groups/" + gid + "/bot_state", { __method: "GET" });
    const d = (r && (r.data || r)) || {};
    const 角色 = S(d.member_role).toLowerCase();
    if (角色) 行 = 角色 === "admin" || 角色 === "owner";
    else throw new Error("bot_state 未返回 member_role");
  } catch (e) {
    // 拿不到状态时保守放行：撤回仍生效，禁言由接口自行失败，不误伤检测。
    行 = true;
  }
  管理员缓存.set(gid, { 行, 时: Date.now() });
  if (管理员缓存.size > 2000) 管理员缓存.delete(管理员缓存.keys().next().value);
  return 行;
}
