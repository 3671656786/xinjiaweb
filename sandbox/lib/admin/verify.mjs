// lib/admin/verify.mjs —— 群管功能迁移 2：入群验证（源自钙妻插件 rqyz，2026-12-19 迁移）
// 适配星甲：指令全中文并带「星甲」前缀；黑白混排 UI；ctx.actions.call / dget/dset 数据层；
// 按钮走星甲 actBtn + onCallback（验证答|token|序号）；答题消息在「前缀闸门」之前拦截。
import { randomBytes, randomInt } from "node:crypto";
import { S, dget, dset } from "./../core/base.mjs?v=v1797591139340";
import { api, actBtn, btn, reply, row, 蓝字, delMsg, 取发送消息Id, 禁言, 解除禁言, 查禁言剩余 } from "./../core/qq.mjs?v=v1797591139340";
import { isGm, uid } from "./../core/util.mjs?v=v1797591139340";

const 档 = "游戏数据/群管/入群验证.json";
const 模式集 = ["随机数字", "随机算式", "随机字母"];
const 交互集 = ["初始模式", "蓝字交互", "禁言按钮"];
const 处罚集 = ["踢出", "禁言", "通报"];
const 临时禁言毫秒 = ((29 * 24 + 23) * 3600 + 59 * 60 + 59) * 1000;   // 近 30 天，正常流程会解除
const 答案令 = /^验证答([0-9a-f]{8})(\d{1,2})$/i;
const 按钮令 = /^验证答\|([0-9a-f]{8})\|(\d{1,2})$/i;
const 全消息提示 = "本群还没收到过普通群消息：蓝字和直答要靠它回答案，去开放平台开「接收所有消息」，开不了就换「禁言按钮」";

const 默认 = () => ({
  开: false, 模式: "随机数字", 交互: "蓝字交互", 次数: 5, 限时: 300,
  失败处罚: "踢出", 超时处罚: "踢出", 禁言分钟: 60, 全员禁言放行: true
});

const 夹 = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const 数 = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const 抄 = (v) => ({ ...v, 选项: Array.isArray(v.选项) ? [...v.选项] : [] });

function 规整(v) {
  const d = 默认(); const o = v && typeof v === "object" ? v : {};
  const 处罚 = (x, f) => 处罚集.indexOf(String(x)) >= 0 ? String(x) : f;
  return {
    开: o.开 === true || o.开 === "开",
    模式: 模式集.indexOf(String(o.模式)) >= 0 ? String(o.模式) : d.模式,
    交互: 交互集.indexOf(String(o.交互)) >= 0 ? String(o.交互) : d.交互,
    次数: Math.max(1, 数(o.次数, d.次数)),
    限时: Math.max(10, 数(o.限时, d.限时)),
    失败处罚: 处罚(o.失败处罚, d.失败处罚),
    超时处罚: 处罚(o.超时处罚, d.超时处罚),
    禁言分钟: Math.max(1, 数(o.禁言分钟, d.禁言分钟)),
    全员禁言放行: o.全员禁言放行 !== false
  };
}

function 读全(ctx) {
  const v = dget(ctx, 档, "数据", null);
  const o = v && typeof v === "object" ? v : {};
  return { 群: o.群 && typeof o.群 === "object" ? o.群 : {}, 会话: o.会话 && typeof o.会话 === "object" ? o.会话 : {} };
}
function 写全(ctx, d) { dset(ctx, 档, "数据", d); }
const 键 = (gid, u) => gid + ":" + u;

export const 取配置 = (ctx, gid) => 规整(读全(ctx).群[String(gid)]);
export function 改配置(ctx, gid, fn) { const d = 读全(ctx); const c = 规整(d.群[String(gid)]); fn(c); d.群[String(gid)] = c; 写全(ctx, d); return c; }
export const 取会话 = (ctx, gid, u) => { const v = 读全(ctx).会话[键(gid, u)]; return v && typeof v === "object" ? 抄(v) : null; };
export function 存会话(ctx, s) { const d = 读全(ctx); d.会话[键(s.群, s.人)] = 抄(s); 写全(ctx, d); }
export function 删会话(ctx, gid, u) { const d = 读全(ctx); delete d.会话[键(gid, u)]; 写全(ctx, d); }
export const 全部会话 = (ctx) => { const v = 读全(ctx).会话; return Object.keys(v).map((k) => v[k]).filter((x) => x && typeof x === "object").map(抄); };
export const 按令牌找 = (ctx, token) => 全部会话(ctx).find((s) => String(s.令牌) === token) || null;
export const 本群待验数 = (ctx, gid) => 全部会话(ctx).filter((x) => x.群 === gid).length;

/* ---------- 题目生成（数字 / 算式 / 字母）---------- */
const 随机 = (min, max) => randomInt(min, max + 1);
function 出题(模式) {
  if (模式 === "随机字母") {
    const 字 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    let 答 = ""; for (let i = 0; i < 4; i++) 答 += 字[随机(0, 字.length - 1)];
    return { 题: 答, 答 };
  }
  if (模式 === "随机算式") {
    // 最简单：两个两位数（10~49）相加，结果 20~98，心算一秒出（原多位数/减法太难）
    const a = 随机(10, 49), b = 随机(10, 49);
    return { 题: a + "+" + b + "=?", 答: String(a + b) };
  }
  const 答 = String(随机(1000, 9999)); return { 题: 答, 答 };
}
function 选项(答, 模式) {
  const 池 = [];
  if (模式 === "随机字母") {
    const 字 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    while (池.length < 40) { let s = ""; for (let i = 0; i < 4; i++) s += 字[随机(0, 字.length - 1)]; 池.push(s); }
  } else if (模式 === "随机算式") {
    // 干扰项与答案至少差 3，且拉开到 ±20，避免 12 个选项挤在一起难分辨
    const b = 数(答, 0);
    for (let i = 0; i < 40; i++) { const d = 随机(-20, 20); if (Math.abs(d) >= 3) 池.push(String(Math.max(0, b + d))); }
  } else { for (let i = 0; i < 40; i++) 池.push(String(随机(1000, 9999))); }
  const 洗 = [答, ...池];
  const 见 = new Set([答]); const 出 = [答];
  for (const x of 洗) { if (!见.has(x)) { 见.add(x); 出.push(x); } if (出.length >= 12) break; }
  for (let i = 出.length - 1; i > 0; i--) { const j = 随机(0, i); [出[i], 出[j]] = [出[j], 出[i]]; }
  return 出;
}

/* ---------- 定时器（每题超时 + 过半提醒）---------- */
const 表 = new Map(); const 提醒表 = new Map();
function 丢(map, k) { const t = map.get(k); if (t) { try { t.unref?.(); t.close?.(); } catch (e) {} clearTimeout(t); } map.delete(k); }
function 停表(k) { 丢(表, k); 丢(提醒表, k); }
function 延(ms, fn) { const t = setTimeout(() => { void fn().catch(() => {}); }, Math.max(0, ms)); t.unref?.(); return t; }
function 排程(ctx, s) {
  const k = 键(s.群, s.人); 停表(k);
  const now = Date.now(); const ms = s.到期 - now;
  表.set(k, 延(ms, () => 超时(ctx, s.群, s.人)));
  const nms = 数(s.提醒时, 0) - now;
  if (!s.已提醒 && nms > 0 && nms < ms) 提醒表.set(k, 延(nms, () => 催办(ctx, s.群, s.人)));
}
export function 停全部() { for (const k of new Set([...表.keys(), ...提醒表.keys()])) 停表(k); }
export const 计时器数 = () => 表.size + 提醒表.size;

/* ---------- QQ API ---------- */
const 取 = (ctx, url) => api(ctx, url, { __method: "GET" });
const 管理员缓存 = new Map();
async function 机器人是管理员(ctx, gid) {
  const 命 = 管理员缓存.get(gid); const ttl = 命 && 命.行 ? 300000 : 60000;
  if (命 && Date.now() - 命.时 < ttl) return 命.行;
  let 行 = false;
  try { const r = await 取(ctx, "/v2/groups/" + gid + "/bot_state"); const d = (r && (r.data || r)) || {}; const role = S(d.member_role).toLowerCase(); if (role) 行 = role === "admin" || role === "owner"; else throw new Error("无 member_role"); }
  catch (e) { 行 = true; }
  管理员缓存.set(gid, { 行, 时: Date.now() }); return 行;
}
async function 全员禁言(ctx, gid) {
  try {
    const r = await 取(ctx, "/v2/groups/" + gid + "/restrict_chat_setting"); const d = (r && (r.data || r)) || {};
    const rule = d.global_rule || {}; const mode = S(rule.mode || "none");
    if (mode === "always") return true;
    if (mode !== "schedule") return false;
    const now = Date.now();
    if (Array.isArray(rule.schedule_rules) && rule.schedule_rules.some((x) => x && x.enabled === true && Date.parse(x.start_at) <= now && now <= Date.parse(x.end_at))) return true;
    const 京 = new Date(now + 8 * 3600 * 1000); const 日 = 京.getUTCDay(); const 时秒 = 京.getUTCHours() * 60 + 京.getUTCMinutes();
    const 分 = (x) => { const m = S(x).split(":"); return 数(m[0], 0) * 60 + 数(m[1], 0); };
    return Array.isArray(rule.recurring_rules) && rule.recurring_rules.some((x) => x && x.enabled === true && Array.isArray(x.weekdays) && x.weekdays.indexOf(日) >= 0 && 时秒 >= 分(x.start_time) && 时秒 <= 分(x.end_time));
  } catch (e) { return false; }
}
async function 踢人(ctx, gid, u) {
  try { await api(ctx, "/v2/groups/" + gid + "/batch_remove_members", { member_openids: [u] }); return true; } catch (e) { return false; }
}
async function 发图卡(ctx, gid, 文本, keyboard) {
  const body = { msg_type: 2, markdown: { content: 文本 } };
  if (keyboard) body.keyboard = keyboard;
  // ⚠️ 必须取官方返回的真实 msg_id；旧实现返回自拼的 "m"+Date.now()，撤回会报 400 请求参数无效。
  try { return 取发送消息Id(await api(ctx, "/v2/groups/" + gid + "/messages", body)); } catch (e) { return ""; }
}
async function 撤(ctx, gid, mid) { if (mid) { try { await delMsg(ctx, { scope: "group", group_openid: gid }, mid); } catch (e) {} } }
async function 确认回调(ctx, id) { if (id) { try { await api(ctx, "/interactions/" + id, { __method: "PUT", code: 0 }); } catch (e) {} } }

/* ---------- 文案 ---------- */
const 时钟 = (ms) => { const d = new Date(ms + 8 * 3600 * 1000); return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
const 额 = (s) => Math.max(0, s.次数 - s.已用);
function 处罚说明(c) {
  const 一 = (m) => m === "踢出" ? "踢出本群" : m === "禁言" ? "禁言 " + c.禁言分钟 + " 分钟" : "通报给管理员";
  const f = 一(c.失败处罚), t = 一(c.超时处罚);
  return f === t ? "不通过就" + f : "答错" + f + " · 超时" + t;
}
const 选项行 = (s, 答令) => {
  const 行 = [];
  for (let r = 0; r < 3; r++) { const 格 = []; for (let c = 0; c < 4; c++) { const i = r * 4 + c; 格.push(答令 ? 答令(s.选项[i] ?? "—", i) : String(s.选项[i] ?? "—")); } 行.push(格.join(" · ")); }
  return 行;
};
const 题面 = (s, cfg, opt = {}) => {
  const o = ['<qqbot-at-user id="' + s.人 + '" />', ""];   // 官方新语法 @被验证人（<@openid> 即将弃用）
  if (opt.催) {
    o.push("## 验证还没完成", "", "> 还剩 " + 额(s) + " 次机会 · " + 时钟(s.到期) + " 前完成", "", "**" + s.题.replace(/[`\r\n]/g, "") + "**", "");
  } else {
    o.push("## 入群验证" + (s.名 ? " · " + s.名 : ""), "");
    if (opt.错) o.push("✕ 答错了 · 还剩 **" + 额(s) + " 次**", "");
    o.push("**" + s.题.replace(/[`\r\n]/g, "") + "**", "");
  }
  if (s.交互 === "蓝字交互") {
    o.push(s.模式 === "随机算式" ? "点下面正确的那个，也可以直接发答案" : "点下面和题目一样的那个，也可以直接发答案", "");
    o.push(...选项行(s, (label, i) => 蓝字("验证答" + s.令牌 + i, label)));
  } else if (s.交互 === "禁言按钮") o.push("点下方正确答案的按钮，答对即解除禁言");
  else o.push("直接发送答案即可");
  o.push("", opt.催 ? "" : "> " + 时钟(s.到期) + " 前完成 · 共 " + s.次数 + " 次机会", "> " + 处罚说明(cfg));
  return o.filter((x) => x !== "" || o.indexOf(x) === o.length - 1).join("\n");
};

// 禁言按钮模式的 12 按钮键盘（3 行 × 4 列）；开始 / 答错重发 / 催办都要带，避免二次消息没按钮
function 造键盘(s) {
  const 行组 = [];
  for (let r = 0; r < 3; r++) {
    const b = [];
    for (let c = 0; c < 4; c++) { const i = r * 4 + c; b.push(actBtn("vz" + s.令牌 + i, String(s.选项[i] ?? "—").slice(0, 10), "验证答|" + s.令牌 + "|" + i)); }
    行组.push(row(...b));
  }
  return { content: { rows: 行组 } };
}

/* ---------- 会话状态机 ---------- */
// 被提为管理员/机器人的会话，由 消息检查 里的 role / bot 判断直接取消，这里不再查 /members（实测报 400）。
async function 已晋升(ctx, s) { return false; }
async function 处罚执行(ctx, s, 类) {
  const c = 取配置(ctx, s.群);
  const 方式 = 类 === "超时" ? c.超时处罚 : c.失败处罚;
  const 因 = 类 === "超时" ? "超时未验证" : "验证失败";
  // 禁言按钮模式出题时下了 ~30 天临时禁言；处罚必须先解除，否则再下 60 分钟不会生效。
  // ⚠️ 官方接口状态同步有延迟：del 后立刻 add，接口虽返回成功但实际没禁上（实测）。等待 1 秒再下。
  if (s.已禁) {
    await 解除禁言(ctx, s.群, s.人);
    await new Promise((r) => setTimeout(r, 1000));
  }
  let 果 = "仅通报，未处罚";
  if (方式 === "踢出") 果 = (await 踢人(ctx, s.群, s.人)) ? "已移出本群" : "移出失败：请群主在群设置 / WEB 管理端给机器人开启「移除群成员」权限（机器人须为管理员且身份高于对方）";
  else if (方式 === "禁言") {
    let r = await 禁言(ctx, s.群, s.人, c.禁言分钟 * 60000);
    // ⚠️ 接口返回成功 ≠ 真的禁上（实测解禁后立刻禁言会静默失效）。查询官方状态确认。
    let 生效 = false;
    if (r.ok) {
      await new Promise((r2) => setTimeout(r2, 800));
      let 剩 = await 查禁言剩余(ctx, s.群, s.人);
      if (剩 <= 0 && 剩 !== -1) {
        // 没生效：再等 1 秒重试一次
        await new Promise((r2) => setTimeout(r2, 1000));
        r = await 禁言(ctx, s.群, s.人, c.禁言分钟 * 60000);
        await new Promise((r2) => setTimeout(r2, 800));
        剩 = await 查禁言剩余(ctx, s.群, s.人);
      }
      生效 = r.ok && (剩 > 0 || 剩 === -1);   // -1=查询不可用，按接口成功算
    }
    果 = 生效 ? "已禁言 " + c.禁言分钟 + " 分钟"
      : !r.ok && (r.类 === "机器人" || r.类 === "管理员") ? "该成员是" + r.类 + "，无需验证"
      : !r.ok && r.类 === "无权限" ? "禁言失败：请群主给机器人开启「禁言成员」权限"
      : "禁言未生效：" + (r.原因 || "请稍后重试").slice(0, 40);
  }
  await reply(ctx, { scope: "group", group_openid: s.群 }, '<qqbot-at-user id="' + s.人 + '" /> ' + 因 + " · " + 果, { 标题: "🛡️ 入群验证" });
}
export async function 取消验证(ctx, gid, u, 选项 = {}) {
  const s = 取会话(ctx, gid, u); if (!s) return null;
  停表(键(gid, u)); 删会话(ctx, gid, u);
  if (选项.撤 !== false) await 撤(ctx, gid, s.消息);
  if (s.已禁 && 选项.解禁 !== false) await 解除禁言(ctx, gid, u);
  return s;
}
// 预禁：探测阶段已经下过禁言（禁言按钮模式的 30 天），此处不再重复下，避免两次禁言冲突。
export async function 开始验证(ctx, gid, u, 名, cfg, 入群时 = 0, 预禁 = false) {
  const k = 键(gid, u); 停表(k);
  const q = 出题(cfg.模式); const token = randomBytes(4).toString("hex"); const 到期 = Date.now() + cfg.限时 * 1000;
  let s = {
    群: gid, 人: u, 令牌: token, 答: q.答, 题: q.题,
    选项: cfg.交互 === "初始模式" ? [] : 选项(q.答, cfg.模式),
    模式: cfg.模式, 交互: cfg.交互, 次数: cfg.次数, 已用: 0, 到期,
    消息: "", 已禁: 预禁, 提醒时: Date.now() + Math.round((到期 - Date.now()) / 2), 已提醒: false,
    名: S(名), 入群时
  };
  存会话(ctx, s);
  s.消息 = await 发图卡(ctx, gid, 题面(s, cfg), cfg.交互 === "禁言按钮" ? 造键盘(s) : undefined);
  存会话(ctx, s); 排程(ctx, s);
  // 延迟核对：机器人进群无 bot 字段，靠后续消息 mentions.bot=true 识别；3 秒后命中就静默取消。
  const 令牌 = s.令牌;
  const 核对 = setTimeout(() => {
    try {
      const 现 = 取会话(ctx, gid, u);
      if (现 && 现.令牌 === 令牌 && 是已知机器人(u)) void 取消验证(ctx, gid, u);
    } catch (e) {}
  }, 3000);
  核对.unref?.();
}
export async function 判答(ctx, s, 对, 用户消息) {
  if (对) return 通过(ctx, s);
  return 答错(ctx, s, 用户消息);
}
async function 通过(ctx, s) {
  停表(键(s.群, s.人)); 删会话(ctx, s.群, s.人);
  if (s.已禁) await 解除禁言(ctx, s.群, s.人);
  await 撤(ctx, s.群, s.消息);
  await reply(ctx, { scope: "group", group_openid: s.群 }, '<qqbot-at-user id="' + s.人 + '" /> 验证通过' + (s.已禁 ? " · 禁言已解除" : ""), { 标题: "🛡️ 入群验证" });
}
async function 答错(ctx, s, 用户消息) {
  if (await 已晋升(ctx, s)) return void 取消验证(ctx, s.群, s.人);
  await 撤(ctx, s.群, s.消息);
  if (用户消息 && s.交互 !== "禁言按钮") await 撤(ctx, s.群, 用户消息);
  s.已用 += 1;
  if (s.已用 >= s.次数) { 停表(键(s.群, s.人)); 删会话(ctx, s.群, s.人); await 处罚执行(ctx, s, "失败"); return; }
  if (s.交互 !== "初始模式") s.选项 = 选项(s.答, s.模式);
  存会话(ctx, s);
  s.消息 = await 发图卡(ctx, s.群, 题面(s, 取配置(ctx, s.群), { 错: true }), s.交互 === "禁言按钮" ? 造键盘(s) : undefined);
  存会话(ctx, s); 排程(ctx, s);
}
async function 催办(ctx, gid, u) {
  const s = 取会话(ctx, gid, u); if (!s || s.已提醒 || !(s.到期 > Date.now())) return;
  const 新消息 = await 发图卡(ctx, gid, 题面(s, 取配置(ctx, gid), { 催: true }), s.交互 === "禁言按钮" ? 造键盘(s) : undefined);
  const 现 = 取会话(ctx, gid, u); if (!现 || 现.令牌 !== s.令牌) return;
  现.已提醒 = true;
  if (新消息) { await 撤(ctx, gid, 现.消息); 现.消息 = 新消息; }
  存会话(ctx, 现);
}
export async function 超时(ctx, gid, u) {
  const s = 取会话(ctx, gid, u); if (!s) return;
  if (await 已晋升(ctx, s)) return void 取消验证(ctx, gid, u);
  停表(键(gid, u)); 删会话(ctx, gid, u);
  await 撤(ctx, gid, s.消息);
  await 处罚执行(ctx, s, "超时");
}

/* ---------- 事件 ---------- */
// 实测：进群事件 GROUP_MEMBER_ADD 没有 bot 字段，但后续成员 @ 它时 mentions[] 里带 bot:true。
// 用短期记忆收集"被 @ 且标记 bot"的 openid，出题后延迟核对，命中即取消（覆盖机器人进群场景）。
const 机器人记录 = new Map();   // openid -> 记录时间
function 记机器人(ev) {
  const 列 = (ev && ev.mentions) || [];
  for (const m of 列) {
    if ((m.bot === true || m.bot === "true") && m.member_openid) 机器人记录.set(S(m.member_openid), Date.now());
  }
  if (机器人记录.size > 500) for (const [k, t] of 机器人记录) if (Date.now() - t > 3600000) 机器人记录.delete(k);
}
function 是已知机器人(u) {
  const t = 机器人记录.get(u);
  return !!t && Date.now() - t < 3600000;
}

// 官方实测：消息事件 author.bot=true（用户 2026-12-19 payload 证实）。
// 进群事件 GROUP_MEMBER_ADD 文档未列 bot 字段，但实测事件常带同类标识；
// 按「有实测以日志为准」，把各可能位置都判一遍，命中即认为机器人。
function 事件里是机器人(ev) {
  if (!ev) return false;
  const 可能 = [ev.bot, ev.is_bot, ev.member_bot, ev.author && ev.author.bot, ev.member && ev.member.bot, ev.user && ev.user.bot];
  return 可能.some((x) => x === true || x === "true");
}
export async function 入群触发(ctx, ev) {
  if (!ev) return;
  if (事件里是机器人(ev)) return;   // 机器人（含其他官方机器人）进群一律不出题
  const gid = S(ev.group_openid), u = S(ev.member_openid);
  if (!gid || !u) return;
  if (!await 机器人是管理员(ctx, gid)) return;
  const c = 取配置(ctx, gid); if (!c.开) return;
  if (取会话(ctx, gid, u)) return;
  // ⚠️ 不用 /members/{uid} 判 bot：实测该接口在部分机器人账号报 400，且进群那一刻查不到。
  // 机器人兜底靠「消息检查」：机器人进群后一发言就自动取消其验证会话（实测 author.bot=true 可靠）。
  // 事件本身带 bot 标识的已在函数开头拦截；群主/管理员进群这里从事件 role 判断。
  const 角色 = S((ev.author || {}).member_role || ev.member_role).toLowerCase();
  if (角色 === "admin" || 角色 === "owner" || 角色 === "bot") return;
  // ⭐ 探测禁言识别机器人/管理员：官方接口会拒绝「目标成员为机器人/群主/管理员」。
  //   ⚠️ 关键：探测时长按交互模式一步到位——禁言按钮模式直接下 30 天，其他模式下 5 秒。
  //   避免「先下 5 秒、出题时再下 30 天」两次禁言叠加导致接口冲突报错。
  const 按钮模式 = c.交互 === "禁言按钮";
  const 探测毫秒 = 按钮模式 ? 临时禁言毫秒 : 5000;
  const 探测 = await 禁言(ctx, gid, u, 探测毫秒);
  if (探测.ok) {
    if (ctx && ctx.logger && ctx.logger.info) ctx.logger.info("[xjyl] 入群验证探测：" + u + " → 真人（" + (按钮模式 ? "30天" : "5秒") + "禁言已下）");
  } else if (探测.类 === "机器人" || 探测.类 === "管理员") {
    机器人记录.set(u, Date.now());
    if (ctx && ctx.logger && ctx.logger.info) ctx.logger.info("[xjyl] 入群验证探测：" + u + " → " + 探测.类 + "（放行不出题）");
    return;
  } else {
    // 无权限 / 其他 → 无法判断，按真人出题（不误废验证功能）
    if (ctx && ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] 入群验证探测：" + u + " → " + 探测.类 + "（照常出题）");
  }
  if (c.全员禁言放行 && await 全员禁言(ctx, gid)) return;
  await 开始验证(ctx, gid, u, S(ev.username), c, 数(ev.timestamp, 0), 按钮模式 && 探测.ok);
}
export async function 退群作废(ctx, ev) {
  const gid = S(ev && ev.group_openid), u = S(ev && ev.member_openid);
  if (gid && u) await 取消验证(ctx, gid, u, { 解禁: false });
}
// 普通群消息：先处理待验答题（含蓝字答案指令），返回 true 表示已消费
export async function 消息检查(ctx, ev, 去前缀) {
  if (!ev) return false;
  const 类 = S(ev.t);
  if (类 !== "GROUP_AT_MESSAGE_CREATE" && 类 !== "GROUP_MESSAGE_CREATE") return false;
  const gid = S(ev.group_openid), u = S((ev.author || {}).member_openid);
  if (!gid || !u) return false;
  // 扫描 mentions：被 @ 且标记 bot 的成员若正在待验，立即取消（覆盖"机器人进群被误出题"）
  记机器人(ev);
  for (const s of 全部会话(ctx)) {
    if (s.群 === gid && 是已知机器人(s.人)) await 取消验证(ctx, gid, s.人);
  }
  // 机器人发言（实测 author.bot=true）：若它因进群事件被误出题，这里立即取消其验证，不answer、不处罚。
  if (事件里是机器人(ev)) {
    if (取会话(ctx, gid, u)) await 取消验证(ctx, gid, u);
    return false;
  }
  const 原文 = S(ev.content);
  // 蓝字答案指令：星甲验证答<令牌><序号>（带前缀时 去前缀 已去掉「星甲」）
  const 令 = (去前缀 || "").match(答案令) || 原文.replace(/<qqbot-cmd-input[^>]*>/g, "").match(答案令);
  if (令) {
    const s = 按令牌找(ctx, 令[1].toLowerCase());
    if (!s || s.群 !== gid || s.人 !== u) return true;
    if (s.到期 <= Date.now()) { await 超时(ctx, gid, u); return true; }
    const i = 数(令[2], -1);
    if (i >= 0 && i < s.选项.length) await 判答(ctx, s, s.选项[i] === s.答, S(ev.id));
    return true;
  }
  const s = 取会话(ctx, gid, u);
  if (!s) return false;
  if (s.到期 <= Date.now()) { await 超时(ctx, gid, u); return true; }
  const role = S((ev.author || {}).member_role);
  if (role === "admin" || role === "owner" || role === "bot") { await 取消验证(ctx, gid, u); return false; }
  // 免前缀群：指令是「入群验证 / 验证…」，不能被当成答案；只有非指令的纯文本才算作答
  const 是指令 = /^星甲?(入群验证|验证)/.test(原文) || /^(入群验证|验证)/.test(去前缀 || "");
  if (!是指令) { await 判答(ctx, s, 去前缀 === s.答, S(ev.id)); return true; }
  return false;
}
// 按钮回调（来自 onCallback）：act 形如「验证答|token|序号」
export async function 按钮回调(ctx, ses, act) {
  const m = act.match(按钮令); if (!m) return false;
  const t = ses.目标, u = ses.userId; const gid = S(t && t.group_openid);
  await 确认回调(ctx, S((ses.event || {}).interaction_id || (ses.event || {}).id));
  const s = 按令牌找(ctx, m[1].toLowerCase());
  if (!s || s.群 !== gid || s.人 !== u) return true;
  if (s.到期 <= Date.now()) { await 超时(ctx, gid, u); return true; }
  const i = 数(m[2], -1);
  if (i >= 0 && i < s.选项.length) await 判答(ctx, s, s.选项[i] === s.答, "");
  return true;
}

/* ---------- 重启恢复 ---------- */
export async function 恢复(ctx) {
  const now = Date.now(); const 死 = [];
  for (const s of 全部会话(ctx)) {
    if (!s.群 || !s.人) continue;
    停表(键(s.群, s.人));
    if (!s.消息 || !(数(s.到期, 0) > now)) { 死.push(s); continue; }
    排程(ctx, s);
  }
  for (const s of 死) { 删会话(ctx, s.群, s.人); if (s.已禁) await 解除禁言(ctx, s.群, s.人); }
}

/* ---------- 菜单与指令 ---------- */
const 圆 = (on) => on ? "🟢" : "🔴";
const 令蓝 = (显示, 指令) => 蓝字(指令, 显示);
export function 验证菜单(ctx, gid, 有全消息) {
  const c = 取配置(ctx, gid); const o = [];
  // 全部选项一次列齐，点哪个直接设哪个；当前项用「✓」标出，不必反复发菜单切换。
  const 列 = (当前, 集合, 指令前缀) => 集合.map((x) => 令蓝((x === 当前 ? "✓" : "") + x, 指令前缀 + x)).join(" · ");
  o.push("## 入群验证", "> " + (c.开 ? "🟢 运行中" : "🔴 已关闭") + " · 点蓝字直接设置（发送后生效）", "");
  o.push("**▍开关**", "> " + [["开", c.开], ["关", !c.开]].map(([k, 当前]) => 令蓝((当前 ? "✓" : "") + (k === "开" ? "开启" : "关闭"), "验证开关" + k)).join(" · "), "");
  o.push("**▍题目**", "> " + 列(c.模式, 模式集, "验证模式"), "");
  o.push("**▍交互**", "> " + 列(c.交互, 交互集, "验证交互"), "");
  o.push("**▍机会 / 限时**", "> 次数：" + [3, 5, 10, 20].map((n) => 令蓝((n === c.次数 ? "✓" : "") + n, "验证次数" + n)).join(" · "),
    "> 限时（秒）：" + [60, 180, 300, 600].map((n) => 令蓝((n === c.限时 ? "✓" : "") + n, "验证时长" + n)).join(" · "), "");
  o.push("**▍处罚**", "> 失败：" + 列(c.失败处罚, 处罚集, "验证失败处罚"),
    "> 超时：" + 列(c.超时处罚, 处罚集, "验证超时处罚"),
    "> 禁言（分）：" + [10, 30, 60, 120].map((n) => 令蓝((n === c.禁言分钟 ? "✓" : "") + n, "验证禁言分钟" + n)).join(" · "), "");
  o.push("**▍全员禁言**", "> " + [["开", c.全员禁言放行], ["关", !c.全员禁言放行]].map(([k, 当前]) => 令蓝((当前 ? "✓" : "") + (k === "开" ? "放行" : "照常验证"), "验证全员禁言放行" + k)).join(" · "), "");
  o.push("**▍查看**", "> " + 令蓝("规则", "验证规则") + " · " + 令蓝("待验", "验证待验") + " · " + 令蓝("介绍", "验证介绍"));
  if (!c.开) o.push("", "> 验证关着，新成员进群不会被拦。");
  else if (c.交互 !== "禁言按钮" && !有全消息) o.push("", "> ! " + 全消息提示);
  return o.join("\n");
}
export async function 验证指令(ctx, ses, m) {
  const t = ses.目标, ev = ses.event; const gid = S(t && t.group_openid);
  if (!gid || t.scope !== "group") return false;
  if (!/^验证/.test(m)) return false;
  const 余 = m.slice(2).replace(/^[\s#：:]+/, "").trim();
  const compact = 余.replace(/\s+/g, "");
  const 是管理 = isGm(ev);
  const 发菜单 = async () => { await reply(ctx, t, 验证菜单(ctx, gid, true), { 标题: "🛡️ 入群验证", 行组: [row(btn("v1", "群管帮助", "群管帮助"))] }); };
  if (!compact || compact === "菜单") { await 发菜单(); return true; }
  if (compact === "规则") {
    const c = 取配置(ctx, gid);
    await reply(ctx, t, ["## 当前规则 · " + c.模式, "> 答对才能进群，" + c.次数 + " 次机会，" + c.限时 + " 秒内完成", "> 失败" + c.失败处罚 + " · 超时" + c.超时处罚, "", "**待验** " + 本群待验数(ctx, gid) + " 人"].join("\n"), { 标题: "🛡️ 验证规则" });
    return true;
  }
  if (compact === "待验") {
    const 列 = 全部会话(ctx).filter((x) => x.群 === gid);
    const 行 = ["## 待验证 · " + 列.length + " 人", ""];
    if (!列.length) 行.push("暂无待验证成员");
    else for (const x of 列.slice(0, 12)) 行.push("**" + x.人 + "** · " + 令蓝("取消", "验证取消" + x.令牌));
    await reply(ctx, t, 行.join("\n"), { 标题: "🛡️ 待验证" });
    return true;
  }
  if (compact === "介绍" || compact === "功能介绍") {
    await reply(ctx, t, ["## 入群验证 · 功能介绍", "新成员进群要答对题目才留下；机器人须是本群管理员。", "", "**指令**", "> " + 令蓝("验证开关开/关", "验证开关开") + " · " + 令蓝("验证模式随机数字/随机算式/随机字母", "验证模式随机数字"), "> " + 令蓝("验证交互初始模式/蓝字交互/禁言按钮", "验证交互蓝字交互"), "> " + 令蓝("验证次数5 · 验证时长300 · 验证禁言分钟60", "验证次数5"), "> " + 令蓝("验证失败处罚踢出/禁言/通报 · 验证超时处罚…", "验证失败处罚踢出"), "> " + 令蓝("验证全员禁言放行开/关 · 验证待验 · 验证取消<令牌>", "验证待验")].join("\n"), { 标题: "🛡️ 验证介绍" });
    return true;
  }
  if (!是管理) return true;
  const 取数 = (前) => S(余.slice(前.length).replace(/^[\s:：]*/, "")).trim();
  if (/^取消[0-9a-f]{8}$/i.test(compact)) {
    const tok = compact.slice(2).toLowerCase(); const s = 按令牌找(ctx, tok);
    if (!s || s.群 !== gid) { await reply(ctx, t, "✕ 这条取消链接已失效", { 标题: "🛡️ 入群验证" }); return true; }
    await 取消验证(ctx, gid, s.人);
    await reply(ctx, t, "✓ 已取消验证 · **" + s.人 + "**", { 标题: "🛡️ 入群验证" }); return true;
  }
  if (/^开关(开|关)$/.test(compact)) { const on = compact.endsWith("开"); 改配置(ctx, gid, (c) => { c.开 = on; }); await reply(ctx, t, "✓ 入群验证已" + (on ? "开启" : "关闭"), { 标题: "🛡️ 入群验证" }); return true; }
  if (/^模式(随机数字|随机算式|随机字母)$/.test(compact)) { const v = compact.slice(2); 改配置(ctx, gid, (c) => { c.模式 = v; }); await reply(ctx, t, "✓ 题目换成 " + v, { 标题: "🛡️ 入群验证" }); return true; }
  if (/^交互(初始模式|蓝字交互|禁言按钮)$/.test(compact)) { const v = compact.slice(2); 改配置(ctx, gid, (c) => { c.交互 = v; }); await reply(ctx, t, "✓ 交互换成 " + v, { 标题: "🛡️ 入群验证" }); return true; }
  if (/^次数\d+$/.test(compact)) { const n = Math.max(1, 数(取数("次数"), 5)); 改配置(ctx, gid, (c) => { c.次数 = n; }); await reply(ctx, t, "✓ 最多试 " + n + " 次", { 标题: "🛡️ 入群验证" }); return true; }
  if (/^时长\d+$/.test(compact)) { const n = Math.max(10, 数(取数("时长"), 300)); 改配置(ctx, gid, (c) => { c.限时 = n; }); await reply(ctx, t, "✓ 限时 " + n + " 秒", { 标题: "🛡️ 入群验证" }); return true; }
  if (/^禁言分钟\d+$/.test(compact)) { const n = Math.max(1, 数(取数("禁言分钟"), 60)); 改配置(ctx, gid, (c) => { c.禁言分钟 = n; }); await reply(ctx, t, "✓ 处罚禁言 " + n + " 分钟", { 标题: "🛡️ 入群验证" }); return true; }
  if (/^失败处罚(踢出|禁言|通报)$/.test(compact)) { const v = compact.slice(4); 改配置(ctx, gid, (c) => { c.失败处罚 = v; }); await reply(ctx, t, "✓ 验证失败改为 " + v, { 标题: "🛡️ 入群验证" }); return true; }
  if (/^超时处罚(踢出|禁言|通报)$/.test(compact)) { const v = compact.slice(4); 改配置(ctx, gid, (c) => { c.超时处罚 = v; }); await reply(ctx, t, "✓ 超时改为 " + v, { 标题: "🛡️ 入群验证" }); return true; }
  if (/^(全员禁言放行|免验)(开|关)$/.test(compact)) { const on = compact.endsWith("开"); 改配置(ctx, gid, (c) => { c.全员禁言放行 = on; }); await reply(ctx, t, "✓ 全员禁言时" + (on ? "直接放行" : "照常验证"), { 标题: "🛡️ 入群验证" }); return true; }
  await reply(ctx, t, "✕ 没有这个设置 · 发 **星甲验证** 看菜单", { 标题: "🛡️ 入群验证" });
  return true;
}
