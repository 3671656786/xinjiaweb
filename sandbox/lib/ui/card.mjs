// lib/ui/card.mjs —— 由 index.mjs 拆分（3.0.0）；本文件只放该模块自己的实现，跨模块依赖见顶部 import。
import { pathToFileURL, fileURLToPath } from "node:url";
import { S, dall, dget, dn, ds, dset, fmt, kfmt, mdImg, rnd, wait, ymd } from "./../core/base.mjs?v=v1797591139340";
import { actBtn, btn, reply, row, sendMedia, sendSegs, upload, 段_图片url, 段_图片本地, 蓝链, 解析插件相对路径 } from "./../core/qq.mjs?v=v1797591139340";
import { 暴击率上限, 装备图标行, 闪避上限 } from "./../core/rules.mjs?v=v1797591139340";
import { P } from "./../core/util.mjs?v=v1797591139340";
import { players } from "./../game/alliance.mjs?v=v1797591139340";
import { 灰块, 灰混 } from "./../game/cook.mjs?v=v1797591139340";
import { 设血量 } from "./../game/dungeon.mjs?v=v1797591139340";
import { 槽名, 槽强化, 等级显示, 装备槽 } from "./../game/equip.mjs?v=v1797591139340";
import { 累计经验需求 } from "./../game/player.mjs?v=v1797591139340";
import { addCoin, addCore, attrs, byGid, gid, pwrOf, recPwr, 加经验, 玩家可用词条键, 玩家激活词条, 词条定义, 词条面板文本 } from "./../game/player.mjs?v=v1797591139340";
import { tInc } from "./../game/progress.mjs?v=v1797591139340";
import { SP as 内置题库 } from "./../content/superpower.mjs?v=v1797591139340";
import { 图片功能开 } from "./../game/image-switch.mjs?v=v1796575208046";
import { 渲染超能力图, 列出超能力背景 } from "./../game/superpower-image.mjs?v=v1796575208046";
import { rankTitle } from "./../game/pvp.mjs?v=v1797591139340";
import { 修甲拦截, 溢出文案, 溢出转经验 } from "./../game/rebirth.mjs?v=v1797591139340";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { createRequire } from "node:module";

// ---------- 默认资源 / Sharp 图片渲染 ----------
// 读取 data/默认资源/<rel>（旧版资源目录：text/运势.json、text/URL.json、image/*.png）
export function 读默认资源(ctx, rel, fb) {
  try {
    const p = 解析插件相对路径(ctx, "默认资源/" + rel);
    if (!fs.existsSync(p)) return fb;
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) { return fb; }
}


export const 内置签文 = [
  { Sorte: "大吉", Estrelas: "★★★★★★★", signText: "福星高照，万事如意", unSignText: "运势极佳，事业财运感情皆顺。宜把握时机，积极进取。" },
  { Sorte: "中吉", Estrelas: "★★★★★★☆", signText: "云开见月，花发逢春", unSignText: "困境将过，好运来临，稳中求进。" },
  { Sorte: "小吉", Estrelas: "★★★★★☆☆", signText: "春回大地，万物复苏", unSignText: "新的开始，运势平稳上升，宜脚踏实地。" },
  { Sorte: "吉", Estrelas: "★★★★☆☆☆", signText: "贵人相助，事倍功半", unSignText: "多结交良友，善用外力，可化解困难。" },
  { Sorte: "半吉", Estrelas: "★★★☆☆☆☆", signText: "山路崎岖，行路艰难", unSignText: "运势平平，有惊无险，稳守当前。" },
  { Sorte: "平", Estrelas: "★★☆☆☆☆☆", signText: "风平浪静，波澜不惊", unSignText: "运势平稳，顺其自然，知足常乐。" },
  { Sorte: "凶", Estrelas: "☆☆☆☆☆☆☆", signText: "乌云遮月，前路茫茫", unSignText: "运势低迷，宜静不宜动，等待时机转变。" },
  { Sorte: "大凶", Estrelas: "☆☆☆☆☆☆☆", signText: "狂风暴雨，舟船飘摇", unSignText: "运势极差，宜修身养性，避免冒险。" }
];


export let _sharp缓存 = undefined;
export function 清Sharp缓存() { _sharp缓存 = undefined; }


export async function 取Sharp(ctx) {
  if (_sharp缓存 !== undefined) return _sharp缓存;
  _sharp缓存 = null;
  try {
    // 3.5.6-rc.6 跨平台修复：宿主把 sharp 装在 <数据根>/data/runtime-deps/node_modules，
    // 旧实现只找 <ctx.dataPath>/runtime-deps（= data/<账号>/<插件ID>/runtime-deps，差两层），
    // 且用 ESM import("sharp") —— 裸导入从插件模块位置查找，Linux 上宿主装的 sharp 根本不在
    // 这条链上，导致「宿主依赖页显示已就绪、星甲却检测不到」。
    // 照宿主 src/tools/sharp-loader.ts 的做法：从数据根反推候选目录 + createRequire 逐个加载。
    const 数据根 = (() => {
      try { return path.resolve(S(ctx && ctx.dataPath), "..", "..", "runtime-deps"); }
      catch (e) { return ""; }
    })();
    const 数据目录 = (() => {
      try { return path.resolve(S(ctx && ctx.dataPath), "..", ".."); }
      catch (e) { return ""; }
    })();
    const 自身目录 = path.dirname(fileURLToPath(import.meta.url));
    const 插件根 = path.resolve(自身目录, "..", "..");
    const 候选 = [数据根, 数据目录, 插件根, path.resolve(插件根, "..", "..", "runtime-deps")].filter(Boolean);
    for (const dir of 候选) {
      try {
        // createRequire 从该目录下的 package.json 解析，能正确沿 node_modules 链找到 sharp
        const req = createRequire(path.join(dir, "package.json"));
        const p = req.resolve("sharp");
        if (!fs.existsSync(p)) continue;
        const mod = req("sharp");
        if (mod) { _sharp缓存 = mod.default || mod; break; }
      } catch (e) { /* 该位置没有 / 加载失败（如 Windows 二进制拷到 Linux）→ 试下一个 */ }
    }
    // 最后兜底：让 Node 自己沿 node_modules 链解析（ESM 裸导入）
    if (!_sharp缓存) {
      try { const mod = await import("sharp"); _sharp缓存 = mod.default || mod; } catch (e) { /* 优雅降级为纯文本 */ }
    }
  } catch (e) { _sharp缓存 = null; }
  return _sharp缓存;
}


export async function 渲染SVG为PNG(ctx, svg) {
  const sharp = await 取Sharp(ctx);
  if (!sharp) return null;
  try { return await sharp(Buffer.from(svg)).png().toBuffer(); } catch (e) { return null; }
}


// 生成并发送卡片图；返回是否成功
export async function 发卡片图(ctx, t, svg, note) {
  const buf = await 渲染SVG为PNG(ctx, svg);
  if (!buf) return false;
  try {
    const info = await upload(ctx, t, { data: buf.toString("base64") }, 1);
    await sendMedia(ctx, t, info, S(note));
    return true;
  } catch (e) {
    if (ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] 卡片图发送失败:", e);
    return false;
  }
}


// 2.2.7：修复图片文字重叠 —— 支持自定义 x 与对齐方式（原来标签/数值都画在 x=40）
export function 行文本(text, x, y, size, color, weight, anchor) {
  return '<text x="' + x + '" y="' + y + '" fill="' + color + '" font-size="' + size + '"' +
    (weight ? ' font-weight="' + weight + '"' : "") +
    (anchor ? ' text-anchor="' + anchor + '"' : "") +
    ' font-family="Microsoft YaHei, sans-serif">' + escXml(text) + "</text>";
}


export function escXml(v) {
  return String(v === undefined || v === null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}


// 「我的信息卡」SVG（Sharp 渲染；不可用时降级文本）
export function 属性卡SVG(ctx, u) {
  const p = attrs(ctx, u);
  const 联盟 = ds(ctx, P.联盟, u, "") || "未加入";
  const rows = [
    ["等级", String(p.等级)],
    ["经验", p.经验 + " / " + 累计经验需求(p.等级 + 1) + "（累计，手动升级）"],
    ["战力", String(pwrOf(ctx, u))],
    ["攻击", String(p.攻击)],
    ["血量", p.血量 + " / " + p.血量上限],
    ["蓝量（全局）", (Number(p.蓝量) || 0) + " / " + (Number(p.蓝量上限) || 100)],
    ["攻击 / 防御", p.攻击 + " / " + p.防御],
    ["暴击率 / 暴伤", p.暴击率.toFixed(2) + "% / " + p.暴伤.toFixed(2) + "%"],
    ["暴击点 / 闪避率", p.暴击 + " / " + p.闪避.toFixed(2) + "%"],
    ["转生 / 强化", p.转生 + " 次 / " + p.强化 + " 次"],
    ["星羽 / 存款", p.星羽 + " / " + p.存款],
    ["金币（装备货币）", String(p.金币)],
    ["星核 / 贡献", p.星核 + " / " + p.贡献],
    ["联盟 / 军衔", 联盟 + " / " + rankTitle(ctx, u)]
  ];
  let h = '<svg xmlns="http://www.w3.org/2000/svg" width="820" height="' + (170 + rows.length * 44 + 40) + '">';
  h += '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">';
  h += '<stop offset="0%" stop-color="#111527"/><stop offset="100%" stop-color="#1d2540"/></linearGradient></defs>';
  h += '<rect width="100%" height="100%" fill="url(#bg)"/>';
  h += '<rect x="0" y="0" width="820" height="6" fill="#4a6cf7"/>';
  h += 行文本("星甲 战甲资料", 40, 62, 30, "#e8ecff", "bold");
  h += 行文本("#" + p.编号 + "  " + p.昵称, 40, 104, 22, "#8ab4ff");
  let y = 160;
  for (const r of rows) {
    h += '<rect x="30" y="' + (y - 26) + '" width="760" height="36" rx="8" fill="#1b2138"/>';
    h += 行文本(r[0], 56, y, 20, "#9aa3c7");                          // 标签：左侧
    h += 行文本(r[1], 764, y, 20, "#e8ecff", "", "end");              // 数值：右对齐（原来重叠在 x=40）
    y += 44;
  }
  h += 行文本("生成于 " + fmt(), 40, y + 6, 16, "#6b7396");
  h += "</svg>";
  return h;
}



// 属性面板（2.3.0：按新版 UI 的灰色行样式，纯文本）
export async function 属性面板(ctx, t, u) {
  // 2.5.44：打开面板时先把「超出上限的暴击率 / 闪避率」折算成经验（老存档也在这里补转）
  const 溢出 = 溢出转经验(ctx, u);
  const p = attrs(ctx, u);
  const 槽 = 装备槽(ctx, u);
  // 3.3.7 UI 重构：统一「黑白混排」设计语言 —— 分区标题黑色加粗（[文本,false]），
  //   数据行灰色引用（[文本,true]），关键数值内联加粗。分区锚点用 ▍，空串灰混输出空引用行做段间距。
  const 血条 = (function () {
    const 比 = p.血量上限 > 0 ? Math.max(0, Math.min(1, p.血量 / p.血量上限)) : 0;
    const 格 = Math.round(比 * 10);
    return "█".repeat(格) + "░".repeat(10 - 格) + " " + Math.round(比 * 100) + "%";
  })();
  const 蓝条 = (function () {
    const 顶 = Math.max(1, Number(p.蓝量上限) || 100);
    const 比 = Math.max(0, Math.min(1, (Number(p.蓝量) || 0) / 顶));
    const 格 = Math.round(比 * 10);
    return "█".repeat(格) + "░".repeat(10 - 格) + " " + Math.round(比 * 100) + "%";
  })();
  const 黑 = (s) => [s, false];   // 分区标题 / 强调行（黑色加粗）
  const 灰 = (s) => [s, true];    // 数据 / 说明（灰色引用）
  const 行 = [
    黑("▍档案"),
    灰("用户 **" + gid(ctx, u) + "**　昵称 **" + p.昵称 + "**"),
    灰("Lv.**" + p.等级 + "**　经验 " + p.经验 + "/" + 累计经验需求(p.等级 + 1) + "（累计）"),
    灰("职业 " + (p.职业 || "未转职（发 `星甲职业` 看转职）")),
    ["", true],
    黑("▍装备"),
    灰("武器 " + (槽名(槽, "武器") ? 装备图标行(槽名(槽, "武器"), "武器") + " Lv." + 等级显示(槽强化(槽, "武器")) : "无")),
    灰("防具 " + (槽名(槽, "护甲") ? 装备图标行(槽名(槽, "护甲"), "护甲") + " Lv." + 等级显示(槽强化(槽, "护甲")) : "无")),
    ["", true],
    黑("▍战斗"),
    灰("攻击 **" + p.攻击 + "**　防御 **" + p.防御 + "**　战力 **" + kfmt(pwrOf(ctx, u)) + "**"),
    灰("暴击 " + p.暴击率.toFixed(2) + "%（上限 " + 暴击率上限 + "%）　暴伤 " + p.暴伤.toFixed(2) + "%（幸运星 +5%/颗）"),
    灰("闪避 " + p.闪避.toFixed(2) + "%（上限 " + 闪避上限 + "%）　暴击点 " + p.暴击 + "（装备升级获得）"),
    灰("血量 **" + p.血量 + "/" + p.血量上限 + "**　" + 血条),
    灰("蓝量 " + (Number(p.蓝量) || 0) + "/" + (Number(p.蓝量上限) || 100) + "　" + 蓝条 + "（技能耗 10~40 · 每回合回 5）"),
    ...(溢出文案(溢出, "💡 ") ? [灰(溢出文案(溢出, "💡 "))] : []),
    ["", true],
    黑("▍词条（" + 词条定义.length + " 条 · 各自上限）"),
    ...String(词条面板文本(p, 玩家激活词条(ctx, u))).split("\n").map((s) => 灰(s)),
    ["", true],
    黑("▍资产"),
    灰("星羽 **" + kfmt(p.星羽) + "**　存款 " + kfmt(p.存款) + "　金币 " + kfmt(p.金币) + "　星核 " + p.星核),
    灰("转生 " + p.转生 + " 次　强化 " + p.强化 + " 次　联盟 " + (ds(ctx, P.联盟, u, "") || "未加入") + "　军衔 " + rankTitle(ctx, u)),
    ["", true],
    黑("▍操作"),
    灰(蓝链([
      ["星甲装备", "查看装备"], ["星甲背包", "背包"], ["星甲升级装备", "升级装备"],
      ["星甲副本", "副本"], ["星甲BOSS列表", "BOSS"], ["星甲打坐", "打坐"], ["星甲菜单", "菜单"]
    ]))
  ];
  const 正文 = 灰混(行);
  await reply(ctx, t, 正文, {
    标题: "🛡️ 战甲资料",
    行组: [
      row(actBtn("st1", "⚡探索", "explore|5"), actBtn("st2", "⚡打坐", "meditate"), btn("st3", "副本", "副本"), btn("st4", "BOSS列表", "BOSS列表")),
      row(btn("st5", "转生", "转生"), btn("st6", "升级装备", "升级装备"), btn("st7", "背包", "背包"), btn("st8", "星甲菜单", "星甲菜单"))
    ]
  });
}



// 发送属性卡：2.3.0 起统一使用文本面板（与新版 UI 一致）
export async function 发属性卡(ctx, t, u, 标题) {
  await 属性面板(ctx, t, u);
}



/* ---------- 今日运势卡：把签文叠在运势图上（Sharp 渲染，思路来自 GF-plugin-xinjia）---------- */
export const 运势字体 = "Microsoft YaHei, Noto Sans SC, sans-serif";


export const 运势粉色 = "#FFB6C1";


export function 换行文本(text, per, max) {
  const s = String(text === undefined || text === null ? "" : text);
  const 上限 = Math.max(1, Number(max) || 1);
  const out = [];
  let buf = "";
  for (const ch of s) {
    if (ch === "\n" || ch === "\r") { if (buf) { out.push(buf); buf = ""; } continue; }
    buf += ch;
    if (buf.length >= per) { out.push(buf); buf = ""; }
    if (out.length >= 上限) break;
  }
  if (buf && out.length < 上限) out.push(buf);
  return out.length ? out : [""];
}


export function 运势卡SVG(w, h, card) {
  const c = card || {};
  const pad = 26;
  const cardW = Math.min(560, w - 40);
  const cardX = Math.round((w - cardW) / 2);
  // 3.4.18：仿 fortune 风格 —— 标题 / 星级 / 引用签语 / 趣味解读 / 科普尾巴
  const 签语行 = 换行文本("「" + S(c.signText) + "」", 16, 3);
  const 解读行 = 换行文本(c.unSignText, 19, 8);
  const cardH = pad + 46 + 40 + 签语行.length * 30 + 20 + 解读行.length * 26 + 40;
  const cardY = Math.max(20, h - 30 - cardH);
  const 左 = cardX + pad;
  const p = [];
  p.push('<rect x="' + cardX + '" y="' + cardY + '" width="' + cardW + '" height="' + cardH + '" rx="24" ry="24" fill="rgba(14,14,20,0.70)" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>');
  // 标题 + 星级
  p.push('<text x="' + 左 + '" y="' + (cardY + 46) + '" font-family="' + 运势字体 + '" font-size="22" font-weight="700" fill="#ffffff">✦ ' + escXml(S(c.Sorte) || "今日状态") + ' ✦</text>');
  p.push('<text x="' + (cardX + cardW - pad) + '" y="' + (cardY + 46) + '" text-anchor="end" font-family="' + 运势字体 + '" font-size="16" fill="' + 运势粉色 + '">' + escXml(S(c.Estrelas)) + '</text>');
  // 签语（引用块风格）
  let y = cardY + 82;
  p.push('<line x1="' + 左 + '" y1="' + (y - 14) + '" x2="' + 左 + '" y2="' + (y + 签语行.length * 30 - 8) + '" stroke="' + 运势粉色 + '" stroke-width="3"/>');
  签语行.forEach((line, i) => { p.push('<text x="' + (左 + 12) + '" y="' + (y + i * 30) + '" font-family="' + 运势字体 + '" font-size="18" fill="#ffffff">' + escXml(line) + '</text>'); });
  // 分隔
  y += 签语行.length * 30 + 14;
  p.push('<line x1="' + 左 + '" y1="' + y + '" x2="' + (cardX + cardW - pad) + '" y2="' + y + '" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>');
  // 趣味解读
  y += 28;
  p.push('<text x="' + 左 + '" y="' + y + '" font-family="' + 运势字体 + '" font-size="15" font-weight="700" fill="' + 运势粉色 + '">▎趣味解读</text>');
  y += 28;
  解读行.forEach((line, i) => { p.push('<text x="' + 左 + '" y="' + (y + i * 26) + '" font-family="' + 运势字体 + '" font-size="15" fill="rgba(255,255,255,0.90)">' + escXml(line) + '</text>'); });
  p.push('<text x="' + Math.round(cardX + cardW / 2) + '" y="' + (cardY + cardH - 16) + '" text-anchor="middle" font-family="' + 运势字体 + '" font-size="11" fill="rgba(255,255,255,0.38)" letter-spacing="2">趣味科普　图个开心</text>');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' + p.join("\n") + '</svg>';
}


// 渲染运势卡 → base64 PNG；本地图缺失时用深色底兜底
export async function 渲染运势卡(ctx, opts) {
  const sharp = await 取Sharp(ctx);
  if (!sharp) return null;
  const o = opts || {};
  const w = o.宽 || 720, h = o.高 || 1280;
  try {
    let 底 = null;
    if (o.本地图) {
      try {
        const p = 解析插件相对路径(ctx, o.本地图);
        if (p && fs.existsSync(p)) 底 = fs.readFileSync(p);
      } catch (e) { 底 = null; }
    }
    const 层 = (底 && 底.length)
      ? await sharp(底).resize(w, h, { fit: "cover", position: "centre" }).ensureAlpha().png().toBuffer()
      : await sharp({ create: { width: w, height: h, channels: 3, background: { r: 22, g: 24, b: 44 } } }).png().toBuffer();
    const 叠 = await sharp(Buffer.from(运势卡SVG(w, h, o.卡 || {}))).png().toBuffer();
    const out = await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: 层, top: 0, left: 0 }, { input: 叠, top: 0, left: 0 }]).png().toBuffer();
    return out.toString("base64");
  } catch (e) {
    if (ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] 运势卡渲染失败:", e);
    return null;
  }
}


// 渲染并发送运势卡；成功返回 true，失败由调用方降级发原图
export async function 发运势卡(ctx, t, 本地图, 卡) {
  try {
    const b64 = await 渲染运势卡(ctx, { 本地图: 本地图, 卡: 卡, 宽: 720, 高: 1280 });
    if (!b64) return false;
    const info = await upload(ctx, t, { data: b64 }, 1);
    await sendMedia(ctx, t, info, "今日运势 · " + S(卡 && 卡.昵称));
    return true;
  } catch (e) {
    if (ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] 运势卡发送失败:", e);
    return false;
  }
}


// 3.1.25：运势图三级后备 —— 公网图链 → 仓库 raw 图 → 纯文字。
// 图可达性用 HEAD 预检，结果缓存 10 分钟（避免每天反复请求、拖慢运势）。
const 图可达缓存 = new Map();   // url -> { 时间, 可达 }
async function 图可达(url) {
  const s = S(url);
  if (!/^https?:\/\//i.test(s)) return false;
  const 缓 = 图可达缓存.get(s);
  if (缓 && Date.now() - 缓.时间 < 10 * 60 * 1000) return 缓.可达;
  let 可达 = false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    try {
      const r = await fetch(s, { method: "HEAD", redirect: "follow", signal: ctrl.signal });
      可达 = !!r.ok;
    } finally { clearTimeout(timer); }
  } catch (e) { 可达 = false; }
  图可达缓存.set(s, { 时间: Date.now(), 可达 });
  if (图可达缓存.size > 100) 图可达缓存.clear();
  return 可达;
}

// 仓库里的图 → GitHub raw 公网 URL（中文路径按「段」编码，斜杠不编码）
function 仓库图URL(图号) {
  const 名 = "默认资源/image/运势" + ((Number(图号) >= 0 ? Number(图号) : 0) + 1) + ".png";
  const 段 = 名.split("/").map((x) => encodeURIComponent(x)).join("/");
  return "https://raw.githubusercontent.com/3671656786/GF-plugin-xjyl/main/data/" + 段;
}

// 3.4.18：列出 data/默认资源/image 下所有运势图（png/jpg，按序号排），兼容 fortune 的 25 张混合格式
export function 列出运势图(ctx) {
  try {
    const dir = 解析插件相对路径(ctx, "默认资源/image");
    if (!dir || !fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((n) => /^运势\d+\.(?:png|jpe?g)$/i.test(n))
      .sort((a, b) => (Number((a.match(/\d+/) || [0])[0]) - Number((b.match(/\d+/) || [0])[0])))
      .map((n) => "默认资源/image/" + n);
  } catch (e) { return []; }
}

// 3.4.18：fortune 风格 md 消息（标题/时间/图/分割线/星级/引用/趣味解读/科普尾巴）
// 3.4.18：素材上传 → qqbot-media:// URL（md 图片专用，不依赖公网）
// 官方流程：/v2/media-images/prepare 拿预签名地址 → PUT 二进制 → /complete 拿引用 URL。
export async function 运势素材上传(ctx, buffer, 后缀) {
  const 后缀名 = 后缀 || "png";
  const md5 = crypto.createHash("md5").update(buffer).digest("hex");
  const sha1 = crypto.createHash("sha1").update(buffer).digest("hex");
  const 预 = await ctx.actions.call("/v2/media-images/prepare", {
    file_name: "xjyl-fortune." + 后缀名,
    file_size: buffer.length,
    content_type: 后缀名 === "jpg" ? "image/jpeg" : "image/png",
    md5, sha1
  }, ctx.adapterName);
  const 数 = 预 && (预.data !== undefined ? 预.data : 预);
  const uploadId = 数 && 数.upload_id;
  const presigned = 数 && 数.presigned_url;
  if (!uploadId || !presigned) throw new Error("申请素材上传失败");
  const put = await fetch(presigned, { method: "PUT", headers: { "Content-Type": 后缀名 === "jpg" ? "image/jpeg" : "image/png" }, body: buffer });
  if (!put.ok) throw new Error("素材二进制上传失败");
  const etagRaw = put.headers.get("etag");
  const etag = etagRaw ? String(etagRaw).replace(/"/g, "") : md5;
  const 完 = await ctx.actions.call("/v2/media-images/complete", { upload_id: uploadId, md5: etag }, ctx.adapterName);
  const 完数 = 完 && (完.data !== undefined ? 完.data : 完);
  const url = 完数 && 完数.url;
  if (typeof url !== "string" || url.indexOf("qqbot-media://") !== 0) throw new Error("完成素材上传失败");
  return url;
}

export function 运势MD(签, 图片URL, 时间, 宽, 高) {
  const w = Math.round((宽 || 720) * 0.7), h = Math.round((高 || 1280) * 0.7);
  return [
    "# ✦ 今日状态 ✦", "", "*" + 时间 + "*", "",
    "![" + 签.Sorte + " #" + w + "px #" + h + "px](" + 图片URL + ")", "",
    "***", "",
    "## " + 签.Sorte + "　" + 签.Estrelas, "",
    "> " + 签.signText, "",
    "▎**趣味解读**", "", 签.unSignText, "",
    "***", "", "*本内容为趣味科普，图个开心*"
  ].join("\n");
}

export async function fortune(ctx, t, u, action) {
  const act = S(action);
  const 签表 = 读默认资源(ctx, "text/运势.json", null);
  const list = (Array.isArray(签表) && 签表.length) ? 签表 : 内置签文;
  const 图列 = 列出运势图(ctx);                    // 本地 25 张（含 jpg）
  const today = ymd();
  const rel = "今日运势/" + today + ".json";
  let rec = null;
  const raw = ds(ctx, rel, u, "");
  if (raw) { try { rec = JSON.parse(raw); } catch (e) { rec = null; } }
  // 抽签：换一个 = 强制重抽；同日重复查询保持原签
  if (!rec || typeof rec !== "object" || act === "换") {
    rec = { 文本: rnd(0, list.length - 1), 图片: 图列.length ? rnd(0, 图列.length - 1) : -1, 时间: 今天时刻() };
    try { dset(ctx, rel, u, JSON.stringify(rec)); } catch (e) { /* ignore */ }
  }
  let 文本号 = Number(rec.文本);
  if (!Number.isFinite(文本号) || 文本号 < 0 || 文本号 >= list.length) { 文本号 = rnd(0, list.length - 1); rec.文本 = 文本号; }
  let 图号 = Number(rec.图片);
  if (图列.length && (!Number.isFinite(图号) || 图号 < 0 || 图号 >= 图列.length)) { 图号 = rnd(0, 图列.length - 1); rec.图片 = 图号; }
  const 签 = list[文本号] || list[0];
  const 本地图 = 图列[图号] || "";
  const 时刻 = S(rec.时间) || today;
  const 卡 = { time: 时刻, 昵称: ds(ctx, P.昵称, u, "新兵"), Sorte: S(签.Sorte), Estrelas: S(签.Estrelas), signText: S(签.signText), unSignText: S(签.unSignText) || "图个开心" };
  const 按钮 = { 标题: "", 行组: [row(
    btn("ftr1", "今日运势", "今日运势"),
    actBtn("ftr2", "换一个", "fortune|换"),
    actBtn("ftr3", "获取原图", "fortune|原图")
  )] };

  // ① 首选：sharp 把文案叠到本地图上 → 上传 → fortune 风格 md（含按钮）
  const sharp = await 取Sharp(ctx);
  if (sharp && 本地图) {
    try {
      const b64 = await 渲染运势卡(ctx, { 本地图, 卡, 宽: 720, 高: 1280 });
      if (b64) {
        // 3.4.18：素材上传拿 qqbot-media:// → md 图片（fortune 同款，图真的显示在 md 里）
        const 链接 = await 运势素材上传(ctx, Buffer.from(b64, "base64"), "png");
        await reply(ctx, t, 运势MD(签, 链接, 时刻, 720, 1280), 按钮);
        return;
      }
    } catch (e) { if (ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] 运势卡渲染/上传失败，降级:", e); }
  }

  // ② md 嵌公网图（用户偏好 URL.json 优先），失败再走富媒体/纯文字
  const 图表 = 读默认资源(ctx, "text/URL.json", null);
  const imgs = Array.isArray(图表) ? 图表 : [];
  const 主图 = (图号 >= 0 && imgs[图号]) ? imgs[图号] : "";
  let 图链 = "";
  if (主图 && await 图可达(主图)) 图链 = 主图;
  else { const 库图 = 仓库图URL(图号); if (await 图可达(库图)) 图链 = 库图; }
  if (图链) {
    try { await reply(ctx, t, 运势MD(签, 图链, 时刻, 720, 1280), 按钮); return; }
    catch (e) { if (ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] 运势 md 嵌图失败:", e); }
  }
  // ③ 富媒体原图 + 文字
  const 本地段 = 本地图 ? 段_图片本地(ctx, 本地图, "") : null;
  if (本地段) {
    try {
      const info = await upload(ctx, t, { data: 本地段.data }, 1);
      await sendMedia(ctx, t, info, "今日运势 · " + S(卡.昵称));
      await reply(ctx, t, 运势MD(签, "", 时刻, 720, 1280).replace(/!\[[^\]]*\]\([^)]*\)/, ""), 按钮);
      return;
    } catch (e) { if (ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] 运势本地图降级失败:", e); }
  }
  // ④ 纯文字兜底（内容不丢）
  await reply(ctx, t, 运势MD(签, "", 时刻, 720, 1280).replace(/!\[[^\]]*\]\([^)]*\)/, ""), 按钮);
}

// 3.4.18：获取原图 —— 按当天签渲染高清卡，以 msg_type=7 图片消息发送（无缩放）
export async function 运势原图(ctx, t, u) {
  const 签表 = 读默认资源(ctx, "text/运势.json", null);
  const list = (Array.isArray(签表) && 签表.length) ? 签表 : 内置签文;
  const 图列 = 列出运势图(ctx);
  const raw = ds(ctx, "今日运势/" + ymd() + ".json", u, "");
  let rec = null; try { rec = raw ? JSON.parse(raw) : null; } catch (e) { rec = null; }
  if (!rec) { await reply(ctx, t, "今天还没抽过签，先发「星甲今日运势」吧。", { 标题: "🖼️ 原图" }); return; }
  const 签 = list[Number(rec.文本) || 0] || list[0];
  const 本地图 = 图列[Number(rec.图片) || 0] || "";
  const 卡 = { Sorte: S(签.Sorte), Estrelas: S(签.Estrelas), signText: S(签.signText), unSignText: S(签.unSignText) || "图个开心" };
  const b64 = await 渲染运势卡(ctx, { 本地图, 卡, 宽: 1080, 高: 1920 });
  if (!b64) { await reply(ctx, t, "原图渲染失败，请稍后再试。", { 标题: "🖼️ 原图" }); return; }
  try {
    const info = await upload(ctx, t, { data: b64 }, 1);
    await sendMedia(ctx, t, info, "今日运势原图 · 点开查看");
  } catch (e) {
    await reply(ctx, t, "原图发送失败，请稍后再试。", { 标题: "🖼️ 原图" });
  }
}

// 取当天时刻（HH:MM），fortune 风格卡片显示抽取时刻
function 今天时刻() {
  try {
    const d = new Date(Date.now() + 8 * 3600000); // 北京时间
    return d.toISOString().slice(0, 16).replace("T", " ");
  } catch (e) { return ymd(); }
}


/* ============================================================
 * 十、传承玩法：超能力/时空门/对战/查询/军衔
 * ============================================================ */
// 3.4.14：题库放到 data/默认资源/text/今日超能力题库.json（500 条，可被玩家替换）。
// 内置题库作为回退：用户 data 缺失 / JSON 损坏时仍能用，绝不因资源问题让指令崩掉。
export function 取题库(ctx) {
  const j = 读默认资源(ctx, "text/今日超能力题库.json", null);
  if (j && Array.isArray(j.questions) && j.questions.length) {
    const ok = j.questions.filter((x) => x && typeof x.q === "string" && typeof x.a === "string");
    if (ok.length) return ok;
  }
  return 内置题库;
}



export async function superpower(ctx, t, u, action) {
  const today = ymd();
  let st = dget(ctx, P.超能力, "当前", null);
  if (!st || typeof st !== "object" || st.日期 !== today || action === "换") {
    const 题库 = 取题库(ctx);
    const 序 = rnd(0, 题库.length - 1);
    const q = 题库[序];
    // 3.5.4：换题 = 全新一题，投票数必须从 0 开始；旧的投票记录也要清掉，
    //   否则用户看到「已有 1 人按下」却明明是新题，且当天已投过无法再投新题。
    const 换题 = action === "换" && st && st.日期 === today;
    if (换题) {
      try {
        const 旧记录 = dall(ctx, P.超能力记录) || {};
        for (const k of Object.keys(旧记录)) {
          if (String(k).indexOf(today + "_") === 0) dset(ctx, P.超能力记录, k, "");
        }
      } catch (e) { /* 清记录失败不影响换题本身 */ }
    }
    st = {
      日期: today, 问题: q.q, 结果: q.a,
      编号: 序 + 1, 题库总数: 题库.length,
      按下: 0, 不按: 0,
      换题序号: Number((st && st.换题序号) || 0) + (换题 ? 1 : 0)
    };
    dset(ctx, P.超能力, "当前", st);
  }
  if (action === "按下" || action === "不按") {
    if (ds(ctx, P.超能力记录, today + "_" + u, "")) {
      await reply(ctx, t, "今天已经选过了，明天再来。", {
        标题: "🔮 今日超能力", 行组: [row(btn("sp1", "换一题", "今日超能力"), btn("sp2", "菜单", "菜单"))]
      });
      return;
    }
    dset(ctx, P.超能力记录, today + "_" + u, action);
    st[action] = (Number(st[action]) || 0) + 1;
    dset(ctx, P.超能力, "当前", st);
    addCoin(ctx, u, 100);
    await reply(ctx, t, ["你选择了「" + action + "」，星羽 +100", "", "按下 **" + st.按下 + "** 人 · 不按 **" + st.不按 + "** 人"].join("\n"), {
      标题: "🔮 今日超能力"
    });
    return;
  }
  const 编号行 = st.编号 ? ("> 🆔 编号 **#" + st.编号 + "** / " + (st.题库总数 || "?") + "　·　换一题可重抽") : "";
  const 文字正文 = [
    "**假如** " + st.问题,
    "",
    "**但是** " + st.结果,
    "",
    "已有 **" + (st.按下 || 0) + "** 人按下 · **" + (st.不按 || 0) + "** 人不按",
    "",
    编号行,
    "按下 / 不按各得 100 星羽（每天限一次），换一题可刷新。"
  ].join("\n");
  const 按钮组 = [
    row(actBtn("spa", "⚡按下", "sp|按下"), actBtn("spb", "⚡不按", "sp|不按"), actBtn("spc", "换一题", "sp|换")),
    row(btn("spd", "菜单", "菜单"))
  ];
  // 3.5.4：图片功能开启时尝试 Sharp 渲染（与运行状态同开关）；失败/缺依赖降级文字并提示
  let 图提示 = "";
  if (t && t.scope === "group" && 图片功能开(ctx, t.group_openid)) {
    try {
      const b64 = await 渲染超能力图(ctx, { 问题: st.问题, 结果: st.结果, 按下: st.按下, 不按: st.不按, 编号: st.编号, 题库总数: st.题库总数 });
      if (b64) {
        // 素材上传拿 qqbot-media:// → md 内嵌图（与运行状态同款，一条消息）
        const 链接 = await 运势素材上传(ctx, Buffer.from(b64, "base64"), "png");
        await reply(ctx, t, ["## 🔮 今日超能力", "", "![🔮 今日超能力 #504px #896px](" + 链接 + ")", "", "> 本群图片功能已开启 · Sharp 渲染"].join("\n"), {
          标题: "🔮 今日超能力", 行组: 按钮组
        });
        return;
      }
      // 无图 → 明确原因
      if (!(await 取Sharp(ctx))) 图提示 = "宿主未安装 Sharp，已退回文字（可到宿主控制台安装）。";
      else if (!列出超能力背景(ctx).length) 图提示 = "超能力背景图缺失，已退回文字。";
      else 图提示 = "图片渲染失败，已退回文字。";
    } catch (e) { 图提示 = "图片功能异常，已退回文字。"; }
  }
  await reply(ctx, t, 文字正文 + (图提示 ? "\n\n> ⚠️ " + 图提示 : ""), { 标题: "🔮 今日超能力", 行组: 按钮组 });
}


export const GATE_CD = 1800000;


export async function gate(ctx, t, u, where) {
  const cur = ds(ctx, P.时空位置, u, "深渊");
  if (!S(where)) {
    await reply(ctx, t, [
      "当前位置：**" + cur + "**",
      "",
      "`时空门芸界` / `时空门深渊` 切换区域（也支持 `时空门#芸界`）",
      "- 深渊：探索产出稳定",
      "- 芸界：副本经验略微提升",
      "",
      "冷却 30 分钟，可用刷新卡重置。"
    ].join("\n"), {
      标题: "🌀 时空门", 行组: [row(btn("tp1", "去芸界", "时空门芸界"), btn("tp2", "去深渊", "时空门深渊"), btn("tp3", "菜单", "菜单"))]
    });
    return;
  }
  const dest = S(where).indexOf("芸") >= 0 ? "芸界" : S(where).indexOf("深") >= 0 ? "深渊" : "";
  if (!dest) { await reply(ctx, t, "未知区域，可选：芸界 / 深渊", { 标题: "🌀 时空门" }); return; }
  if (dest === cur) { await reply(ctx, t, "你已经在【" + dest + "】了。", { 标题: "🌀 时空门" }); return; }
  const last = dn(ctx, P.时空冷却, u, 0);
  const left = Math.max(0, last + GATE_CD - Date.now());
  if (left > 0) {
    await reply(ctx, t, "时空门不稳定，还需等待 " + wait(left) + "。\n用 `使用刷新卡` 可立即重置。", {
      标题: "🌀 时空门冷却", 按钮: [btn("tq1", "使用刷新卡", "使用刷新卡")]
    });
    return;
  }
  dset(ctx, P.时空位置, u, dest);
  dset(ctx, P.时空冷却, u, Date.now());
  recPwr(ctx, u);
  await reply(ctx, t, "已抵达【" + dest + "】。", {
    标题: "🌀 传送完成",
    行组: [row(actBtn("tr1", "⚡探索5次", "explore|5"), btn("tr2", "副本", "副本"), btn("tr3", "菜单", "菜单"))]
  });
}


export async function battle(ctx, t, u, mode, targetId) {
  if (await 修甲拦截(ctx, t, u)) return;
  const me = attrs(ctx, u);
  if (me.血量 <= 0) { await reply(ctx, t, "血量归零，先 `修复战甲`。", { 标题: "无法出战" }); return; }
  let foe = "";
  if (S(targetId)) foe = byGid(ctx, S(targetId));
  else {
    const list = players(ctx).filter((x) => x !== u);
    if (!list.length) { await reply(ctx, t, "暂时没有可以挑战的对手。", { 标题: "无法出战" }); return; }
    if (mode === "random") foe = list[rnd(0, list.length - 1)];
    else {
      const my = pwrOf(ctx, u);
      list.sort((a, b) => Math.abs(pwrOf(ctx, a) - my) - Math.abs(pwrOf(ctx, b) - my));
      foe = list[0];
    }
  }
  if (!foe) { await reply(ctx, t, "找不到这个对手。", { 标题: "无法出战" }); return; }
  if (foe === u) { await reply(ctx, t, "不能挑战自己。", { 标题: "无法出战" }); return; }
  const you = attrs(ctx, foe);
  const my = pwrOf(ctx, u), his = pwrOf(ctx, foe);
  const rate = Math.max(0.1, Math.min(0.9, my / (my + his)));
  if (Math.random() < rate) {
    const steal = Math.max(50, Math.floor(you.星羽 * 0.06));
    addCoin(ctx, foe, -steal);
    addCoin(ctx, u, steal);
    const xp = 60 + Math.floor(you.等级 * 12);
    const up = 加经验(ctx, u, xp);
    if (Math.random() < 0.3) addCore(ctx, u, 1);
    tInc(ctx, u, "副本");
    recPwr(ctx, u);
    await reply(ctx, t, [
      "⚔️ 你击败了 " + you.昵称 + "（#" + you.编号 + "）",
      "战力 " + kfmt(my) + " vs " + kfmt(his) + " · 胜率约 " + Math.round(rate * 100) + "%",
      "战利品：星羽 +" + kfmt(steal) + " · 经验 +" + xp + (up.升级 ? " · 升级 → Lv." + up.等级 : "")
    ].join("\n"), {
      标题: "🏆 挑战胜利",
      行组: [row(actBtn("fv1", "⚡再战一次", "fight|random"), btn("fv2", "副本", "副本"), btn("fv3", "排行榜", "排行榜"))]
    });
    return;
  }
  const hurt = rnd(20, 60);
  const 剩血 = 设血量(ctx, u, me.血量 - hurt);
  await reply(ctx, t, [
    "⚔️ 你败给了 " + you.昵称 + "（#" + you.编号 + "）",
    "战力 " + kfmt(my) + " vs " + kfmt(his) + " · 胜率约 " + Math.round(rate * 100) + "%",
    "血量 -" + hurt + "（剩 " + 剩血 + "）"
  ].join("\n"), {
    标题: "💥 挑战失败",
    行组: [row(btn("fw1", "强化", "强化"), btn("fw2", "修复战甲", "修复战甲"), btn("fw3", "副本", "副本"))]
  });
}
