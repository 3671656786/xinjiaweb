// lib/admin/notify.mjs —— 群管功能迁移 6：进退通知增强（源自钙妻插件 group_jt，2026-12-19 迁移）
// 适配星甲：可配置文案模板 + 变量引擎；发送机制（被动回复凭证/头像/艾特）仍由 misc.mjs 负责，本模块只出文案。
// 无循环依赖：本模块不导入 misc.mjs。默认文案复刻星甲现有样式，老用户不升级配置也看到一样提示。
import { S, dget, dset } from "./../core/base.mjs?v=v1797591139340";
import { api, reply, row, btn, 蓝字 } from "./../core/qq.mjs?v=v1797591139340";
import { P, uid, isGm } from "./../core/util.mjs?v=v1797591139340";
import { isOwner } from "./admin.mjs?v=v1797591139340";

const 档 = "游戏数据/群管/进退通知.json";
// 默认文案：头像由 misc.mjs 单独发，这里只做文字。
// 3.5.7-rc.21：移除删除线、每项独立成段（用户要求清晰分行）。
//   ⚠️ [艾特:目标] 必须独立成段，不能嵌在 [标题] 里（嵌套会保留原样，钙妻既定行为）。
//   ⚠️ QQ 卡片 markdown 里单个 \n 常被折叠成空格，段落之间必须用空行 \n\n 才会真正换行
const 默认进群 = "[艾特:目标] 欢迎来到[群名]\n\nID：[用户ID]\n\n进群时间：[现在时间]\n\n本群现有 [现群人数] 人\n\n如需关闭提示，请艾特我发“入群欢迎”";
const 默认退群 = "有成员离开了[群名]\n\nID：[用户ID]\n\n退群时间：[现在时间]\n\n本群现有 [现群人数] 人\n\n如需关闭提示，请艾特我发“入群欢迎”";
const 默认 = () => ({ 开: true, 进群文案: 默认进群, 退群文案: 默认退群 });
const 数x = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
function 规整(v) {
  const o = v && typeof v === "object" ? v : {};
  const 文 = (x, df) => typeof x === "string" && x.trim() ? x.replace(/\r\n/g, "\n") : df;
  return { 开: o.开 !== false && o.开 !== "关", 进群文案: 文(o.进群文案, 默认进群), 退群文案: 文(o.退群文案, 默认退群) };
}
export function 读配置(ctx, gid) { return 规整(dget(ctx, 档, String(gid), null)); }
export function 改配置(ctx, gid, fn) { const c = 读配置(ctx, gid); fn(c); dset(ctx, 档, String(gid), 规整(c)); return c; }
// 兼容星甲旧开关：未配置过新档时，读取 P.入群欢迎 的旧开关值
export function 开关(ctx, gid) {
  const v = dget(ctx, 档, String(gid), null);
  if (v && typeof v === "object" && (v.开 === false || v.开 === "关")) return false;
  if (v && typeof v === "object" && (v.开 === true || v.开 === "开")) return true;
  return S(dget(ctx, P.入群欢迎, String(gid), "开启")) !== "关闭";
}

/* ==================== 变量引擎（4 层嵌套，对齐钙妻） ==================== */
const 转义 = (s) => String(s == null ? "" : s).replace(/\*/g, "\\*");
function 时间文(v) {
  let n = 数x(v, 0); if (!n) return "";
  if (n < 1e12) n *= 1000;
  // 3.5.7-rc.20：按 UTC+8 墙上时间算（服务器多为 UTC，用本地 getHours 会少 8 小时）
  const d = new Date(n + 8 * 3600 * 1000);
  if (Number.isNaN(d.getTime())) return "";
  const p = (x) => String(x).padStart(2, "0");
  return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate()) + " "
    + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + ":" + p(d.getUTCSeconds());
}
function 头像图(url, w, h, alt) { return url ? "![" + alt + "#" + w + "px #" + h + "px](" + url + ")" : ""; }
// 群信息（群名/人数/群主）带缓存，接口无权限时兜底空串
const 群缓存 = new Map();
async function 取群信息(ctx, gid) {
  const 命 = 群缓存.get(gid); if (命 && Date.now() - 命.时 < 300000) return 命.数;
  let 数 = {};
  try {
    const r = await api(ctx, "/v2/groups/" + gid + "/info", { __method: "GET" });
    const d = (r && (r.data || r)) || {};
    数 = { 群名: S(d.group_name), 人数: d.group_member_num, 群主: S(d.owner_openid) };
  } catch (e) { 数 = {}; }
  群缓存.set(gid, { 数, 时: Date.now() }); return 数;
}
function 成员头像(ctx, openid) {
  if (!openid) return "";
  const appId = S(ctx && ctx.frameworkEnv && (ctx.frameworkEnv.appId || ctx.frameworkEnv.botAppId));
  if (appId) return "https://q.qlogo.cn/qqapp/" + appId + "/" + openid + "/640";
  if (/^\d{5,}$/.test(openid)) return "https://q4.qlogo.cn/g?b=qq&nk=" + openid + "&s=640";
  return "";
}
const 最大嵌套 = 4;
function 渲染模板(tpl, ctx, gid, event, 群) {
  const 目标是退群 = S(event && event.t) === "GROUP_MEMBER_REMOVE";
  const u = S(uid(event) || (event && event.member_openid));
  const 群主 = S(群.群主);
  const 进群时 = 时间文(event && event.timestamp ? 数x(event.timestamp, 0) * 1000 : "") || 时间文(Date.now());
  const 目标头像 = 成员头像(ctx, u);
  const 群主头像 = 群主 ? 成员头像(ctx, 群主) : "";
  const 闭 = (s, i) => { let lv = 1; for (let j = i + 1; j < s.length; j++) { if (s[j] === "[") lv++; else if (s[j] === "]") { lv--; if (!lv) return j; } } return -1; };
  const 单元 = (inner, 深) => {
    const v = String(inner).trim(); const 原样 = 转义("[" + inner + "]");
    if (深 >= 最大嵌套) return 原样;
    let m;
    if (/^艾特\s*:\s*群主ID$/.test(v)) return 群主 && !(目标是退群 && 群主 === u) ? '<qqbot-at-user id="' + 群主 + '" />' : 群主;
    if ((m = v.match(/^艾特\s*:\s*([^\]\s]+)$/)) || v === "艾特目标") {
      if (深 > 0) return 原样;
      const 谁 = v === "艾特目标" ? u : String(m[1]).trim();
      const 对象 = 谁 === "目标" ? u : 谁;
      return 目标是退群 && 对象 === u ? 对象 : '<qqbot-at-user id="' + 对象 + '" />';
    }
    if (v === "用户ID" || v === "目标ID") return u;
    if ((m = v.match(/^标题\s*,\s*(一号|二号)\s*:\s*(.+)$/))) return (m[1] === "一号" ? "# " : "## ") + 解(m[2].trim(), 深 + 1);
    if ((m = v.match(/^文字\s*,\s*(加粗|斜体|加粗斜体|删除线|下划线)\s*:\s*(.+)$/))) {
      const c = 解(m[2].trim(), 深 + 1);
      const 样 = { 加粗: "**" + c + "**", 斜体: "_" + c + "_", 加粗斜体: "***" + c + "***", 删除线: "~~" + c + "~~", 下划线: "__" + c + "__" };
      return 样[m[1]] ?? 原样;
    }
    if (v === "现群人数") return 群.人数 == null ? "" : String(群.人数);
    if (v === "群名") return 群.群名;
    if (v === "群ID") return gid;
    if (v === "群主ID") return 群主;
    if (v === "现在时间") return 时间文(Date.now());
    if (v === "进群时间" || v === "退群时间") return 进群时;
    if ((m = v.match(/^目标头像\s*,\s*大小\s*:\s*\d+\s*\*\s*\d+\s*,\s*预览\s*:\s*(\d+)\s*\*\s*(\d+)$/))) return 头像图(目标头像, m[1], m[2], "目标头像");
    if ((m = v.match(/^群主头像\s*,\s*大小\s*:\s*\d+\s*\*\s*\d+\s*,\s*预览\s*:\s*(\d+)\s*\*\s*(\d+)$/))) return 头像图(群主头像, m[1], m[2], "群主头像");
    return 原样;
  };
  function 解(s, 深) {
    const 出 = []; let 纯 = "";
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== "[") { 纯 += s[i]; continue; }
      const end = 闭(s, i); if (end < 0) { 纯 += s[i]; continue; }
      出.push(转义(纯)); 纯 = "";
      出.push(单元(s.slice(i + 1, end), 深)); i = end;
    }
    出.push(转义(纯)); return 出.join("");
  }
  return 解(String(tpl || ""), 0);
}
// 供 misc.mjs 调用：渲染出最终文案（异步，因为要取群信息）
export async function 渲染提示(ctx, event, 类型) {
  const gid = S(event && event.group_openid);
  const c = 读配置(ctx, gid);
  const 群 = await 取群信息(ctx, gid);
  const tpl = 类型 === "add" ? c.进群文案 : c.退群文案;
  const 文 = 渲染模板(tpl, ctx, gid, event, 群);
  // QQ 卡片 markdown 单换行会被折叠成空格：把单个 \n 补成空行，已空行的不动（用户自定义文案也一样）
  return 文.replace(/\n(?!\n)/g, "\n\n");
}

/* ==================== 菜单与指令 ==================== */
const 令 = (显示, 指令) => 蓝字(指令, 显示);
export function 通知菜单(ctx, gid) {
  const c = 读配置(ctx, gid); const on = 开关(ctx, gid);
  const 块 = (标题, 文) => ["**" + 标题 + "**", ...String(文).split("\n").map((l) => "> " + (l || " "))];
  return [
    "## 进退群通知", "> " + (on ? "🟢 运行中" : "🔴 已关闭") + " · 点蓝字设置", "",
    "**▍总开关**", "> " + [["开", "开启"], ["关", "关闭"]].map(([k, 显]) => 令((on === (k === "开") ? "✓" : "") + 显, "欢迎开关" + k)).join(" · "), "",
    ...块("进群文案", c.进群文案),
    "> " + 令("设置进群文案", "欢迎设置进群") + " · " + 令("一键预览", "欢迎预览进群") + " · " + 令("重置默认", "欢迎重置进群"), "",
    ...块("退群文案", c.退群文案),
    "> " + 令("设置退群文案", "欢迎设置退群") + " · " + 令("一键预览", "欢迎预览退群") + " · " + 令("重置默认", "欢迎重置退群"), "",
    "**▍可用变量**", "> [群名] [群ID] [用户ID] [艾特:目标] [群主ID] [现在时间] [进群时间] [现群人数]",
    "> [标题,一号:文字] [文字,加粗:文字] [文字,删除线:文字] [目标头像,大小:520*520,预览:32*32]",
    "> ⚠️ [艾特:目标] 请单独放一行、不要嵌进 [标题]；文案里**直接回车即可换行**。"
  ].join("\n");
}
export async function 通知面板(ctx, t, u) {
  const g = S(t && t.group_openid);
  if (!g) { await reply(ctx, t, "请在群里设置进退群通知。", { 标题: "🛡️ 进退通知" }); return; }
  await reply(ctx, t, 通知菜单(ctx, g), {
    标题: "🛡️ 进退群通知",
    行组: [row(btn("nt1", "入群欢迎开关", "入群欢迎"), btn("nt2", "群管帮助", "群管帮助"))]
  });
}
// 指令：由 router 的 /^欢迎/ 分支调用
export async function 通知指令(ctx, ses, m) {
  const t = ses.目标, ev = ses.event; const g = S(t && t.group_openid);
  if (!g || !t || t.scope !== "group") return false;
  if (!/^欢迎/.test(m)) return false;
  const 余 = m.slice(2).replace(/^[\s#：:]+/, "").trim();
  const compact = 余.replace(/\s+/g, "");
  const e = ev || { author: { user_openid: ses.userId }, user_openid: ses.userId };
  const 可管 = isGm(e) || isOwner(ctx, e);
  if (!compact || compact === "菜单" || compact === "设置") { await 通知面板(ctx, t, ses.userId); return true; }
  if (!可管) return true;
  if (/^开关(开|关)$/.test(compact)) {
    const on = compact.endsWith("开");
    改配置(ctx, g, (c) => { c.开 = on; });
    dset(ctx, P.入群欢迎, g, on ? "开启" : "关闭");   // 同步旧开关，保持兼容
    await 通知面板(ctx, t, ses.userId); return true;
  }
  if (compact === "重置进群") { 改配置(ctx, g, (c) => { c.进群文案 = 默认进群; }); await 通知面板(ctx, t, ses.userId); return true; }
  if (compact === "重置退群") { 改配置(ctx, g, (c) => { c.退群文案 = 默认退群; }); await 通知面板(ctx, t, ses.userId); return true; }
  // 3.5.7-rc.19：一键预览 —— 用发指令者当目标渲染真实效果，发送后机器人回复预览
  if (compact === "预览进群" || compact === "预览退群") {
    const 是进 = compact === "预览进群";
    const 模拟 = { t: 是进 ? "GROUP_MEMBER_ADD" : "GROUP_MEMBER_REMOVE", group_openid: g,
      member_openid: S(ses.userId), timestamp: Math.floor(Date.now() / 1000),
      author: { member_openid: S(ses.userId) } };
    let 预 = "";
    try { 预 = await 渲染提示(ctx, 模拟, 是进 ? "add" : "remove"); } catch (err) { 预 = "（渲染失败）" + String(err && err.message || err); }
    await reply(ctx, t, "## 预览 · " + (是进 ? "进群" : "退群") + "通知\n> 以下是真实发送效果（预览不会 @ 也不会真发通知）\n\n" + 预, { 标题: "🛡️ 通知预览" });
    return true;
  }
  if (余.startsWith("设置进群")) {
    const 文 = 余.slice("设置进群".length).replace(/^[\s：:]+/, "").trim();
    if (!文) { await reply(ctx, t, "✕ 文案不能为空 · 例：`星甲欢迎设置进群 [艾特:目标] 欢迎来到[群名]`（直接回车换行）", { 标题: "🛡️ 进退通知" }); return true; }
    改配置(ctx, g, (c) => { c.进群文案 = 文; }); await reply(ctx, t, "✓ 进群文案已更新", { 标题: "🛡️ 进退通知" }); return true;
  }
  if (余.startsWith("设置退群")) {
    const 文 = 余.slice("设置退群".length).replace(/^[\s：:]+/, "").trim();
    if (!文) { await reply(ctx, t, "✕ 文案不能为空", { 标题: "🛡️ 进退通知" }); return true; }
    改配置(ctx, g, (c) => { c.退群文案 = 文; }); await reply(ctx, t, "✓ 退群文案已更新", { 标题: "🛡️ 进退通知" }); return true;
  }
  await reply(ctx, t, "✕ 没有这个设置 · 发 **星甲欢迎设置** 看菜单", { 标题: "🛡️ 进退通知" });
  return true;
}
