// lib/core/qq.mjs —— 由 index.mjs 拆分（3.0.0）；本文件只放该模块自己的实现，跨模块依赖见顶部 import。
import { 读控制台配置 } from "./../admin/admin.mjs?v=v1797591139340";
import { S, dget, 加前缀指令, 星甲前缀, 自身目录 } from "././base.mjs?v=v1797591139340";
import { 译指令 } from "./../game/translate.mjs?v=v1797591139340";
import fs from "node:fs";
import path from "node:path";

export function cmdInput(fill, show, 原文) {
  const 原0 = S(fill);
  // 2.5.23：英文回调串（autoatk|10 / ba|atk / explore|5 …）自动转成中文指令再填入
  let 译 = 原0;
  try { 译 = 原0 ? S(译指令(原0)) : 原0; } catch (e) { 译 = 原0; }   // 兜底：翻译异常时保持原样
  const 原 = 译 || 原0;
  const 填 = 原 && !/^星甲/.test(原) ? 星甲前缀 + 原 : 原;
  const 显 = S(show === undefined || show === null || show === "" ? 原 : (S(show) === 原0 ? 原 : show));
  // 2.9.4（需求 3/5）：菜单参考页用「原文模式」—— 属性值直接写中文指令原文，不做百分号编码，
  //   这样消息正文里能直接读到「星甲挑战#N」这类指令原文（玩家可读、日志可读、自动化测试可读）；
  //   含会破坏 XML 属性的字符（引号 / 尖括号 / 与号 / 百分号 / 反斜杠 / 换行）时仍退回百分号编码。
  const 属性 = (v) => (原文 && v && !/["'<>&%\\\r\n]/.test(v) ? v : encodeURIComponent(v));
  return '<qqbot-cmd-input text="' + 属性(填) + '" show="' + 属性(显) + '" reference="false"/>';
}


// 蓝色可点击文字（QQ 官方「指令」内联组件，渲染为蓝色、点一下就填好指令）
export function 蓝字(指令, 显示) { return cmdInput(指令, 显示 === undefined || 显示 === null || 显示 === "" ? 指令 : 显示); }


// 2.9.4（需求 3/5）：菜单专用 —— 蓝色，但属性值保留指令原文
export function 蓝字原文(指令, 显示) { return cmdInput(指令, 显示 === undefined || 显示 === null || 显示 === "" ? 指令 : 显示, true); }


// 一组蓝色可点击字：[["指令","显示"], ...] → "显示1  显示2"
export function 蓝链(项) {
  return (Array.isArray(项) ? 项 : [])
    .filter((x) => x && x[0])
    .map((x) => 蓝字(x[0], x[1]))
    .join("  ");
}


export function segMd(text, keyboard) { return { type: "md", data: String(text === undefined || text === null ? "" : text), keyboard: keyboard || null }; }


export function segText(text) { return { type: "text", data: String(text === undefined || text === null ? "" : text) }; }



export const seqMap = new Map();


export function nextSeq(key) {
  const v = (seqMap.get(key) || 0) + 1;
  seqMap.set(key, v);
  return v;
}


export function apiPath(t) {
  if (t.scope === "group") {
    if (!t.group_openid) throw new Error("缺少 group_openid");
    return "/v2/groups/" + t.group_openid + "/messages";
  }
  if (t.user_openid) return "/v2/users/" + t.user_openid + "/messages";
  // 兜底：万一被误判为私聊但有群 openid，仍按群发送
  if (t.group_openid) return "/v2/groups/" + t.group_openid + "/messages";
  throw new Error("缺少 user_openid / group_openid");
}


export async function api(ctx, p, params) {
  if (!ctx || !ctx.actions || !ctx.actions.call) throw new Error("[xjyl] 上下文未就绪");
  return ctx.actions.call(p, params || {}, ctx.adapterName);
}

/* ---------- 群成员禁言（群管模块共用：刷屏 / 入群验证 / 禁发）----------
 * 返回 {ok, 类, 特权, 原因}：类 = 成功 / 机器人 / 管理员 / 无权限 / 其他。
 * ⚠️ 必须区分「目标成员是机器人/管理员」与「机器人自己没权限」。
 */
const 禁言路径 = (gid) => "/v2/groups/" + S(gid) + "/restrict_chat_setting";
export async function 禁言(ctx, gid, u, 毫秒) {
  try {
    await api(ctx, 禁言路径(gid), { members: [{ op: "add", member_openid: S(u), mute_expire_at: new Date(Date.now() + 毫秒).toISOString().replace(/\.\d{3}Z$/, "Z") }] });
    return { ok: true, 类: "成功", 特权: false };
  } catch (e) {
    const 文 = (e && e.message) || String(e || "");
    let 类 = "其他";
    if (/机器人/iu.test(文)) 类 = "机器人";
    else if (/群主|管理员|owner|admin/iu.test(文)) 类 = "管理员";
    else if (/无权限|权限|11253|forbidden|no.?permission|白名单/iu.test(文)) 类 = "无权限";
    return { ok: false, 类, 特权: 类 === "机器人" || 类 === "管理员", 原因: 文 };
  }
}
export async function 解除禁言(ctx, gid, u) {
  try { await api(ctx, 禁言路径(gid), { members: [{ op: "del", member_openid: S(u) }] }); return true; } catch (e) { return false; }
}
// 查某成员是否真被禁言：返回剩余毫秒；查不到 0；查询不可用 -1
export async function 查禁言剩余(ctx, gid, u) {
  try {
    const r = await api(ctx, 禁言路径(gid), { __method: "GET" });
    const d = (r && (r.data || r)) || {};
    const 列 = Array.isArray(d.members) ? d.members : [];
    const 命 = 列.find((x) => S(x.member_openid) === S(u) && x.mute_expire_at);
    return 命 ? Math.max(0, Date.parse(命.mute_expire_at) - Date.now()) : 0;
  } catch (e) { return -1; }
}


// 蓝色艾特：Markdown 里的 `<@openid>` 会被 QQ 渲染成蓝色的 @ 提示
// 2.2.1：按需求「所有功能都要带蓝色艾特，否则发不出去」，群聊/私聊都加。
//  （想只让群聊带艾特，把这里改成 true 即可）
export const 艾特仅在群聊 = false;


export function 艾特前缀(t) {
  const o = t || {};
  if (o.无艾特) return "";
  const id = S(o.mention_openid || o.艾特id);
  if (!id) return "";
  if (艾特仅在群聊 && o.scope !== "group") return "";
  return "<@" + id + ">";
}


export async function sendMd(ctx, t, text, keyboard) {
  // 2.2.6：提示里的指令统一显示为「星甲xxx」
  const 原文 = 加前缀指令(String(text === undefined || text === null ? "" : text));
  const 艾特 = 艾特前缀(t);
  const content = (艾特 && 原文.indexOf("<@") !== 0) ? (艾特 + "\n\n" + 原文) : 原文;
  const body = { content: "", msg_type: 2, markdown: { content: content } };
  if (keyboard) body.keyboard = keyboard;
  const eid = S(t.event_id);
  if (eid) { body.msg_id = eid; body.msg_seq = nextSeq(eid); }
  // 2.5.29：走「发送兜底」—— 被动（带凭证）↔ 主动（不带）可互相兜底
  return 发送兜底(ctx, t, body);
}


/* ---------- 2.9.4 按钮统一构造（修 40034103 keyboard…action 无效） ----------
 * QQ 官方对按钮的要求：id 只能是 [A-Za-z0-9_-] 且 ≤64；每行 ≤5 个、最多 5 行；
 * render_data 必填 label/visited_label/style（style 0~4）；action 必填 type / permission / data，
 * 指令型（type 2）才允许带 enter；提示字段名是 **unsupported_tips**（旧代码写成 unsupport_tips，
 * 少了一个 ed，属于不合规字段）。所有按钮一律走这里生成，避免各处手写结构出错。
 */
export const 按钮样式集 = new Set([0, 1, 2, 3, 4]);


export function 造按钮(o) {
  const 源 = o || {};
  const 类型 = Number(源.type) === 1 ? 1 : 2;
  const 标签 = S(源.label).slice(0, 12) || "按钮";
  let 数据 = S(源.data).slice(0, 90);
  if (!数据) 数据 = 类型 === 1 ? (ACT + "menu") : (星甲前缀 + "菜单");
  const 样式 = 按钮样式集.has(Number(源.style)) ? Number(源.style) : (类型 === 1 ? 1 : 0);
  const 候选id = S(源.id);
  const id = /^[A-Za-z0-9_\-]{1,64}$/.test(候选id) ? 候选id : ("b" + Math.random().toString(36).slice(2, 10));
  const action = { type: 类型, permission: { type: 2 }, data: 数据, unsupported_tips: "当前客户端不支持此操作" };
  if (类型 === 2) action.enter = false;
  return { id: id, render_data: { label: 标签, visited_label: 标签, style: 样式 }, action: action };
}


// 指令按钮：点击把 data 填进输入框（type 2）
export function btn(id, label, data, style) {
  // 2.2.6：按钮点击后填入的指令也统一带「星甲」前缀
  // 2.5.23：英文回调串自动翻译成中文指令（不再出现 `星甲autoatk|10` 这种英文）
  const 原0 = S(data);
  let 译 = 原0;
  try { 译 = 原0 ? S(译指令(原0)) : 原0; } catch (e) { 译 = 原0; }   // 兜底：翻译异常时保持原样
  const 原 = 译 || 原0;
  const 填入 = 原 && !/^星甲/.test(原) ? 星甲前缀 + 原 : 原;
  return 造按钮({ id: id, label: label, data: 填入, style: style, type: 2 });
}


// 回调按钮：点击立刻执行（type 1）—— 保持蓝色（内联按钮不变）
// 2.6.0（需求 5）：改名后回调前缀同步改为 xjylact:；解析端仍兼容旧的 mkact:
export const ACT = "xjylact:";


export function actBtn(id, label, act, style) {
  // 3.1.0（需求）：快捷按钮去掉「⚡」标记，只保留蓝色按钮本身
  const 文 = String(label === undefined || label === null ? "" : label).replace(/^⚡\s*/, "");
  return 造按钮({ id: id, label: 文, data: ACT + S(act), style: style === undefined ? 1 : style, type: 1 });
}


export function row() {
  const list = [];
  for (let i = 0; i < arguments.length; i++) if (arguments[i]) list.push(arguments[i]);
  return { buttons: list.slice(0, 5) };
}


// 整块键盘归一化：结构重造 + id 去重（同一键盘里重复 id 也可能被判 action 无效）
export function kb(rows) {
  const 用 = new Set();
  const out = [];
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || !Array.isArray(r.buttons) || !r.buttons.length) continue;
    const 钮 = [];
    for (const b of r.buttons.slice(0, 5)) {
      if (!b) continue;
      const 归 = 造按钮({
        type: b.action && b.action.type,
        label: b.render_data && b.render_data.label,
        data: b.action && b.action.data,
        style: b.render_data && b.render_data.style,
        id: b.id
      });
      if (用.has(归.id)) 归.id = 归.id.slice(0, 56) + "_" + Math.random().toString(36).slice(2, 6);
      用.add(归.id);
      钮.push(归);
    }
    if (钮.length) out.push({ buttons: 钮 });
    if (out.length >= 5) break;
  }
  return out.length ? { content: { rows: out } } : null;
}


export async function sendSegs(ctx, t, segs) {
  const out = [];
  for (const seg of (Array.isArray(segs) ? segs : [segs])) {
    if (!seg) continue;
    try {
      if (seg.type === "md") out.push(await sendMd(ctx, t, seg.data, seg.keyboard));
      else if (seg.type === "text") out.push(await sendMd(ctx, t, seg.data, null));
      else if (seg.type === "image") out.push(await sendMedia(ctx, t, await uploadPic(ctx, t, seg.data), seg.note));
      else if (seg.type === "video") out.push(await sendMedia(ctx, t, await upload(ctx, t, segData(seg), 2), seg.note));
      else if (seg.type === "audio") out.push(await sendMedia(ctx, t, await upload(ctx, t, segData(seg), 3), seg.note));
      else if (seg.type === "ark") out.push(await sendArkRaw(ctx, t, seg.templateId, seg.kv));
    } catch (e) {
      if (ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] 富媒体发送失败:", seg.type, e);
    }
  }
  return out;
}


// 图片：优先当 URL，其次当 base64/本地文件内容
export function segData(seg) {
  if (seg.url) return { url: seg.url };
  return { data: seg.data };
}


export async function uploadPic(ctx, t, data) {
  const v = String(data === undefined || data === null ? "" : data);
  if (/^https?:\/\//i.test(v)) return upload(ctx, t, { url: v }, 1);
  if (v.indexOf("base64://") === 0) return upload(ctx, t, { data: v.slice(9) }, 1);
  return upload(ctx, t, { data: v }, 1);
}


// 旧版兼容：段_图片url / 段_图片base64 / 段_图片本地 / 段_视频url
export function 段_图片url(url, note) { return { type: "image", data: S(url), note: S(note) }; }


export function 段_图片base64(b64, note) { return { type: "image", data: S(b64), note: S(note) }; }


export function 段_图片本地(ctx, rel, note) {
  try {
    const p = 解析插件相对路径(ctx, rel);
    if (!fs.existsSync(p)) return null;
    return { type: "image", data: fs.readFileSync(p).toString("base64"), note: S(note) };
  } catch (e) { return null; }
}


export function 段_视频url(url, note) { return { type: "video", url: S(url), note: S(note) }; }


export function 段_音频url(url, note) { return { type: "audio", url: S(url), note: S(note) }; }


export function 段_Ark(templateId, kv) { return { type: "ark", templateId: S(templateId), kv: kv || [] }; }


// 插件目录下的相对路径（用于读取 data/ 里的图片资源）
// 解析顺序：① <本文件所在目录>/data/<rel> —— 插件自带资源的标准位置（data/默认资源/text/运势.json …）
//          ② <ctx.pluginPath>/data/<rel>
//          ③ <ctx.dataPath>/<rel>  —— 旧版把资源放在 data/<账号>/<插件>/ 下
//          ④ <插件目录>/<rel>
// 注意：以前只查 ③，而插件自带资源其实在 ①，导致运势签文表 / 运势图 URL.json 永远读不到。
export function 解析插件相对路径(ctx, rel) {
  const r = String(rel === undefined || rel === null ? "" : rel).replace(/\\/g, "/").replace(/^\/+/, "");
  const pluginPath = S(ctx && ctx.pluginPath);
  const dataPath = S(ctx && ctx.dataPath);
  const cands = [];
  if (自身目录) cands.push(path.join(自身目录, "data", r));
  if (pluginPath && pluginPath !== 自身目录) cands.push(path.join(pluginPath, "data", r));
  if (dataPath) cands.push(path.join(dataPath, r));
  if (pluginPath && pluginPath !== 自身目录) cands.push(path.join(pluginPath, r));
  if (自身目录) cands.push(path.join(自身目录, r));
  for (const c of cands) {
    try { if (c && fs.existsSync(c)) return c; } catch (e) { /* 继续尝试下一个 */ }
  }
  return cands[0] || r;
}


// 取发送结果里的消息 id（旧版常用）
export function 取发送消息Id(result) {
  const o = result || {};
  const d = (o.data && typeof o.data === "object") ? o.data : o;
  return S(d.id || d.msg_id || d.message_id || o.id || o.msg_id);
}


// ---------- Ark 模板消息（msg_type 3） ----------
export async function sendArkRaw(ctx, t, templateId, kv) {
  const body = { msg_type: 3, ark: { template_id: Number(templateId) || templateId, kv: Array.isArray(kv) ? kv : [] } };
  const eid = S(t.event_id);
  if (eid) { body.msg_id = eid; body.msg_seq = nextSeq(eid); }
  return api(ctx, apiPath(t), body);
}


// 旧版兼容：发Ark / 指令钮 / 构建点歌Footer键盘
export async function 发Ark(ctx, t, templateId, kv) { return sendArkRaw(ctx, t, templateId, kv); }


export function 指令钮(id, label, data, style) { return btn(id, label, data, style); }


export function 构建点歌Footer键盘() {
  return kb([row(btn("bt_music", "音乐系统", "音乐系统"), btn("bt_fav", "个人歌单", "个人歌单"), btn("bt_home", "返回首页", "菜单"))]);
}


// 互动回调场景的主动回复（去掉 msg_id）
export async function 发互动回复(ctx, t, segs) { return sendSegs(ctx, await active(t), segs); }


// 音乐 Ark 卡片（官方模板 24）；失败时调用方可回退 Markdown 卡
export async function 发音乐Ark(ctx, t, d) {
  const kv = [
    { key: "#PROMPT#", value: S(d.歌名) || "音乐" },
    { key: "#METADATA#", value: S(d.链接) },
    { key: "#TITLE#", value: S(d.歌名) },
    { key: "#SINGER#", value: S(d.歌手) },
    { key: "#IMG#", value: S(d.封面) },
    { key: "#MUSIC_URL#", value: S(d.链接) }
  ];
  return sendArkRaw(ctx, t, 24, kv);
}


export async function 发音乐卡片(ctx, t, d) {
  try { await 发音乐Ark(ctx, t, d); return true; }
  catch (e) { return false; }
}


export async function 发音乐语音(ctx, t) {
  await reply(ctx, t, "官方机器人不支持语音消息，请用音频（`选歌序号`）播放。", { 标题: "🎵 语音" });
}


export async function 发视频(ctx, t, url, note) { return sendMedia(ctx, t, await upload(ctx, t, { url: url }, 2), note); }


export async function 发图片(ctx, t, url, note) { return sendMedia(ctx, t, await uploadPic(ctx, t, url), note); }


// ---------- 响应耗时（3.3.22：两个并存）----------
// 响应用时 = 服务器处理用时（服务器收到事件 → 完成回复），即原来的口径，保持不变
// 回复耗时 = 端到端真实延时（QQ 发出消息 → 完成回复），含网络传输 + 排队
export let 本次请求开始 = 0;     // 服务器开始处理时刻（响应用时起点）
export let 本次消息发送 = 0;     // QQ 消息发送时刻（回复耗时起点），拿不到则为 0

/* 3.3.24：登记两个起点（多重兜底，确保两行耗时都能显示）。
 * · 服务器起点恒为 Date.now()（原行为，绝不改）。
 * · QQ 起点取消息发送时间，字段位置/格式按真实事件尽量兼容：
 *   顶层 event.timestamp / event.d.timestamp / event.data.timestamp，
 *   值支持数字（秒或毫秒）与 ISO 时间字符串。
 *   ⚠️ 历史 bug：v3.3.22 只读 event.d.timestamp（真实时间在顶层）→ 不显示；
 *      v3.3.23 虽兼容字段位置，但若事件时间格式异常仍可能取不到。
 *      本次加「最终兜底」：实在拿不到 QQ 时间时，回复耗时退化为与响应用时同源，
 *      保证两行始终显示，不再出现只有一行。 */
export function 标记请求开始(event) {
  const now = Date.now();
  本次请求开始 = now;
  本次消息发送 = 0;
  try {
    const d = (event && event.d) || {};
    const data = (event && event.data) || {};
    const 候选 = [event && event.timestamp, d.timestamp, data.timestamp];
    for (const v of 候选) {
      if (v === undefined || v === null || v === "") continue;
      let ms = 0;
      if (typeof v === "number" || /^\d+$/.test(String(v))) {
        const ts = Number(v);
        if (!Number.isFinite(ts) || ts <= 0) continue;
        ms = ts < 1e12 ? ts * 1000 : ts;          // 秒 → 毫秒
      } else {
        const parsed = Date.parse(String(v));      // ISO 字符串兜底
        if (Number.isFinite(parsed)) ms = parsed;
      }
      // 只接受「距今 0 ~ 5 分钟」；未来/过旧一律忽略，继续试下一个候选
      if (ms && ms <= now + 2000 && now - ms <= 5 * 60 * 1000) { 本次消息发送 = ms; break; }
    }
  } catch (e) { /* 解析异常 → 走下方兜底 */ }
  // 最终兜底：拿不到 QQ 时间就用服务器起点，保证「回复耗时」那一行一定显示。
  if (!本次消息发送) 本次消息发送 = 本次请求开始;
}

function 合法耗时(起点) {
  if (!起点) return null;
  const 差 = Date.now() - 起点;
  // 事件回调没重置起点、时钟偏差等会产生离谱数字，超过 60 秒不显示。
  return Number.isFinite(差) && 差 >= 0 && 差 <= 60000 ? 差 : null;
}

export function 耗时后缀() {
  const 用 = 合法耗时(本次请求开始);
  let 回 = 合法耗时(本次消息发送);
  // 双保险：万一起点登记环节被跳过（如未走 标记请求开始），也让回复耗时至少等于响应用时。
  if (回 === null && 用 !== null) 回 = 用;
  let s = "";
  if (用 !== null) s += "\n\n> 响应用时: " + 用 + "ms";
  if (回 !== null) s += "\n> 回复耗时: " + 回 + "ms";
  return s;
}


/* ---------- 2.9.3 常驻公告：每条消息「响应用时」下方的灰色公告 ----------
 * 数据源：控制台配置「常驻公告」（dataPath/config.json），支持换行，最多 5 行。
 * 样式：沿用本插件既有的灰色语法 —— Markdown 引用块（`> ` 前缀），与「响应用时」同一套。
 * 关闭：空字符串 / 纯空白 / 纯换行。
 */
export const 公告最多行数 = 5;


export function 常驻公告后缀(ctx) {
  let 文 = "";
  try { 文 = S(读控制台配置(ctx)["常驻公告"]); } catch (e) { 文 = ""; }
  if (!文 || !文.trim()) return "";
  let 行 = 文.replace(/\r\n?/g, "\n").split("\n");
  // 去掉首尾空行，中间空行保留（用于分段）
  while (行.length && !S(行[0]).trim()) 行.shift();
  while (行.length && !S(行[行.length - 1]).trim()) 行.pop();
  if (!行.length) return "";
  if (行.length > 公告最多行数) {
    // 超出 5 行：截断并把「…」接在第 5 行行尾，保证总行数仍是 5 行
    行 = 行.slice(0, 公告最多行数);
    行[公告最多行数 - 1] = S(行[公告最多行数 - 1]) + " …";
  }
  return "\n\n" + 行.map((x) => (S(x).trim() ? "> " + x : ">")).join("\n");
}


/* ---------- 同款插件链接（每条消息最底部一个独立入口） ----------
 * 显示只有「同款插件」四个字（markdown 链接语法 [文字](url)），不会把长链接露出来。
 * 3.1.15：改用**灰色字体**（引用块 `> ` 前缀），与「响应用时」「常驻公告」的灰字风格一致，
 *   不再是一行突兀的黑字 —— 既不打断正文阅读，也不抢内容的注意力。
 * 放在「响应用时」「常驻公告」之后，互不冲突；无耗时消息（o.无耗时）也照常显示。
 */
export const 同款插件仓库 = "https://github.com/3671656786/GF-plugin-xjyl";
export function 同款插件后缀() {
  return "\n\n> [同款插件](" + 同款插件仓库 + ")";
}


// 3.2.1：未绑定 QQ 号的用户，每条回复尾部加灰字「点击绑定账号」蓝字（点了自动输入绑定指令）。
//   不导入 bind.mjs（避免循环依赖），直接读它的绑定反查存档。
function 未绑定引导(ctx, t, 正文) {
  if (!ctx || !t || t.scope !== "group") return "";
  const u = S(t.user_openid);
  if (!u) return "";
  if (/绑定|🔗|绑定账号/.test(正文)) return "";        // 绑定相关消息本身不加，避免套娃
  try {
    const v = dget(ctx, "游戏数据/群管/绑定反查.json", u, null);
    if (!v) return "\n\n> " + 蓝字("绑定账号", "点击绑定账号");
    const o = typeof v === "object" ? v : JSON.parse(v);
    if (o && o.qq) return "";                          // 已绑定 → 不显示
  } catch (e) { /* 读不到按未绑定处理 */ }
  return "\n\n> " + 蓝字("绑定账号", "点击绑定账号");
}

export async function reply(ctx, t, text, opts) {
  const o = opts || {};
  const head = S(o.标题);
  // 2.2.6：提示里的指令统一显示为「星甲xxx」
  const body = 加前缀指令(String(text === undefined || text === null ? "" : text)).replace(/\n{3,}/g, "\n\n");
  const tail = o.无耗时 ? "" : 耗时后缀();
  // 2.9.3：常驻公告追加在「响应用时」下面（配置为空时不追加）
  const 公告 = 常驻公告后缀(ctx);
  const 引导 = o.无绑定引导 ? "" : 未绑定引导(ctx, t, (head ? head + "\n" + body : body));
  const full = (head ? ("### " + head + "\n\n" + body) : body) + 引导 + tail + 公告 + 同款插件后缀();
  let keyboard = null;
  if (Array.isArray(o.行组) && o.行组.length) keyboard = kb(o.行组);
  else if (Array.isArray(o.按钮) && o.按钮.length) keyboard = kb([row.apply(null, o.按钮)]);
  // 允许单条回复关闭蓝色艾特：reply(ctx, t, "...", { 无艾特: true })
  // 2.5.29：支持 { 艾特id: openid } 指定要 @ 的人（进群提示 @ 新成员）
  let 目标 = o.无艾特 ? Object.assign({}, t, { 无艾特: true }) : t;
  if (o.艾特id) 目标 = Object.assign({}, 目标, { 艾特id: S(o.艾特id) });
  return sendSegs(ctx, 目标, [segMd(full, keyboard)]);
}


// 富媒体：先上传拿 file_info，再以 msg_type 7 发送
export async function upload(ctx, t, opts, fileType) {
  const body = { file_type: fileType || 1, srv_send_msg: false };
  if (opts.url) body.url = S(opts.url);
  if (opts.data) body.file_data = opts.data;
  let p;
  if (t.scope === "group") {
    if (!t.group_openid) throw new Error("缺少 group_openid");
    body.group_openid = t.group_openid;
    p = "/v2/groups/" + t.group_openid + "/files";
  } else {
    if (!t.user_openid) throw new Error("缺少 user_openid");
    p = "/v2/users/" + t.user_openid + "/files";
  }
  const res = await api(ctx, p, body);
  const info = S(res && res.file_info);
  if (!info) throw new Error("富媒体上传未返回 file_info");
  return info;
}


export async function sendMedia(ctx, t, fileInfo, note) {
  const body = { msg_type: 7, media: { file_info: fileInfo } };
  const c = S(note);
  if (c) body.content = c.slice(0, 100);
  const eid = S(t.event_id);
  if (eid) { body.msg_id = eid; body.msg_seq = nextSeq(eid); }
  return 发送兜底(ctx, t, body);
}


export async function sendAudio(ctx, t, url, note) { return sendMedia(ctx, t, await upload(ctx, t, { url: url }, 3), note); }


export async function sendVideo(ctx, t, url, note) { return sendMedia(ctx, t, await upload(ctx, t, { url: url }, 2), note); }


export async function delMsg(ctx, t, id) {
  const mid = S(id);
  if (!mid) throw new Error("message_id 为空");
  if (t.scope === "group") return api(ctx, "/v2/groups/" + S(t.group_openid) + "/messages/" + mid, { __method: "DELETE" });
  return api(ctx, "/v2/users/" + S(t.user_openid) + "/messages/" + mid, { __method: "DELETE" });
}


export async function ack(ctx, iid, code) {
  const id = S(iid);
  if (!id) return null;
  return api(ctx, "/interactions/" + id, { code: code === undefined ? 0 : code, __method: "PUT" });
}


// 2.5.29：发送兜底（修「没开主动消息 → 点 ⚡ 按钮报 40034105 无权限」）
//   规则：先用当前凭证发（有 event_id 就是被动消息）；失败就换另一条路再试一次。
//   ① 被动失败（msg_id 过期 / 事件不支持回复 / 超次数）→ 去掉凭证转**主动**
//   ② 主动失败（40034105 无权限 / 40034100 超频控）→ 有 event_id 就转**被动**
//   两条都失败才抛出，并把两次错误都写进日志，方便定位。
export function 错误摘要(e) {
  return S(e && (e.message || e.msg || e)).slice(0, 200);
}


/* ---------- 2.9.4 发送侧加固（修 runoob 三类报错） ----------
 * 40034101「msg_id 无效或越权」：同一个 msg_id（event_id）只能被动回复**一次**，
 *   而且只在 5 分钟窗口内有效。→ ① 成功后标记已用，同一凭证再发就走主动；
 *   ② 命中 40034101 立即降级主动（去掉 msg_id/msg_seq）重发；③ 请求已超过 5 分钟直接走主动。
 * 40034103「keyboard…action 无效」：按钮结构不合规（旧代码字段名 unsupport_tips 写错、id 重复等）。
 *   → kb() 已统一重造结构；万一仍被判非法，这里去掉 keyboard 再发一次（宁可没按钮，也不丢消息）。
 * 40034105 / 40034100：无主动消息权限 / 频控，日志里单独点名。
 */
export const 已用凭证 = new Map();

// 3.3.4：msg_id → { t: 首次成功使用时间, n: 已回复次数 }
// 3.5.5 修正：官方文档「消息收发概述 / 发送群聊消息」明确——
//   群聊 / 单聊被动消息有效期 **60 分钟**（每消息可回复 5 次，机器人是群主/管理员时 50 次）；
//   **5 分钟是频道的规则**，旧实现把频道规则套到群聊，导致超过 5 分钟的群消息凭证被提前判废、
//   退化走主动消息 → 未开通主动权限时报 40034105（进群提示不发言）。
//   出处：https://bot.qq.com/wiki/develop/api-v2/server-inter/message/overview.html
//         https://bot.qq.com/wiki/develop/api-v2/autogen/api/v2_groups_group_openid_messages.post.html
export const 被动窗口毫秒 = 60 * 60 * 1000;
const 被动回复上限 = 5;


export function 清理已用凭证() {
  const 现在 = Date.now();
  for (const [k, v] of Array.from(已用凭证)) if (!v || !v.t || 现在 - Number(v.t) > 被动窗口毫秒) 已用凭证.delete(k);
  // 兜底：极端情况下（大量不同事件）防止 Map 无限增长
  if (已用凭证.size > 800) { let i = 0; for (const k of Array.from(已用凭证.keys())) { 已用凭证.delete(k); if (++i > 400) break; } }
}


// 凭证可用：窗口内且未达回复上限
export function 凭证可用(id) {
  const k = S(id);
  if (!k) return false;
  const v = 已用凭证.get(k);
  if (!v) return true;
  const 用 = Number(v.t) || 0;
  if (!用 || Date.now() - 用 > 被动窗口毫秒) return true;   // 过期视作可用（会被新时间覆盖）
  return Number(v.n || 0) < 被动回复上限;
}


// 兼容旧调用：只记时间（内部归一到新结构）
export function 标记凭证已用(id) {
  const k = S(id);
  if (!k) return;
  const v = 已用凭证.get(k);
  if (v && Date.now() - Number(v.t) <= 被动窗口毫秒) 已用凭证.set(k, { t: v.t, n: Number(v.n || 0) + 1 });
  else 已用凭证.set(k, { t: Date.now(), n: 1 });
  清理已用凭证();
}


// 失败原因只写一次（同一错误码 + 同一摘要不重复刷日志）
export const 已报错误 = new Set();


export function 报发送错误(ctx, 标签, e) {
  const 摘 = 错误摘要(e);
  const 码 = (摘.match(/40034[0-9]{3}/) || [""])[0];
  const 键 = 码 + "|" + 摘.slice(0, 60);
  if (已报错误.has(键)) return;
  已报错误.add(键);
  if (已报错误.size > 200) 已报错误.clear();
  const 说明 = (码 === "40034101" || 码 === "40034024") ? "（msg_id 无效/越权：该事件已被回复过/超窗口/互动事件不支持当 msg_id，已降级为主动消息）"
    : 码 === "40034103" ? "（键盘/按钮结构非法：已按统一构造重造，必要时去键盘重发）"
      : 码 === "40034105" ? "（未开启主动消息权限，或该事件不支持被动回复）"
        : 码 === "40034100" ? "（触发频控，请降低发送频率）" : "";
  if (ctx && ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] " + 标签 + "：" + 摘 + 说明);
}


/* 3.0.0：主动消息可用性缓存 —— 一旦命中 40034105（未开通主动消息），30 分钟内不再尝试主动，
 *   免得群成员进出这类「没有被动凭证」的事件每次刷一堆 WARN。 */
let 主动可用至 = 0;
export function 主动可用() { return Date.now() >= 主动可用至; }
export function 标记主动不可用(毫秒) { 主动可用至 = Date.now() + (Number(毫秒) || 30 * 60 * 1000); }

export async function 发送兜底(ctx, t, body) {
  const 主 = Object.assign({}, body);
  // ③ 请求已超过被动窗口 → 直接走主动，别浪费一次必失败的重试
  if (S(主.msg_id) && 本次请求开始 && Date.now() - 本次请求开始 > 被动窗口毫秒) {
    delete 主.msg_id; delete 主.msg_seq;
  }
  // ① 同一凭证只用一次：已用过 → 直接走主动
  if (S(主.msg_id) && !凭证可用(主.msg_id)) {
    delete 主.msg_id; delete 主.msg_seq;
  }
  let 错1 = null;
  try {
    const r = await api(ctx, apiPath(t), 主);
    if (S(主.msg_id)) 标记凭证已用(主.msg_id);
    return r;
  } catch (e) { 错1 = e; }
  const 摘1 = 错误摘要(错1);
  // 40034103：按钮非法 → 去键盘重发（同一条路，保留 msg_id）
  if (/40034103/.test(摘1) && 主.keyboard) {
    报发送错误(ctx, "按钮结构非法，已去键盘重发", 错1);
    const 无键盘 = Object.assign({}, 主);
    delete 无键盘.keyboard;
    try {
      const r = await api(ctx, apiPath(t), 无键盘);
      if (S(无键盘.msg_id)) 标记凭证已用(无键盘.msg_id);
      return r;
    } catch (e1b) { 错1 = e1b; }
  }
  // 3.1.20：40034024「msg_id无效或越权」与 40034101 同类 —— 互动回调的 interaction id 当 msg_id
  //   常被判无效/越权。两者都降级主动，并**清除主动不可用缓存**（用户已确认主动消息开通，
  //   历史误判的 40034105 缓存不能挡住回调按钮的回复）。
  if (/40034105/.test(摘1)) {
    标记主动不可用();
    报发送错误(ctx, "主动消息未开通（40034105），已跳过主动发送", 错1);
  }
  if (/40034101|40034024/.test(摘1)) {
    报发送错误(ctx, "被动回复失败（msg_id 失效），已降级为主动消息", 错1);
    if (S(主.msg_id)) 标记凭证已用(主.msg_id);   // 失效凭证不再重试
    主动可用至 = 0;                            // 强制允许这次降级走主动
  }
  const 备用 = Object.assign({}, body);
  if (S(主.msg_id)) {
    // ② 被动失败（含 40034101 msg_id 失效）→ 主动；但已知未开通主动消息就直接放弃，不白试一次
    if (!主动可用()) {
      报发送错误(ctx, "被动回复失败，且宿主未开通主动消息（已跳过）", 错1);
      throw 错1;
    }
    delete 备用.msg_id;
    delete 备用.msg_seq;
  } else {
    // 主动失败 → 被动（用 event_id / 备用凭证；已用过的凭证不再试）
    const 凭证 = S(t && (t.event_id || t.备用event_id));
    if (!凭证 || !凭证可用(凭证)) {
      报发送错误(ctx, "主动消息发送失败且无可用被动凭证", 错1);
      throw 错1;
    }
    备用.msg_id = 凭证;
    备用.msg_seq = nextSeq(凭证);
  }
  try {
    const r = await api(ctx, apiPath(t), 备用);
    if (S(备用.msg_id)) 标记凭证已用(备用.msg_id);
    return r;
  } catch (e2) {
    // 40034103 的第二次机会：备用这条路再去掉键盘
    if (/40034103/.test(错误摘要(e2)) && 备用.keyboard) {
      const 无键盘 = Object.assign({}, 备用);
      delete 无键盘.keyboard;
      try {
        const r = await api(ctx, apiPath(t), 无键盘);
        if (S(无键盘.msg_id)) 标记凭证已用(无键盘.msg_id);
        return r;
      } catch (e2b) { 报发送错误(ctx, "发送失败（被动/主动/去键盘均已尝试）", e2b); throw e2b; }
    }
    报发送错误(ctx, "发送失败（被动/主动均已尝试）", e2);
    throw e2;
  }
}


// 互动回调场景：优先**被动回复**（QQ 文档：INTERACTION_CREATE 的 id 可作 event_id 做被动回复）
// 2.5.29：上一版这里把 event_id 剥掉 → 没开主动消息的机器人点 ⚡ 按钮必然 400（40034105）。
//   现在保留 event_id（被动优先），发送兜底会在被动不可用时自动转主动。
export async function active(t) {
  const o = {};
  for (const k in t) if (k !== "interactionId") o[k] = t[k];
  return o;
}
