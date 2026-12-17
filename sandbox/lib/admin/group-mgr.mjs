// lib/admin/group-mgr.mjs —— 3.1.19：群管功能（仿照示例机器人）
//  · 群管帮助：标题正常黑字 + 说明灰字块（层次分明）
//  · 入群申请列表：正常字体 + 黑字混用，支持单个 / 批量同意拒绝
//  · 进退群通知开关（复用 P.入群欢迎）、禁言 / 解禁 / 禁言状态、撤回消息
//  · 入群申请来自 GROUP_JOIN_REQUEST 事件（由 hooks.plugin_onevent 调 记录入群申请 落入本地存档）
import { S, dget, dset } from "./../core/base.mjs?v=v1797484926765";
import { reply, row, btn, actBtn, api, 蓝字 } from "./../core/qq.mjs?v=v1797484926765";
import { P, uid } from "./../core/util.mjs?v=v1797484926765";
import { 读绑定 } from "./../admin/bind.mjs?v=v1797484926765";
import { isGm } from "./../core/util.mjs?v=v1797484926765";
import { isOwner } from "./../admin/admin.mjs?v=v1797484926765";

// 自己的存档路径（不入 P 常量，避免动核心）
const 档入群申请 = "游戏数据/群管/入群申请.json";
const 档群管配置 = "游戏数据/群管/配置.json";
const 申请保留上限 = 100;
// reply 已自动加蓝色艾特，正文里只留一个空占位（保持原来的文案拼接结构）
const blueAt = () => "";

/* ============================================================
 * 一、入群申请存档
 * ============================================================ */
export function 读申请(ctx) {
  const v = dget(ctx, 档入群申请, "列表", []);
  return Array.isArray(v) ? v : [];
}
export function 写申请(ctx, 列表) { dset(ctx, 档入群申请, "列表", (列表 || []).slice(0, 申请保留上限)); }

// 3.3.40：已处理申请记忆按群隔离 —— key = 群|申请ID，A群处理过不影响B群同ID申请。
// 上限 500，超出丢最旧的。
function 已处理键(群, 申请ID) { return S(群) + "|" + S(申请ID); }
function 已处理表(ctx) {
  const v = dget(ctx, 档入群申请, "已处理", []);
  return Array.isArray(v) ? v : [];
}
function 记已处理(ctx, 群, 申请ID) {
  const k = 已处理键(群, 申请ID);
  if (!S(申请ID)) return;
  const 表 = 已处理表(ctx);
  if (表.indexOf(k) >= 0) return;
  表.unshift(k);
  dset(ctx, 档入群申请, "已处理", 表.slice(0, 500));
}
function 是已处理(ctx, 群, 申请ID) {
  return !!S(申请ID) && 已处理表(ctx).indexOf(已处理键(群, 申请ID)) >= 0;
}

// 3.3.30：全局递增编号（持久化）。处理后申请会从列表移除，不能用「列[0].编号+1」
// 否则清空后新申请又从 1 开始，跟聊天里旧卡片的编号撞号，用户看到「已处理的又出现」。
function 下一个编号(ctx) {
  const 当前 = Math.max(Number(dget(ctx, 档入群申请, "序号", 0)) || 0,
    读申请(ctx).reduce((a, x) => Math.max(a, Number(x.编号) || 0), 0));
  const 号 = 当前 + 1;
  dset(ctx, 档入群申请, "序号", 号);
  return 号;
}

// 由 plugin_onevent 收到 GROUP_JOIN_REQUEST 时调用 —— 记录 flag / 申请人 / 留言
export async function 记录入群申请(ctx, event) {
  // 3.5.5 远古 bug：官方 GROUP_JOIN_REQUEST 的字段在 payload.d 里（见官方文档
  //   bot.qq.com/wiki/develop/api-v2/autogen/event/group_join_request.html），
  //   旧代码只读顶层 → 宿主若按官方结构转发就全读空，申请永远记录不到。
  //   兼容三种结构：顶层（宿主扁平化）/ event.d / event.data，优先取非空值。
  const d = (event && event.d) || (event && event.data) || {};
  const 取 = (k) => S(event && event[k]) || S(d[k]) || "";
  const g = 取("group_openid");
  // 官方字段：join_request_id / member_openid / username / verify_info.verify_message
  const 申请ID = 取("join_request_id") || 取("flag") || 取("request_flag");
  const 成员openid = 取("member_openid") || 取("user_openid");
  if (!g) return;
  const 列 = 读申请(ctx);
  const 人 = 成员openid || uid(event) || "未知";
  const v = (d.verify_info || (event && event.verify_info) || {});
  const 昵称 = 取("username") || 取("nickname") || 取("nick") || 人;
  const 留言 = S(v.verify_message) || 取("comment") || 取("message") || 取("reason") || "";
  // 3.3.30：同一申请ID 一律去重（原来只拦「待处理」，已处理的重投事件会
  //   反复生成新编号的相同卡片，导致列表刷屏、编号虚高）。处理后申请已从列表
  //   移除，这里再拦一次双保险 —— 只要该 ID 曾记录过就不重复。
  if (申请ID && (是已处理(ctx, g, 申请ID) || 列.some((x) => S(x.群) === g && S(x.申请ID || x.flag) === 申请ID))) return;
  列.unshift({
    编号: 下一个编号(ctx),
    flag: 申请ID, 申请ID: 申请ID, 成员openid: 成员openid,
    群: g, 人: 人, 昵称: 昵称, 留言: 留言,
    时间: Date.now(), 状态: "待处理"
  });
  写申请(ctx, 列);
  if (ctx && ctx.logger && ctx.logger.info) ctx.logger.info("[xjyl] 收到入群申请：" + 昵称 + "（" + 人 + "）留言：" + 留言);
}

/* 3.3.39：不再调用官方 GET /v2/groups/{g}/members —— 机器人无该接口权限，
 * 定时扫描只会产生 HTTP 400「应用无接口访问权限」且拿不到数据，申请永远清不掉。
 * 改为纯事件驱动：GROUP_MEMBER_ADD（他人同意）与插件自己审批成功时移除申请。 */

// 3.3.30：处理成功后把申请从待处理列表移除（用户要求「不显示已处理」）。
// 只在 API 确认成功后调用；失败时记录原样保留为待处理，可重试。
function 移除申请(ctx, 编号) {
  const 列 = 读申请(ctx);
  const it = 列.find((x) => Number(x.编号) === Number(编号));
  const 剩 = 列.filter((x) => Number(x.编号) !== Number(编号));
  if (剩.length !== 列.length) {
    记已处理(ctx, it && S(it.群), it && (it.申请ID || it.flag));
    写申请(ctx, 剩);
  }
  return 剩.length !== 列.length;
}

/* 3.3.31：其他管理员 / 其他机器人同意了申请后，本插件也要把对应待处理记录清掉。
 * 依据：成员真正入群会触发 GROUP_MEMBER_ADD 事件（无论谁批的），
 * 按「群 + 成员 openid」匹配待处理申请并移除。uid(event) 兼容顶层/d 里的各种成员字段。 */
export function 清理已入群申请(ctx, event) {
  const g = S(event && event.group_openid);
  const 人 = uid(event);
  if (!g || !人) return 0;
  const 列 = 读申请(ctx);
  // 3.3.40：按群隔离 —— 只清除本群内该人的待处理申请，不影响其他群
  const 剩 = 列.filter((x) => {
    const 同群 = S(x.群) === g;
    const 同人 = S(x.成员openid || x.人 || x.flag) === 人;
    return !(同群 && 同人 && S(x.状态) === "待处理");
  });
  if (剩.length !== 列.length) {
    // 记录被清除的申请ID（按群），防止事件重投后再次出现
    for (const x of 列) if (S(x.群) === g && S(x.成员openid || x.人 || x.flag) === 人) 记已处理(ctx, g, x.申请ID || x.flag);
    写申请(ctx, 剩);
    if (ctx && ctx.logger && ctx.logger.info) ctx.logger.info("[xjyl] 成员已由他人审批入群，清除待处理申请：" + 人);
  }
  return 列.length - 剩.length;
}

/* ============================================================
 * 二、宿主 API：处理入群申请 / 禁言
 * ============================================================ */
async function 处理申请(ctx, flag, 同意, 理由, 申请) {
  if (!flag) return { ok: false, 原因: "申请已失效（无 flag）" };
  申请 = 申请 || {};
  const g = S(申请.群), 人 = S(申请.成员openid || 申请.人 || 申请.flag), jid = S(申请.申请ID || 申请.flag);
  if (!g || !人) return { ok: false, 原因: "申请缺少群/成员信息，无法审批（旧记录请重新触发入群申请）" };
  try {
    // 3.2.0：官方入群审批 POST /v2/groups/{group_openid}/approval_join_request/{member_openid}
    const path = "/v2/groups/" + g + "/approval_join_request/" + 人;
    const body = { op: 同意 ? "approve" : "decline" };
    if (jid) body.join_request_id = jid;
    if (!同意) body.reject_reason = S(理由) || "不符合入群条件";
    const r = await api(ctx, path, body);
    const ok = !r || r.status !== "failed";
    return { ok: ok, 返回: r };
  } catch (e) {
    return { ok: false, 原因: (e && e.message) || String(e) };
  }
}

async function 调禁言(ctx, 路径, 参数) {
  try { return { ok: true, 数据: await api(ctx, 路径, 参数) }; }
  catch (e) { return { ok: false, 原因: (e && e.message) || String(e) }; }
}

/* ============================================================
 * 三、命令入口
 * ============================================================ */
// 3.1.20：仿示例机器人的「群管功能」主菜单 —— 6 大板块，标题正常黑字、说明灰字、蓝字「发送 XXX 查看」
export async function 群管帮助(ctx, t, u) {
  const 看 = (cmd, 显示) => 蓝字(cmd, "发送 " + (显示 || cmd) + " 查看");
  await reply(ctx, t, [
    "## 群管功能",
    "",
    "**基础群管**",
    "> 踢人、禁言、解除禁言、禁言列表、取QQ、绑定账号",
    "> " + 看("基础群管"),
    "",
    "**入群验证**",
    "> 新成员入群答题验证",
    "> " + 看("入群验证"),
    "",
    "**撤回系统**",
    "> 撤回链接 / 图片 / 视频 / 文件 / 卡片 / 聊天记录，可加禁言",
    "> " + 看("撤回系统"),
    "",
    "**违禁系统**",
    "> 违禁词管理（添加 / 删除 / 清空），命中自动撤回",
    "> " + 看("违禁系统"),
    "",
    "**运营数据**",
    "> 群聊数、激活 / 主动 / 消息权限、验证 / 撤回 / 违禁开启数、运行时长",
    "> " + 看("运营数据") + "（所有人可用）",
    "",
    "**入群审核**",
    "> 申请入群自动记录，支持单个 / 批量同意拒绝",
    "> " + 看("入群审核"),
    "",
    "> —— 仅群主 / 管理员可操作；账号保存暂未开放。"
  ].join("\n"), {
    标题: "🛡️ 群管功能",
    行组: [
      row(btn("gq1", "基础群管", "基础群管"), btn("gq2", "入群审核", "入群审核")),
      row(btn("gq3", "违禁系统", "违禁系统"), btn("gq4", "运营数据", "运营数据"))
    ]
  });
}

// 板块详情：基础群管（3.2.0：绑定账号已实装，解锁踢人/禁言/取QQ）
export async function 基础群管(ctx, t, u) {
  await reply(ctx, t, [
    "## 基础群管",
    "",
    "**绑定账号（先做这个）**",
    "> 绑定后可用 QQ 号操作群管。发 `星甲绑定账号 <QQ号>` 登录后自动绑定。",
    "> " + 蓝字("绑定账号 ", "绑定账号") + " " + 蓝字("绑定列表", "我的绑定") + " " + 蓝字("查号 ", "查号"),
    "",
    "**踢人 / 移出**",
    "> `星甲踢人 @目标`（或已绑定的 QQ 号）；需群主给机器人开「移除群成员」权限。",
    "> " + 蓝字("群成员列表", "查看群成员") + " " + 蓝字("踢人 ", "踢人"),
    "",
    "**禁言 / 解除禁言**",
    "> `星甲禁言 @目标 <分钟>`（可艾特目标）· `星甲解禁 @目标`",
    "> " + 蓝字("禁言状态", "查看禁言状态") + " " + 蓝字("禁言 ", "禁言") + " " + 蓝字("解禁 ", "解禁"),
    "",
    "> 群管操作需机器人具备群管理员身份，失败会提示具体原因。"
  ].join("\n"), {
    标题: "🛡️ 基础群管",
    行组: [row(btn("gb1", "群管功能", "群管帮助"), btn("gb2", "禁言状态", "禁言状态")), row(btn("gb3", "绑定账号", "绑定账号"), btn("gb4", "群成员", "群成员列表"))]
  });
}

// 板块详情：入群验证（答题验证，账号绑定暂未开放）
export async function 入群验证(ctx, t, u) {
  await reply(ctx, t, [
    "## 入群验证",
    "",
    "**新成员答题验证**",
    "> 新成员入群后需答对问题才放行 —— 该功能依赖账号绑定，暂未开放。",
    "> " + 蓝字("进退群通知 开启", "开启进退群通知") + " 可先开着，掌握成员进出。",
    "",
    "> 当前可用的进群管理：" + 蓝字("入群审核", "星甲入群审核") + "（审批入群申请）、" + 蓝字("入群欢迎", "星甲入群欢迎") + "（进退群提示）。"
  ].join("\n"), {
    标题: "🛡️ 入群验证",
    行组: [row(btn("gv1", "群管功能", "群管帮助"), btn("gv2", "入群审核", "入群审核"))]
  });
}

// 板块详情：撤回系统
export async function 撤回系统(ctx, t, u) {
  await reply(ctx, t, [
    "## 撤回系统",
    "",
    "**撤回消息**",
    "> 回复 / 引用目标消息后发 " + 蓝字("撤回", "星甲撤回") + "，可撤回链接 / 图片 / 视频 / 文件 / 卡片 / 聊天记录。",
    "> 限 2 分钟内；机器人自己发的消息随时可撤。",
    "> " + 蓝字("撤回", "撤回上一条"),
    "",
    "**格式**",
    "> `星甲撤回#消息ID` 按 ID 撤回；或 " + 蓝字("撤回", "星甲撤回") + " 撤最近一条。",
    "",
    "> 撤回他人消息需机器人具备群管权限。"
  ].join("\n"), {
    标题: "🛡️ 撤回系统",
    行组: [row(btn("gk1", "群管功能", "群管帮助"), btn("gk2", "撤回上一条", "撤回上一条"))]
  });
}

// 板块详情：违禁系统（违禁词管理，本地存档；命中自动撤回）
const 档违禁词 = "游戏数据/群管/违禁词.json";
function 读违禁词(ctx, g) { const v = dget(ctx, 档违禁词, g, []); return Array.isArray(v) ? v.map((x) => S(x)).filter(Boolean) : []; }
function 写违禁词(ctx, g, 列) { dset(ctx, 档违禁词, g, (列 || []).slice(0, 200)); }

export async function 违禁系统(ctx, t, u, 参数) {
  const g = S(t && t.group_openid);
  const s = S(参数).trim();
  const m = s.match(/^(添加|加|删除|删|清空)\s*(.*)$/);
  if (m && g) {
    const 词 = m[2].trim();
    const 列 = 读违禁词(ctx, g);
    if (m[1] === "清空") { 写违禁词(ctx, g, []); }
    else if ((m[1] === "添加" || m[1] === "加") && 词) { if (列.indexOf(词) < 0) 列.push(词); 写违禁词(ctx, g, 列); }
    else if ((m[1] === "删除" || m[1] === "删") && 词) { 写违禁词(ctx, g, 列.filter((x) => x !== 词)); }
  }
  const 列 = g ? 读违禁词(ctx, g) : [];
  await reply(ctx, t, [
    "## 违禁系统",
    "",
    "**违禁词管理**",
    "> 命中违禁词的群消息会自动撤回（需机器人群管权限）。",
    "> 添加：`星甲违禁系统 添加 <词>` · 删除：`星甲违禁系统 删除 <词>` · 清空：" + 蓝字("违禁系统 清空", "星甲违禁系统 清空"),
    "",
    "**当前违禁词（" + 列.length + "）**",
    ...(列.length ? 列.slice(0, 30).map((x, i) => "> " + (i + 1) + ". " + x) : ["> （暂无，用上面的命令添加）"]),
    "",
    "> 自动撤回需机器人具备群管权限；仅在本群生效。"
  ].join("\n"), {
    标题: "🛡️ 违禁系统",
    行组: [row(btn("gc1", "群管功能", "群管帮助"), btn("gc2", "添加示例词", "违禁系统 添加 广告"))]
  });
}

// 板块详情：运营数据
export async function 运营数据(ctx, t, u) {
  const 申请 = 本群申请(ctx, t).length;
  const g = 群号(t);
  const wel = g ? S(dget(ctx, P.入群欢迎, g, "开启")) !== "关闭" : false;
  await reply(ctx, t, [
    "## 运营数据",
    "",
    "**本群状态**",
    "> 进退群通知：**" + (wel ? "开启" : "关闭") + "** · 待审入群申请：**" + 申请 + "** 条",
    "> " + 蓝字("入群审核", "查看入群审核"),
    "",
    "**运行时长**",
    "> 插件运行正常，后台时钟（宠物 / 战斗 / 股票）均在运行。",
    "",
    "> 本面板所有人可用；具体操作仅限群主 / 管理员。"
  ].join("\n"), {
    标题: "📊 运营数据",
    行组: [row(btn("go1", "群管功能", "群管帮助"), btn("go2", "入群审核", "入群审核"))]
  });
}

// 入群审核 = 入群申请列表（保留原函数名兼容）
export async function 入群审核面板(ctx, t, u) { return 入群申请列表(ctx, t, u); }

// 入群申请列表：正常字体 + 黑字（加粗）混用，不整段灰字
export async function 入群申请列表(ctx, t, u) {
  // 3.3.41：私聊不支持查询入群申请列表（必须到申请发生的群里查看）
  if (!群号(t)) {
    await reply(ctx, t, "入群申请列表请在**对应的群**里发送 `星甲入群申请列表` 查看，私聊不支持查询。", {
      标题: "📋 入群申请", 行组: [row(btn("glx", "群管帮助", "群管帮助"))]
    });
    return;
  }
  const 列 = 本群申请(ctx, t);
  if (!列.length) {
    await reply(ctx, t, [
      "## 入群申请列表",
      blueAt(u) + " 当前**没有待处理的入群申请**。",
      "",
      "> 有人申请时会自动记录到这里，发 `星甲入群申请列表` 查看。"
    ].join("\n"), {
      标题: "📋 入群申请", 行组: [row(btn("gl0", "群管帮助", "群管帮助"), btn("gl1", "群管面板", "群管"))]
    });
    return;
  }
  const 行 = [
    "## 入群申请列表",
    blueAt(u) + " 共 **" + 列.length + "** 条待处理申请：",
    ""
  ];
  // 3.3.32：actBtn() 返回的是按钮对象，绝不能拼进正文字符串（会变成 [object Object]
  //   且按钮不可点）。正文只放文本，按钮全部进 行组 的 row()。
  const 按钮行 = [];
  for (const it of 列.slice(0, 20)) {
    const 号 = Number(it.编号) || 0;
    const 留言 = it.留言 ? " · 留言：**" + S(it.留言) + "**" : "";
    行.push("**" + 号 + ".** " + S(it.昵称 || it.人) + "（**" + S(it.人) + "**）" + 留言);
    // 按钮行最多 5 行（QQ 键盘限制），前 5 条给出可点按钮；其余用批量命令
    if (按钮行.length < 5) 按钮行.push(row(
      actBtn("ga" + 号, "✅同意#" + 号, "同意入群申请|" + 号),
      actBtn("gr" + 号, "❌拒绝#" + 号, "拒绝入群申请|" + 号)
    ));
  }
  if (列.length > 20) 行.push("> 仅显示前 20 条，其余用批量命令处理。");
  行.push("");
  行.push("> 上方按钮可直接同意/拒绝（按钮标 #编号）；批量：`星甲批量同意入群 1,2,3` / `星甲批量拒绝入群 1,2,3`；全部：" + 蓝字("全部同意入群", "星甲全部同意入群") + " / " + 蓝字("全部拒绝入群", "星甲全部拒绝入群"));
  await reply(ctx, t, 行.join("\n"), {
    标题: "📋 入群申请",
    行组: 按钮行.concat([
      row(actBtn("gba", "✅全部同意", "全部同意入群"), actBtn("gbr", "❌全部拒绝", "全部拒绝入群")),
      row(btn("gbh", "群管帮助", "群管帮助"), btn("gbp", "群管面板", "群管"))
    ])
  });
}

// 单个同意 / 拒绝
export async function 处理单条入群(ctx, t, u, 编号, 同意, ev) {
  if (!群号(t)) { await reply(ctx, t, "入群审批请在对应的群里操作，私聊不支持。", { 标题: "❌ 权限不足" }); return; }
  if (!可审批入群(ctx, t, u, ev)) {
    await reply(ctx, t, "只有**群主 / 管理员 / 主人**可以同意或拒绝入群申请。", { 标题: "❌ 权限不足" });
    return;
  }
  // 3.3.30：先取出记录，调 API 成功后再从列表移除；失败则原样保留为待处理。
  const it = 本群申请(ctx, t).find((x) => Number(x.编号) === Number(编号));
  if (!it) {
    await reply(ctx, t, "没有编号 **" + S(编号) + "** 的待处理申请（可能已处理），发 `星甲入群申请列表` 看编号。", {
      标题: "❌ 处理失败", 行组: [row(btn("gs1", "申请列表", "入群申请列表"))]
    });
    return;
  }
  const r = await 处理申请(ctx, it.flag, 同意, "", it);
  if (r.ok) 移除申请(ctx, 编号);
  await reply(ctx, t, [
    "## " + (同意 ? "同意入群" : "拒绝入群"),
    // 3.5.5：远古 bug —— 这里原本多写了一个 +（+(r.ok?...)），一元加号把「已」转成 NaN
    (r.ok ? "已" : "尝试") + (同意 ? "同意" : "拒绝") + " **" + S(it.昵称 || it.人) + "**（编号 " + 编号 + "）的入群申请。",
    "",
    r.ok ? "> 操作成功，该申请已从待处理列表移除。" : "> 操作未成功：" + S(r.原因 || "接口返回失败") + "（申请仍保留，可重试）"
  ].join("\n"), {
    标题: (同意 ? "✅ 已同意" : "❌ 已拒绝") + "入群",
    行组: [row(btn("gn1", "申请列表", "入群申请列表"), btn("gn2", "群管帮助", "群管帮助"))]
  });
}

// 批量同意 / 拒绝：编号列表 或 全部
export async function 批量处理入群(ctx, t, u, 参数, 同意, ev) {
  if (!群号(t)) { await reply(ctx, t, "入群审批请在对应的群里操作，私聊不支持。", { 标题: "❌ 权限不足" }); return; }
  if (!可审批入群(ctx, t, u, ev)) {
    await reply(ctx, t, "只有**群主 / 管理员 / 主人**可以同意或拒绝入群申请。", { 标题: "❌ 权限不足" });
    return;
  }
  const 原 = S(参数).trim();
  const 列 = 本群申请(ctx, t);
  if (!列.length) {
    await reply(ctx, t, "当前没有待处理的入群申请。", { 标题: "📋 批量处理", 行组: [row(btn("gb1", "群管帮助", "群管帮助"))] });
    return;
  }
  let 目标 = [];
  if (/^(全部|所有|all)$/i.test(原)) 目标 = 列;
  else {
    const 号集 = 原.split(/[,，\s、]+/).map(Number).filter((x) => x > 0);
    if (!号集.length) {
      await reply(ctx, t, "用法：`星甲批量同意入群 1,2,3` 或 `星甲全部同意入群`。发 `星甲入群申请列表` 看编号。", {
        标题: "📋 批量处理", 行组: [row(btn("gb2", "申请列表", "入群申请列表"))]
      });
      return;
    }
    目标 = 列.filter((x) => 号集.indexOf(Number(x.编号)) >= 0);
  }
  if (!目标.length) {
    await reply(ctx, t, "没找到这些编号的待处理申请，发 `星甲入群申请列表` 看编号。", {
      标题: "📋 批量处理", 行组: [row(btn("gb3", "申请列表", "入群申请列表"))]
    });
    return;
  }
  let 成功 = 0, 失败 = 0;
  for (const it of 目标) {
    const r = await 处理申请(ctx, it.flag, 同意, "", it);
    // 3.3.30：成功后移除，失败保留待处理可重试（不再写「已同意/已拒绝」留在列表里）
    if (r.ok) { 成功 += 1; 移除申请(ctx, it.编号); }
    else 失败 += 1;
  }
  await reply(ctx, t, [
    "## 批量" + (同意 ? "同意" : "拒绝") + "入群",
    blueAt(u) + " 处理 **" + 目标.length + "** 条：成功 **" + 成功 + "** · 失败 **" + 失败 + "**。",
    "",
    "> 失败的申请已回滚为待处理，可重试。发 `星甲入群申请列表` 看剩余申请。"
  ].join("\n"), {
    标题: "📋 批量处理完成",
    行组: [row(btn("gb4", "申请列表", "入群申请列表"), btn("gb5", "群管帮助", "群管帮助"))]
  });
}

/* ============================================================
 * 四、禁言 / 解禁 / 状态 / 进退群通知
 * ============================================================ */
function 群号(t) { return S(t && t.group_openid); }

/* 3.3.41：审批权限 —— 群主 / 管理员 / 主人可同意或拒绝入群申请。
 * 私聊只允许主人；群聊用官方 member_role(owner/admin) 或主人名单。 */
function 可审批入群(ctx, t, u, ev) {
  // 3.5.5：远古 bug —— isGm(event) / isOwner(ctx,event) 要的是**事件对象**，
  //   旧代码传的是 openid 字符串 → isGm 恒 false、isOwner 的 uid(字符串) 恒空，
  //   结果群主/管理员/主人全部被挡，入群审批从 3.3.41 权限收紧后实际完全不可用。
  //   router 传 ses.event 进来；没有 ev 时用 u 构造最小 event 兜底。
  const e = ev || { author: { user_openid: S(u) }, user_openid: S(u) };
  if (群号(t)) {
    try { return isGm(e) || isOwner(ctx, e); } catch (err) { return false; }
  }
  try { return isOwner(ctx, e); } catch (err) { return false; }
}

/* 3.3.40：按群隔离取待处理申请。群聊按当前群过滤；私聊无群号时返回全部（管理员全局管理兼容）。 */
function 本群申请(ctx, t) {
  const 全 = 读申请(ctx).filter((x) => S(x.状态) === "待处理");
  const g = 群号(t);
  return g ? 全.filter((x) => S(x.群) === g) : 全;
}

// 3.1.22：从消息原文里提取被 @ 的目标 openid（QQ 官方 content 里是 <@openid>）。
//   PT() 会把这些标记剥掉，所以这里在剥离前从 event.content 单独取。
function 取消息艾特(ev) {
  const raw = S(ev && (ev.content || (ev.data && ev.data.content)));
  const 列 = [];
  const re = /<@!?([A-Za-z0-9_\-]+)>/g;
  let m;
  while ((m = re.exec(raw))) if (列.indexOf(m[1]) < 0) 列.push(m[1]);
  return 列;
}

// 3.2.0：官方群管理接口（按官方文档，直接传官方 REST 路径，不能传 short name）
//   POST /v2/groups/{group_openid}/restrict_chat_setting  { members:[{op, member_openid, mute_expire_at}] }
//   GET  /v2/groups/{group_openid}/restrict_chat_setting  → { global_rule, members:[{member_openid, mute_expire_at, username}] }
const 禁言路径 = (g) => "/v2/groups/" + S(g) + "/restrict_chat_setting";

// 东八区 RFC3339（官方要求 2026-11-21T18:50:00+08:00）
function RFC3339(毫秒) {
  const d = new Date(毫秒);
  const p2 = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + "T"
    + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()) + "+08:00";
}

// 把用户给的目标（艾特 openid / 手打 QQ 号）解析成 member_openid。
// 手打 QQ 号 → 查绑定账号表（需求2：绑定后解锁群管功能）；查不到就提示先绑定。
function 解析目标openid(ctx, 目标, 艾特) {
  if (艾特.length) return { openid: 艾特[0], 显示: 艾特[0] };
  const s = S(目标).replace(/^@/, "").trim();
  if (!s) return { openid: "", 显示: "" };
  // openid 一般是 32 位十六进制；纯数字当 QQ 号查绑定
  if (/^[0-9]{5,12}$/.test(s)) {
    const b = 读绑定(ctx, s);
    return { openid: b && b.openid ? b.openid : "", 显示: s, 需绑定: !(b && b.openid) };
  }
  return { openid: s, 显示: s };   // 当 openid 直接用
}

export async function 禁言成员(ctx, t, u, 参数, ev) {
  const m = S(参数).match(/^(\S+)\s+([0-9]{1,5})$/);
  if (!m) {
    await reply(ctx, t, "用法：`星甲禁言 @目标 10`（推荐艾特）或 `星甲禁言 <已绑定QQ号> <分钟>`。", {
      标题: "🔇 禁言", 行组: [row(btn("gm1", "群管帮助", "群管帮助"))]
    });
    return;
  }
  const 目标 = 解析目标openid(ctx, m[1], 取消息艾特(ev));
  if (!目标.openid) {
    await reply(ctx, t, "找不到 **" + 目标.显示 + "** 对应的账号：请让对方艾特触发，或先发 `星甲绑定账号 <QQ号>` 绑定。", {
      标题: "🔇 禁言", 行组: [row(btn("gmbind", "绑定账号", "绑定账号"), btn("gm1", "群管帮助", "群管帮助"))]
    });
    return;
  }
  const 分钟 = Math.max(1, Math.min(43200, Number(m[2]) || 1));
  const g = 群号(t);
  const 到时 = Date.now() + 分钟 * 60 * 1000;
  const body = { members: [{ op: "add", member_openid: 目标.openid, mute_expire_at: RFC3339(到时) }] };
  const r = await 调禁言(ctx, 禁言路径(g), body);
  await reply(ctx, t, [
    "## 禁言成员",
    (r.ok ? "已对 **" + 目标.显示 + "** 禁言 **" + 分钟 + " 分钟**。" : "禁言失败：" + S(r.原因 || "接口返回失败")),
    "",
    "> 需机器人具备群管理员身份；只能禁言普通成员（群主/管理员/机器人不可禁言）。"
  ].join("\n"), {
    标题: r.ok ? "🔇 禁言成功" : "🔇 禁言失败",
    行组: [row(btn("gm2", "禁言状态", "禁言状态"), btn("gm3", "群管帮助", "群管帮助"))]
  });
}

export async function 解禁成员(ctx, t, u, 参数, ev) {
  const 目标 = 解析目标openid(ctx, S(参数), 取消息艾特(ev));
  if (!目标.openid) {
    await reply(ctx, t, "找不到目标账号：请艾特对方，或用已绑定的 QQ 号。", {
      标题: "🔊 解禁", 行组: [row(btn("gm4", "群管帮助", "群管帮助"))]
    });
    return;
  }
  const g = 群号(t);
  const body = { members: [{ op: "del", member_openid: 目标.openid, mute_expire_at: "" }] };
  const r = await 调禁言(ctx, 禁言路径(g), body);
  await reply(ctx, t, [
    "## 解除禁言",
    (r.ok ? "已解除 **" + 目标.显示 + "** 的禁言。" : "解禁失败：" + S(r.原因 || "接口返回失败"))
  ].join("\n"), {
    标题: r.ok ? "🔊 解禁成功" : "🔊 解禁失败",
    行组: [row(btn("gm5", "禁言状态", "禁言状态"), btn("gm6", "群管帮助", "群管帮助"))]
  });
}

// 3.2.0：踢人（官方 POST /v2/groups/{group_openid}/batch_remove_members）
//   需群主在群设置里给机器人开「移除群成员」权限；目标用艾特 openid 或已绑定的 QQ 号。
export async function 踢人成员(ctx, t, u, 参数, ev) {
  const 目标 = 解析目标openid(ctx, S(参数), 取消息艾特(ev));
  if (!目标.openid) {
    await reply(ctx, t, "找不到目标账号：请艾特对方，或用已绑定的 QQ 号（发 `星甲绑定账号 <QQ号>` 绑定）。", {
      标题: "👢 踢人", 行组: [row(btn("gkb1", "绑定账号", "绑定账号"), btn("gkb2", "群管帮助", "群管帮助"))]
    });
    return;
  }
  const g = 群号(t);
  const body = { member_openids: [目标.openid] };
  const r = await 调禁言(ctx, "/v2/groups/" + S(g) + "/batch_remove_members", body);
  const 结果 = r.ok && r.数据 && S(r.数据.remove_members_result) === "success";
  let 备注 = "";
  if (!r.ok || !结果) {
    const 摘 = S(r.原因 || (r.数据 && r.数据.message) || "");
    备注 = /40103012|40103011/.test(摘) ? "\n> 需要在群设置/WEB 管理端给机器人开启「移除群成员」权限。" : "";
  }
  await reply(ctx, t, [
    "## 踢出成员",
    (结果 ? "已将 **" + 目标.显示 + "** 移出本群。" : "踢人失败：" + (S(r.原因) || "接口返回失败") + 备注)
  ].join("\n"), {
    标题: 结果 ? "👢 踢人成功" : "👢 踢人失败",
    行组: [row(btn("gkb3", "群管帮助", "群管帮助"))]
  });
}

// 3.2.0：群成员列表（官方 GET /v2/groups/{group_openid}/members）—— 绑定账号后可查成员 openid
export async function 群成员列表(ctx, t, u) {
  const g = 群号(t);
  const r = await 调禁言(ctx, "/v2/groups/" + S(g) + "/members", { __method: "GET" });
  const 列 = r.ok && r.数据 && Array.isArray(r.数据.members) ? r.数据.members : [];
  const 行 = ["## 群成员列表", "", "共 **" + 列.length + "** 人（官方数据）：", ""];
  for (const x of 列.slice(0, 20)) {
    行.push("· " + S(x.username || x.nickname || "?") + "　`" + S(x.member_openid) + "`");
  }
  if (!列.length) 行.push("> 拉取失败或无成员，可能需要群管权限。");
  行.push("", "> 成员 openid 可用于 `星甲禁言 <openid> <分钟>`。");
  await reply(ctx, t, 行.join("\n"), { 标题: "👥 群成员", 行组: [row(btn("gml1", "群管帮助", "群管帮助"))] });
}

export async function 禁言状态(ctx, t, u) {
  const g = 群号(t);
  // 3.2.0：官方提供 GET 查询禁言状态（返回 members[]），优先用它；失败再退回本地记录
  const r = await 调禁言(ctx, 禁言路径(g), { __method: "GET" });
  const 数据 = r.ok && r.数据 ? r.数据 : null;
  const 官方列 = 数据 && Array.isArray(数据.members) ? 数据.members : null;
  const 行 = ["## 禁言状态", ""];
  if (官方列) {
    行.push("本群当前被禁言 **" + 官方列.length + "** 人（官方实时数据）：", "");
    const 现在 = Date.now();
    for (const x of 官方列.slice(0, 15)) {
      const 名 = S(x.username) || S(x.member_openid);
      const 到 = S(x.mute_expire_at);
      const 分 = 到 ? Math.max(0, Math.ceil((Date.parse(到) - 现在) / 60000)) : 0;
      行.push("· **" + 名 + "**" + (分 ? " · 剩 " + 分 + " 分钟" : ""));
    }
    const 模 = 数据.global_rule && S(数据.global_rule.mode);
    if (模 && 模 !== "none") 行.push("", "> 全员禁言模式：" + 模);
    if (!官方列.length) 行.push("> 当前无人被禁言。");
  } else {
    // 官方查询失败（多为机器人非管理员 / 接口未开权限）
    行.push("> 官方禁言查询接口暂不可用（" + S(r.原因).slice(0, 80) + "）。", "");
    行.push("> 需机器人具备群管理员身份；确认后重试 `星甲禁言状态`。");
  }
  行.push("", "> 快捷：" + 蓝字("禁言 ", "禁言 @目标 分钟") + " " + 蓝字("解禁 ", "解禁 @目标") + " " + 蓝字("踢人 ", "踢人 @目标") + " " + 蓝字("查号 ", "查号 QQ号"));
  await reply(ctx, t, 行.join("\n"), {
    标题: "🔇 禁言状态",
    行组: [row(btn("gm7", "群管帮助", "群管帮助"), btn("gm8", "群管面板", "群管"))]
  });
}

export async function 进退群通知开关(ctx, t, u, 参数) {
  const g = 群号(t);
  if (!g) {
    await reply(ctx, t, "进退群通知只能在群聊里设置。", { 标题: "🛡️ 进退群通知" });
    return;
  }
  const 原 = S(参数).toLowerCase();
  const 开 = /^(on|开启|打开|1|true)$/.test(原);
  const 关 = /^(off|关闭|关闭|0|false)$/.test(原);
  if (!开 && !关) {
    const 当前 = S(dget(ctx, P.入群欢迎, g, "开启")) !== "关闭";
    await reply(ctx, t, [
      "## 进退群通知",
      blueAt(u) + " 当前：**" + (当前 ? "已开启" : "已关闭") + "**",
      "",
      "> 发 `星甲进退群通知 开启` / `星甲进退群通知 关闭` 切换。",
      "> 也可以直接发 `星甲入群欢迎` 切换。"
    ].join("\n"), {
      标题: "🛡️ 进退群通知",
      行组: [row(actBtn("gt1", 当前 ? "关闭" : "开启", 当前 ? "进退群通知关闭" : "进退群通知开启"), btn("gt2", "群管帮助", "群管帮助"))]
    });
    return;
  }
  dset(ctx, P.入群欢迎, g, 开 ? "开启" : "关闭");
  await reply(ctx, t, "进退群通知已" + (开 ? "开启" : "关闭") + "。", {
    标题: "🛡️ 进退群通知",
    行组: [row(btn("gt3", "群管帮助", "群管帮助"), btn("gt4", "群管面板", "群管"))]
  });
}
