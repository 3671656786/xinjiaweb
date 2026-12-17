/* ============================================================
 * lib/game/update.mjs —— 插件在线更新（3.1.6）
 * ------------------------------------------------------------
 * 玩家发 `星甲更新插件` → 查 GitHub 最新 Release → 聊天栏二次确认
 *   → 下载 zip → 备份旧目录 → 逐文件覆盖 → 重载插件。
 *
 * 下载源（每人网络环境不同，所以做成可选，共 4 个）：
 *   1. catmak.name 加速（大陆）   —— 走 gh.catmak.name 前缀
 *   2. gh-proxy.com 加速（大陆）  —— 走 gh-proxy.com 前缀
 *   3. GitHub 直连（国际/港澳台） —— 直接 github.com
 *   4. GitHub 官方 API（国际/港澳台）—— 走 api.github.com 的资产接口
 *
 * 安全设计：
 *   · 3.3.27：下载前验证 Release 对应 commit 的 GitHub 官方签名 + 作者，
 *     未通过则必须用户显式确认承担风险才继续（风险确认在下载之前，绝不先落盘）。
 *   · 只信任仓库 3671656786/GF-plugin-xjyl 的官方 Release，且只认以
 *     GF-plugin-xjyl-v 开头的 zip 资产（防止挂马）。
 *   · 下载的 zip 先在内存里校验（能解开、含 index.mjs 与 package.json、
 *     版本号与所宣称的 tag 一致），通过后才落盘。
 *   · 覆盖前把整个插件目录复制成 .bak-<时间戳>，出问题可手动回滚。
 *   · 逐文件覆盖、**不删除**本地多余文件 → 插件目录下的 data/ 不会被误删；
 *     运行数据主体在 ctx.dataPath，更不受影响。
 *   · 解压时防路径穿越（拒绝 .. 与绝对路径）。
 * ============================================================ */
import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import http from "node:http";
import { 解压到内存 } from "./../core/unzip.mjs?v=v1797484926765";
import { 版本 } from "./../core/base.mjs?v=v1797484926765";
import { 代理下载, 代理取JSON, 有代理, 取代理地址 } from "./../core/http-proxy.mjs?v=v1797484926765";

export const 仓库 = "3671656786/GF-plugin-xjyl";
export const Release接口 = "https://api.github.com/repos/" + 仓库 + "/releases/latest";

export const 下载超时毫秒 = 90000;     // 单次下载最长 90 秒
export const 备份保留数 = 3;            // 最多保留 3 份备份目录

// 3.3.34：更新阶段进度表（0-100）。下载拿不到字节进度，用阶段百分比给确定感。
// 字节数转可读（下载进度说明用）
function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return v + " B";
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + " KB";
  return (v / 1024 / 1024).toFixed(1) + " MB";
}

export const 更新阶段进度 = { 检查版本: 10, 签名验证: 20, 下载: 45, 解压: 58, 校验: 68, 备份: 78, 安装: 90, 回读校验: 96, 完成: 100 };

/* ---------- 下载源定义 ---------- */
// 说明：每个源都是「前缀 + 原始 URL」的形式。ping 时用同一套前缀去测，
// 保证测出来的延迟就是这个源真实的表现。
export const 下载源表 = [
  {
    键: "catmak",
    名: "catmak.name 加速",
    地区: "大陆",
    说明: "通过 gh.catmak.name 转发，适合大陆网络",
    拼: (u) => "https://gh.catmak.name/" + u,
    测速: "https://gh.catmak.name/https://github.com/3671656786/GF-plugin-xjyl/releases/latest",
    需要资产id: false,
  },
  {
    键: "ghproxy",
    名: "gh-proxy.com 加速",
    地区: "大陆",
    说明: "通过 gh-proxy.com 转发，适合大陆网络",
    拼: (u) => "https://gh-proxy.com/" + u,
    测速: "https://gh-proxy.com/https://github.com/3671656786/GF-plugin-xjyl/releases/latest",
    需要资产id: false,
  },
  {
    键: "direct",
    名: "GitHub 直连",
    地区: "国际/港澳台",
    说明: "直接连 github.com，适合网络通畅的环境",
    拼: (u) => u,
    测速: "https://github.com/3671656786/GF-plugin-xjyl/releases/latest",
    需要资产id: false,
  },
  {
    键: "api",
    名: "GitHub 官方 API",
    地区: "国际/港澳台",
    说明: "走 api.github.com 的资产接口，适合能连 API 的环境",
    拼: (u, 资产id) => "https://api.github.com/repos/" + 仓库 + "/releases/assets/" + 资产id,
    测速: "https://api.github.com/rate_limit",
    需要资产id: true,
  },
];

export const 默认源键 = "ghproxy";

// 按键取源
export function 取源(键) {
  return 下载源表.find(x => x.键 === 键) || 下载源表.find(x => x.键 === 默认源键);
}


// 版本号比较：a > b 返回 1，a < b 返回 -1，相等 0
// 3.5.0：拆版本 —— 支持 semver 预发布标识（3.5.1-rc.1），构建号（+xxx）忽略
export function 拆版本(v) {
  const s = String(v === undefined || v === null ? "0" : v).replace(/^v/i, "").trim();
  const m = s.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.\-]+))?(?:\+[0-9A-Za-z.\-]+)?$/);
  if (!m) return { 主: [0, 0, 0], 预: null, 有效: false };
  return { 主: [Number(m[1]), Number(m[2]), Number(m[3])], 预: m[4] || null, 有效: true };
}
export function 是预发布(v) { return 拆版本(v).预 !== null; }
export function 版本通道(v) { return 是预发布(v) ? "prerelease" : "stable"; }

/* 3.5.0：semver 感知比较（修 3.4 及以前 rc 被判相等的地基 bug）
 * 3.5.1-rc.2 > 3.5.1-rc.1；3.5.1 > 3.5.1-rc.9；3.5.1-rc.1 > 3.5.0 */
export function 比较版本(a, b) {
  const A = 拆版本(a), B = 拆版本(b);
  for (let i = 0; i < 3; i++) {
    if (A.主[i] !== B.主[i]) return A.主[i] > B.主[i] ? 1 : -1;
  }
  if (!A.预 && !B.预) return 0;
  if (!A.预 && B.预) return 1;
  if (A.预 && !B.预) return -1;
  const pa = A.预.split("."), pb = B.预.split(".");
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i], y = pb[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    if (nx && ny) { if (Number(x) !== Number(y)) return Number(x) > Number(y) ? 1 : -1; }
    else if (nx) return -1;
    else if (ny) return 1;
    else if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}


/* ---------- 失败原因诊断（3.1.7） ----------
 * 实测最常见的两类失败都不是"网络断了"，而是**本机代理软件**干扰：
 *   · 代理把 api.github.com 劫持到本地端口，返回 403（被代理拦下）
 *   · 或代理不支持该域名，直接 fetch failed / 连不上
 * 这里把错误翻成人话，并明确给出「关闭代理」/「设直连」的建议，
 * 而不是甩一个 fetch failed 让用户无从下手。
 */
function 诊断失败(r) {
  const 状态 = r && r.状态;
  const 原文 = String((r && r.原因) || "");
  if (状态 === 403 || 状态 === 429) {
    const 分 = r && r.重置秒 ? Math.max(1, Math.ceil((r.重置秒 * 1000 - Date.now()) / 60000)) : 0;
    return {
      限流: true,
      原因: [
        "**GitHub 拒绝访问**（HTTP " + 状态 + "）—— 多半是本机代理 / 加速器拦的，也可能是 API 限流。",
        "",
        "**请先关闭代理 / VPN / 加速器再试**（这类工具常把 github.com 劫持到本地，导致 403）。",
        "如果必须用代理：在代理里把 `github.com` 与 `api.github.com` 设为**直连**。",
        分 ? "（若确实是 API 限流，约 " + 分 + " 分钟后自动恢复）" : "",
      ].filter(Boolean).join("\n"),
    };
  }
  if (/fetch failed|ECONNREFUSED|ECONNRESET|socket hang up|EAI_AGAIN|ENOTFOUND|abort|timeout|超时/i.test(原文)) {
    return {
      原因: [
        "**连不上 GitHub**（" + 原文.slice(0, 40) + "）。",
        "",
        "**如果你开着代理 / VPN / 加速器，请先关闭再试** —— 它们常把 GitHub 域名"
        + "解析到本地一个不工作的端口，表现就是 fetch failed / 超时。",
        "",
        "关掉代理后仍不行，过几分钟再试。",
      ].join("\n"),
    };
  }
  if (状态 === 404) return { 原因: "GitHub 上没有这个版本（可能已被删除）。" };
  return { 原因: "连接 GitHub 失败：" + (原文 || "未知原因") + "\n\n如果开着代理，请先关闭再试。" };
}


/* ---------- 通用的 GitHub API 请求（fetch + https 双通道） ----------
 * 为什么不用裸 fetch：有些环境（代理 / DNS 劫持 / 网络策略）下 undici 的 fetch
 *   会直接 "fetch failed"，而 Node 的 https 模块却能通。所以这里两条都试，
 *   先用 fetch，失败再 https —— 保证「查版本」不会因为单一通道问题直接失败。
 */
// 3.1.8：GitHub API 令牌（填了就 5000 次/小时，不填 60 次/小时）。
// 由界面层在每次请求前用 设令牌() 注入，这里只负责带上 Authorization 头。
let 当前令牌 = "";
export function 设令牌(t) { 当前令牌 = String(t || "").trim(); }
export function 读令牌() { return 当前令牌; }

function 取JSON用fetch(url, 头, 超时毫秒) {
  return (async () => {
    try {
      const ctrl = new AbortController();
      const 计时 = setTimeout(() => ctrl.abort(), 超时毫秒);
      const res = await fetch(url, { headers: 头, redirect: "follow", signal: ctrl.signal });
      clearTimeout(计时);
      if (!res.ok) return { ok: false, 状态: res.status, 原因: "HTTP " + res.status };
      const 文 = await res.text();
      return { ok: true, json: JSON.parse(文), 通道: "fetch" };
    } catch (e) {
      const m = e && e.message ? e.message : String(e);
      return { ok: false, 原因: /abort/i.test(m) ? "超时" : m };
    }
  })();
}

function 取JSON用https(url, 头, 超时毫秒) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(url); } catch (e) { return resolve({ ok: false, 原因: "地址不合法" }); }
    const mod = u.protocol === "http:" ? http : https;
    const req = mod.get(url, { headers: 头, timeout: 超时毫秒 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        const 下 = res.headers.location.startsWith("http") ? res.headers.location : new URL(res.headers.location, url).toString();
        return resolve(取JSON用https(下, 头, 超时毫秒));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return resolve({ ok: false, 状态: res.statusCode, 原因: "HTTP " + res.statusCode });
      }
      const chunks = [];
      res.on("data", (d) => chunks.push(d));
      res.on("end", () => {
        try { resolve({ ok: true, json: JSON.parse(Buffer.concat(chunks).toString("utf8")), 通道: "https", 重置秒: 重置 }); }
        catch (e) { resolve({ ok: false, 原因: "返回内容不是合法 JSON" }); }
      });
    });
    req.on("error", (e) => resolve({ ok: false, 原因: e && e.message ? e.message : String(e) }));
    req.on("timeout", () => { req.destroy(); resolve({ ok: false, 原因: "超时" }); });
  });
}

// 取 JSON：fetch → https 模块 → 代理隧道，三级顺序兜底。
// 注意这里是**顺序**而不是竞速 —— 竞速会让先返回的那条（哪怕内容是错误页）
// 抢到结果，导致明明能成功却报「不是合法 JSON」。API 查询以正确性优先。
// 最后一级代理是给「服务器必须走代理才能出网」的环境兜底（宿主自己的在线
// 更新就是走代理的，插件以前绕过了它，于是宿主能下、插件不能下）。
async function 取JSON(url, 加认证) {
  const 头 = { "Accept": "application/vnd.github+json", "User-Agent": "xjyl-selfupdate" };
  const tk = 当前令牌 || (加认证 ? String(process.env.XJYL_GH_TOKEN || "") : "");
  if (加认证 && tk) 头["Authorization"] = "Bearer " + tk;
  const a = await 取JSON用fetch(url, 头, 20000);
  if (a.ok) return a;
  const b = await 取JSON用https(url, 头, 20000);
  if (b.ok) return b;
  // 代理兜底
  if (有代理()) {
    try {
      const j = await 代理取JSON(url, 头, 20000);
      return { ok: true, json: j, 通道: "代理" };
    } catch (e) {
      // 代理也失败：继续按原逻辑报错
    }
  }
  // 前两条都失败：优先报「能连上但内容不对」的那种，信息更有用
  if (a.状态 && b.原因 && !b.状态) return b;
  return a.原因 ? a : b;
}


/* ---------- 结果缓存（3.1.6） ----------
 * GitHub 未认证 API 每小时只有 60 次，玩家连点「重新检查」很快就打光。
 * 版本列表 / 单个 Release 的信息变化很慢，缓存 5 分钟完全够用，
 * 既省额度又让面板秒开。失败结果不缓存（限流时不能一直返回旧错误）。
 */
// 3.1.8：GitHub API 令牌（填了就 5000 次/小时，不填 60 次/小时）。
const 信息缓存 = new Map();
const 缓存毫秒 = 5 * 60 * 1000;

function 读缓存(键) {
  const x = 信息缓存.get(键);
  if (!x) return null;
  if (Date.now() - x.时间 > 缓存毫秒) { 信息缓存.delete(键); return null; }
  return x.结果;
}
function 写缓存(键, 结果) {
  if (结果 && 结果.ok) 信息缓存.set(键, { 时间: Date.now(), 结果: 结果 });
}


// 查指定版本的 Release（tag 为空 = 最新）
export async function 查发布(tag) {
  const 键 = tag ? String(tag).replace(/^v/, "") : "__latest__";
  const 缓存 = 读缓存(键);
  if (缓存) return 缓存;

  const 地址 = tag
    ? "https://api.github.com/repos/" + 仓库 + "/releases/tags/v" + String(tag).replace(/^v/, "")
    : Release接口;
  const r = await 取JSON(地址, true);
  if (!r.ok) {
    if (r.状态 === 404 && tag) {
      return { ok: false, 原因: "GitHub 上没有 v" + tag + " 这个版本（可能已被删除）。" };
    }
    const d = 诊断失败(r);
    return { ok: false, 限流: d.限流, 原因: d.原因 };
  }
  const j = r.json;
  if (!j || !j.tag_name) return { ok: false, 原因: "GitHub 返回的 Release 没有版本号" };
  const 版本号 = String(j.tag_name).replace(/^v/, "");
  const 全部资产 = Array.isArray(j.assets) ? j.assets : [];
  const 资产 = 全部资产.find(a => /^GF-plugin-xjyl-v[\dA-Za-z.\-]+\.zip$/i.test(a.name || ""));
  // 3.5.0：数据包（可选，早期版本没有）
  const 数据资产 = 全部资产.find(a => /^GF-plugin-xjyl-data-v[\dA-Za-z.\-]+\.zip$/i.test(a.name || ""));
  if (!资产) return { ok: false, 原因: "Release v" + 版本号 + " 里没有插件压缩包" };
  const 结果 = {
    ok: true,
    版本: 版本号,
    预发布: j.prerelease === true || 是预发布(版本号),
    通道: (j.prerelease === true || 是预发布(版本号)) ? "prerelease" : "stable",
    标题: String(j.name || j.tag_name || ""),
    发布时间: String(j.published_at || ""),
    说明: String(j.body || ""),
    zip名: 资产.name,
    资产id: 资产.id,
    下载地址: 资产.browser_download_url,
    资产大小: Number(资产.size) || 0,
    页面: String(j.html_url || ""),
    有数据包: !!数据资产,
    数据zip名: 数据资产 ? 数据资产.name : "",
    数据资产id: 数据资产 ? 数据资产.id : 0,
    数据下载地址: 数据资产 ? 数据资产.browser_download_url : "",
    数据资产大小: 数据资产 ? (Number(数据资产.size) || 0) : 0,
  };
  // 3.3.27：随版本信息一起查 commit 签名，结果一并进缓存（同 5 分钟）
  try { 结果.签名 = await 验证官方签名(版本号); }
  catch (e) { 结果.签名 = { 官方已验证: false, 已验证: false, 原因: "签名查询异常：" + (e && e.message ? e.message : String(e)), 提交: "", 作者登录: "", 作者邮箱: "" }; }
  写缓存(键, 结果);
  return 结果;
}


// 查最新版本（兼容旧名字）
export function 查最新版本() { return 查发布(""); }


/* ---------- 3.3.27 官方签名验证 ----------
 * 参照同目录 GF-kzt 插件的成熟实现：查 Release 对应 tag 的 commit，
 * 只有 GitHub 验签通过（verified + reason=valid）**且**提交作者是官方账号
 * 才算「官方已验证」。任一项不满足 → 官方已验证=false，由调用方决定
 * 是否让用户显式确认承担风险后再继续。
 * 字段注意：GitHub 的字段是 verification.reason（不是 verified_reason）。
 */
const 官方账号 = 仓库.split("/")[0];
const 官方邮箱 = "3671656786@qq.com";

export async function 验证官方签名(版本参数) {
  const tag = String(版本参数 || "").replace(/^v/i, "");
  const url = "https://api.github.com/repos/" + 仓库 + "/commits/v" + tag;
  const r = await 取JSON(url, true);   // 带令牌，避免撞匿名 60 次/小时限流
  if (!r.ok) {
    return {
      官方已验证: false, 已验证: false,
      原因: "签名信息获取失败（" + (r.状态 ? "HTTP " + r.状态 : (r.原因 || "网络错误")) + "）",
      提交: "", 作者登录: "", 作者邮箱: "",
    };
  }
  const c = r.json && typeof r.json === "object" ? r.json : {};
  const v = (c.commit && c.commit.verification) ? c.commit.verification : {};
  const 已验证 = v.verified === true && String(v.reason || "") === "valid";
  const payload = String(v.payload || "");
  const 邮箱 = (payload.match(/^author .* <([^>]+)>/m) || [])[1] || "";
  const 作者登录 = String((c.author && c.author.login) || "");
  const 作者匹配 = 邮箱 === 官方邮箱 || 作者登录 === 官方账号;
  const 官方已验证 = 已验证 && 作者匹配;
  const 提交短 = String(c.sha || "").slice(0, 7);
  const 作者显示 = 作者登录 || 邮箱 || "未知";
  let 原因;
  if (官方已验证) 原因 = "GitHub 已验证官方签名（提交 " + 提交短 + "，作者 " + 作者显示 + "）";
  else if (!已验证) 原因 = "提交未通过 GitHub 验签（reason=" + String(v.reason || "未知") + "），无法确认包出自官方";
  else 原因 = "签名虽通过 GitHub 验签，但作者 " + 作者显示 + " 不是官方账号 " + 官方账号;
  return {
    官方已验证, 已验证, 原因,
    提交: String(c.sha || ""), 作者登录, 作者邮箱: 邮箱,
    验证时间: String(v.verified_at || ""),
  };
}


/**
 * 查所有历史版本（列表，含公告正文）
 * @param {number} 条数 默认 30
 */
export async function 查发布列表(条数) {
  const 取 = Math.max(1, Math.min(100, Math.floor(Number(条数) || 30)));
  const r = await 取JSON("https://api.github.com/repos/" + 仓库 + "/releases?per_page=" + 取, true);
  if (!r.ok) {
    const d = 诊断失败(r);
    return { ok: false, 限流: d.限流, 原因: d.原因 };
  }
  if (!Array.isArray(r.json)) return { ok: false, 原因: "GitHub 返回的版本列表格式不对" };
  const 列表 = r.json.map((j) => {
    const 版本号 = String(j.tag_name || "").replace(/^v/, "");
    const 全部资产 = Array.isArray(j.assets) ? j.assets : [];
    const 资产 = 全部资产.find(a => /^GF-plugin-xjyl-v[\dA-Za-z.\-]+\.zip$/i.test(a.name || ""));
    const 数据资产 = 全部资产.find(a => /^GF-plugin-xjyl-data-v[\dA-Za-z.\-]+\.zip$/i.test(a.name || ""));
    return {
      版本: 版本号,
      预发布: j.prerelease === true || 是预发布(版本号),
      通道: (j.prerelease === true || 是预发布(版本号)) ? "prerelease" : "stable",
      标题: String(j.name || j.tag_name || ""),
      发布时间: String(j.published_at || ""),
      说明: String(j.body || ""),
      页面: String(j.html_url || ""),
      有包: !!资产,
      有数据包: !!数据资产,
      数据zip名: 数据资产 ? 数据资产.name : "",
      数据下载地址: 数据资产 ? 数据资产.browser_download_url : "",
      数据资产大小: 数据资产 ? (Number(数据资产.size) || 0) : 0,
      zip名: 资产 ? 资产.name : "",
      资产id: 资产 ? 资产.id : 0,
      下载地址: 资产 ? 资产.browser_download_url : "",
      资产大小: 资产 ? (Number(资产.size) || 0) : 0,
    };
  }).filter(x => /^\d+\.\d+/.test(x.版本));
  return { ok: true, 列表: 列表 };
}


/* ---------- 下载底层 ---------- */

// 用 Node 的 https/http 模块下载（比 fetch 更可控：跟随重定向 + 超时 + 代理）
function 下载用模块(url, 头, 重定向次数) {
  return new Promise((resolve) => {
    const 次数 = 重定向次数 || 0;
    if (次数 > 6) return resolve({ ok: false, 原因: "重定向次数过多" });
    let u;
    try { u = new URL(url); } catch (e) { return resolve({ ok: false, 原因: "下载地址不合法：" + url }); }
    const mod = u.protocol === "http:" ? http : https;
    const req = mod.get(url, { headers: 头, timeout: 下载超时毫秒 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        const 下 = res.headers.location.startsWith("http") ? res.headers.location : new URL(res.headers.location, url).toString();
        return resolve(下载用模块(下, 头, 次数 + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return resolve({ ok: false, 原因: "下载返回 HTTP " + res.statusCode });
      }
      const chunks = [];
      let len = 0;
      res.on("data", (d) => { len += d.length; chunks.push(d); });
      res.on("end", () => {
        const buf = Buffer.concat(chunks);
        if (buf.length < 1024) return resolve({ ok: false, 原因: "下载到的文件太小（" + buf.length + " 字节），已放弃" });
        resolve({ ok: true, 内容: buf });
      });
    });
    req.on("error", (e) => resolve({ ok: false, 原因: "下载出错：" + (e && e.message ? e.message : e) }));
    req.on("timeout", () => { req.destroy(); resolve({ ok: false, 原因: "下载超时（" + Math.round(下载超时毫秒 / 1000) + " 秒）" }); });
  });
}


/**
 * 测某个源的延迟（毫秒）与可用性
 *
 * 测的就是**这个源真正要走的那条下载 URL**（各源拼出来的 zip 地址），
 * 所以测出来的延迟与实际下载表现一致（有些镜像只放行下载路径，
 * 转发网页会被 403，所以不能拿网页地址去测）。
 *
 * @param {object} 源
 * @param {object} 发布信息（含 下载地址 / 资产id）
 */
export async function 测一个源(源, 发布) {
  const 地址 = 源.拼(发布.下载地址, 发布.资产id);
  const 头 = {
    "User-Agent": "Mozilla/5.0 (xjyl-ping)",
    "Accept": 源.需要资产id ? "application/octet-stream" : "*/*",
  };
  const t0 = Date.now();
  try {
    const ctrl = new AbortController();
    const 计时 = setTimeout(() => ctrl.abort(), 10000);
    // 先用 HEAD（最轻，只测建连 + 首字节）
    let res = null;
    try { res = await fetch(地址, { method: "HEAD", headers: 头, redirect: "follow", signal: ctrl.signal }); } catch (e) { /* 换 GET */ }
    if (!res || !res.ok) {
      // HEAD 不支持 → 退回 GET，拿到响应头就取消 body
      res = await fetch(地址, { headers: 头, redirect: "follow", signal: ctrl.signal });
    }
    clearTimeout(计时);
    const 毫秒 = Math.max(1, Date.now() - t0);
    if (!res.ok) return { 源: 源.名, 毫秒: 毫秒, 通: false, 说明: "HTTP " + res.status };
    try { res.body && res.body.cancel && res.body.cancel(); } catch (e) { /* ignore */ }
    return { 源: 源.名, 毫秒: 毫秒, 通: true, 说明: "可用" };
  } catch (e) {
    const m = e && e.message ? e.message : String(e);
    return { 源: 源.名, 毫秒: Date.now() - t0, 通: false, 说明: /abort/i.test(m) ? "超时" : "不通" };
  }
}


/**
 * 一键 Ping：并发测所有下载源，按延迟从低到高排序
 * @returns {Promise<Array<{源,毫秒,通,说明}>>}
 */
export async function 测所有源() {
  const 查 = await 查最新版本();
  if (!查.ok) {
    // 拿不到发布信息就退回用源表里的固定测速地址
    const 结果 = await Promise.all(下载源表.map(async (x) => {
      const t0 = Date.now();
      try {
        const ctrl = new AbortController();
        const 计时 = setTimeout(() => ctrl.abort(), 10000);
        const res = await fetch(x.测速, { headers: { "User-Agent": "Mozilla/5.0 (xjyl-ping)" }, redirect: "follow", signal: ctrl.signal });
        clearTimeout(计时);
        if (!res.ok) return { 源: x.名, 毫秒: Date.now() - t0, 通: false, 说明: "HTTP " + res.status };
        try { res.body && res.body.cancel && res.body.cancel(); } catch (e) { /* ignore */ }
        return { 源: x.名, 毫秒: Date.now() - t0, 通: true, 说明: "可用" };
      } catch (e) {
        return { 源: x.名, 毫秒: Date.now() - t0, 通: false, 说明: "不通" };
      }
    }));
    return 结果.sort((a, b) => (a.通 !== b.通) ? (a.通 ? -1 : 1) : a.毫秒 - b.毫秒);
  }
  const 结果 = await Promise.all(下载源表.map(x => 测一个源(x, 查)));
  return 结果.sort((a, b) => {
    if (a.通 !== b.通) return a.通 ? -1 : 1;
    return a.毫秒 - b.毫秒;
  });
}


/**
 * 按指定源下载 zip（**固定通道**：只走用户选定的那个源，不自动换源）
 *
 * 同一条源地址内部用 fetch 与 https 模块两条通道竞速，谁先成功用谁 ——
 * 两者请求的是同一个 URL，所以不会「偷偷换源」，只是同一条路上挑快的走法。
 *
 * @param {string} 源键
 * @param {object} 发布信息（含 下载地址 / 资产id）
 */
async function 下载zip单源(源键, 发布, 进度回调 = null) {
  const 源 = 取源(源键);
  if (!源) return { ok: false, 原因: "未知的下载源：" + 源键 };
  const 原始 = 发布.下载地址;
  const 地址 = 源.拼(原始, 发布.资产id);
  const 头 = {
    "User-Agent": "Mozilla/5.0 (xjyl-selfupdate)",
    "Accept": 源.需要资产id ? "application/octet-stream" : "*/*",
  };

  // 通道 A：fetch（带独立超时）
  const 通道A = (async () => {
    try {
      const ctrl = new AbortController();
      const 计时 = setTimeout(() => ctrl.abort(), 下载超时毫秒);
      const res = await fetch(地址, { headers: 头, redirect: "follow", signal: ctrl.signal });
      clearTimeout(计时);
      if (!res.ok) return { ok: false, 原因: "HTTP " + res.status };
      // 3.3.39：流式读取，按 Content-Length 实时上报下载字节进度（不再卡在固定阶段百分比）
      const 总 = Number(res.headers && res.headers.get("content-length")) || 0;
      let buf;
      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const 块 = [];
        let 已读 = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) { 块.push(Buffer.from(value)); 已读 += value.length; }
          if (typeof 进度回调 === "function") try { 进度回调(已读, 总); } catch (e) { /* ignore */ }
        }
        buf = Buffer.concat(块);
      } else {
        buf = Buffer.from(await res.arrayBuffer());
      }
      if (buf.length < 1024) return { ok: false, 原因: "内容过小（" + buf.length + " 字节）" };
      if (typeof 进度回调 === "function") try { 进度回调(buf.length, 总 || buf.length); } catch (e) { /* ignore */ }
      return { ok: true, 内容: buf, 通道: "fetch" };
    } catch (e) {
      return { ok: false, 原因: e && e.message ? e.message : String(e) };
    }
  })();

  // 通道 B：https 模块（跟随重定向，自带超时）—— 同一条源地址
  const 通道B = (async () => {
    const r = await 下载用模块(地址, 头, 0);
    return r.ok ? { ok: true, 内容: r.内容, 通道: "https" } : r;
  })();

  const 胜 = await Promise.race([通道A, 通道B]);
  if (胜.ok) return { ok: true, 内容: 胜.内容, 源: 源.名, 通道: 胜.通道 };

  // 通道 C：代理隧道 —— 服务器必须走代理才能出网时的唯一出路
  // （宿主自己的在线更新就走代理，插件以前完全绕过它，于是宿主能下、插件不能下）
  if (有代理()) {
    try {
      const buf = await 代理下载(地址, 头, 60000);
      if (buf.length >= 1024) return { ok: true, 内容: buf, 源: 源.名, 通道: "代理" };
      return { ok: false, 原因: "代理返回内容过小（" + buf.length + " 字节）" };
    } catch (e) {
      return { ok: false, 原因: "代理失败：" + String((e && e.message) || e).slice(0, 60) };
    }
  }
  return { ok: false, 原因: String(胜.原因 || "").slice(0, 80) || "下载失败" };
}


/**
 * 下载 zip（**首选源优先，失败按顺序降级到其他源**）
 *
 * 为什么还要降级：公共镜像对新发布的文件经常有**同步延迟** —— 实测 catmak 对刚发的
 *   版本返回 404，而同一版本 gh-proxy 正常。死守单一源就会出现「有网络却更新不了」。
 * 用**顺序**而不是并行：并行容易卡在慢源上，也会让人以为「选了 A 却偷偷走 B」。
 * 试了哪些、最后用哪个，都如实报给主人。
 */
export async function 下载zip(源键, 发布, 进度回调 = null) {
  const 首选 = 取源(源键);
  if (!首选) return { ok: false, 原因: "未知的下载源：" + 源键 };
  const 顺序 = [首选].concat(下载源表.filter((x) => x.键 !== 首选.键));
  const 试过 = [];
  for (const 源 of 顺序) {
    const r = await 下载zip单源(源.键, 发布, 进度回调);
    if (r.ok) {
      const 换过 = 源.键 !== 首选.键;
      return {
        ...r,
        换过源: 换过,
        首选源: 首选.名,
        试过: 试过,
        提示: 换过
          ? "首选源「" + 首选.名 + "」不可用（" + (试过[0] ? 试过[0].原因 : "") + ")，已自动改用「" + 源.名 + "」"
          : "",
      };
    }
    试过.push({ 源: 源.名, 原因: String(r.原因 || "").slice(0, 50) });
  }
  return {
    ok: false,
    原因: "所有下载源都失败了：\n" + 试过.map((x) => "· " + x.源 + "：" + x.原因).join("\n"),
    试过: 试过,
  };
}


/**
 * 校验解压内容：必须含 index.mjs 与 package.json，且 package.json 版本与宣称一致
 */
/* 3.5.0：包里可能带 GF-plugin-xjyl/ 前缀（解压出同名文件夹），统一剥掉；
 * 旧的无前缀包原样保留 → 新旧包都能装。 */
export const 包前缀 = "GF-plugin-xjyl/";
export function 剥包前缀(名) {
  let n = String(名 === undefined || 名 === null ? "" : 名).replace(/\\/g, "/").replace(/^\.?\//, "");
  if (n.toLowerCase().startsWith(包前缀.toLowerCase())) n = n.slice(包前缀.length);
  return n;
}
export function 标准化条目(条目) {
  const out = new Map();
  try {
    for (const [k, v] of 条目) {
      const n = 剥包前缀(k);
      if (!n) continue;
      out.set(n, v);
    }
  } catch (e) { return 条目; }
  return out;
}

export function 校验包(条目原, 期望版本) {
  const 条目 = 标准化条目(条目原);
  const index = 条目.get("index.mjs");
  const pkg = 条目.get("package.json");
  if (!index) return { ok: false, 原因: "压缩包里没有 index.mjs，不是有效的插件包" };
  if (!pkg) return { ok: false, 原因: "压缩包里没有 package.json，已放弃（防止装到坏包）" };
  let 版本号 = "";
  try { 版本号 = String(JSON.parse(pkg.toString("utf8")).version || ""); } catch (e) {
    return { ok: false, 原因: "package.json 解析失败，已放弃" };
  }
  if (期望版本 && 版本号 !== 期望版本) {
    return { ok: false, 原因: "包内版本（" + 版本号 + "）与 Release 标注（" + 期望版本 + "）不一致，已放弃" };
  }
  return { ok: true, 版本: 版本号 };
}


/** 备份插件目录（保留最近 N 份） */
export function 备份插件目录(插件目录) {
  const 父 = path.dirname(插件目录);
  const 名 = path.basename(插件目录);
  const 戳 = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const 备份 = path.join(父, 名 + ".bak-" + 戳);
  try {
    fs.cpSync(插件目录, 备份, { recursive: true, force: true });
  } catch (e) {
    return { ok: false, 原因: "备份失败：" + e.message, 路径: "" };
  }
  try {
    const 旧的 = fs.readdirSync(父).filter(x => x.startsWith(名 + ".bak-")).sort();
    while (旧的.length > 备份保留数) {
      fs.rmSync(path.join(父, 旧的.shift()), { recursive: true, force: true });
    }
  } catch (e) { /* 清理失败不影响更新 */ }
  return { ok: true, 路径: 备份 };
}


/** 覆盖安装：逐文件写入插件目录（不删除本地多余文件） */
export function 覆盖安装(条目原, 插件目录) {
  const 条目 = 标准化条目(条目原);
  let 写了 = 0;
  for (const [名, 内容] of 条目) {
    const 目标 = path.join(插件目录, 名);
    const 相对 = path.relative(插件目录, 目标);
    if (相对.startsWith("..") || path.isAbsolute(相对)) continue;   // 防穿越
    fs.mkdirSync(path.dirname(目标), { recursive: true });
    fs.writeFileSync(目标, 内容);
    写了 += 1;
  }
  return 写了;
}


/** 从某个插件目录读 package.json 版本号（读不到返回空串） */
export function 读包版本(目录) {
  try {
    const raw = fs.readFileSync(path.join(目录, "package.json"), "utf8");
    return String(JSON.parse(raw).version || "");
  } catch (e) { return ""; }
}


/**
 * 执行更新（下载 → 校验 → 备份 → 覆盖 → 回读校验）
 * @param {string} 插件目录   当前运行的插件目录（ctx.pluginPath）
 * @param {string} 目标版本   为空 = 最新版；指定则精确装到那个版本
 * @param {string} 源键       下载源
 * @param {string} 源目录     安装源目录（plugins/<id>）。宿主重载时**会从这里强制覆盖
 *                            到 plugins_two 运行副本**，所以只写运行副本会被覆盖回去 —— 必须两边都写。
 * 不含重载 —— 重载由调用方在回复消息之后做（否则消息发不出去）。
 */
/* 3.5.0：更新前的方向/通道拦截（纯函数，便于测试）
 * 返回 null = 放行；否则返回失败结果对象。 */
export function 检查更新拦截(目标版本, 当前版本, 允许预发布) {
  const 目 = String(目标版本 || "").replace(/^v/i, "");
  if (!目) return null;
  if (比较版本(目, 当前版本) < 0) {
    return { ok: false, 阶段: "版本回退", 原因: "不支持回退版本（当前 v" + 当前版本 + "，目标 v" + 目 + "）。如需降级请手动安装旧包。" };
  }
  if (是预发布(目) && !允许预发布) {
    return {
      ok: false, 阶段: "预发布确认", 需要预发布确认: true, 版本: 目, 通道: "prerelease",
      原因: "v" + 目 + " 是预发布版本（含未完全验证的新功能）。确认承担风险后再安装。",
    };
  }
  return null;
}

/* 3.5.2：数据包版本标记（记录"已安装的数据包版本"，存在运行数据目录，不进发布包） */
export function 读数据包版本标记(ctx) {
  try {
    const p = path.join(String(ctx.dataPath || ""), "系统", "数据包版本.json");
    if (!fs.existsSync(p)) return "";
    return String(JSON.parse(fs.readFileSync(p, "utf8")).版本 || "");
  } catch (e) { return ""; }
}
export function 写数据包版本标记(ctx, 版本) {
  try {
    const dir = path.join(String(ctx.dataPath || ""), "系统");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "数据包版本.json"), JSON.stringify({ 版本: String(版本 || ""), 时间: Date.now() }, null, 2), "utf8");
    return true;
  } catch (e) { return false; }
}

/* 3.5.0：数据包安装（只更新 data/默认资源/image）
 * 安全性：只写「不存在的文件」，绝不覆盖用户已改过的 data；返回跳过的文件数供提示。
 * 复用下载/解压/剥前缀；签名门禁与代码包一致。 */
export async function 安装数据包(插件目录, 目标版本, 源键, 允许无签名 = false, 进度回调 = null, 允许预发布 = false) {
  const 报进度 = (阶段, 说明, 值) => {
    if (typeof 进度回调 !== "function") return;
    try { 进度回调({ 阶段: 阶段, 进度: 值 !== undefined ? 值 : (更新阶段进度[阶段] || 0), 说明: 说明 || 阶段, 时间: Date.now() }); } catch (e) { /* ignore */ }
  };
  报进度("检查版本", "正在查询数据包", 10);
  const 查 = await 查发布(目标版本);
  if (!查.ok) return { ok: false, 阶段: "查版本", 原因: 查.原因 };
  if (!查.有数据包) return { ok: false, 阶段: "查版本", 原因: "v" + 查.版本 + " 没有数据包（早期版本无图资源包）" };
  // 3.5.3：数据包只补缺失、不覆盖已有文件 —— 不套用代码包的「版本回退拦截」。
  //   （预发布插件 + 最新正式数据包是正常组合，旧逻辑会误判为降级而拒绝。）
  //   仅保留预发布风险确认；签名门禁照旧。
  if (是预发布(查.版本) && !允许预发布) {
    return {
      ok: false, 阶段: "预发布确认", 需要预发布确认: true, 版本: 查.版本, 通道: "prerelease",
      原因: "v" + 查.版本 + " 是预发布数据包，含未完全验证的新功能。确认承担风险后再安装。",
    };
  }
  报进度("签名验证", "正在验证官方签名", 20);
  const 签名 = 查.签名 || await 验证官方签名(查.版本);
  if (!签名.官方已验证 && !允许无签名) {
    return { ok: false, 阶段: "签名验证", 需要风险确认: true, 签名, 原因: 签名.原因 + "。如仍要安装，请确认承担风险后继续。" };
  }
  const 伪发布 = { 下载地址: 查.数据下载地址, 资产id: 查.数据资产id };
  // 3.5.2：下载按字节上报进度（45%→58%），数据包 20+MB 时不再无反馈
  const 下载进度 = (已读, 总) => {
    const 比例 = 总 > 0 ? Math.min(1, 已读 / 总) : 0;
    报进度("下载", "已下载 " + Math.round(比例 * 100) + "%（" + Math.round(已读 / 1048576 * 10) / 10 + "/" + Math.round(总 / 1048576 * 10) / 10 + "MB）", 45 + Math.floor(13 * 比例));
  };
  const 下 = await 下载zip(源键, 伪发布, 下载进度);
  if (!下.ok) return { ok: false, 阶段: "下载", 原因: 下.原因 || "下载失败" };
  报进度("解压", "正在解压数据包", 58);
  let 解;
  try { 解 = 解压到内存(下.内容); } catch (e) { return { ok: false, 阶段: "解压", 原因: "解压失败：" + (e && e.message ? e.message : String(e)) }; }
  if (!解 || !解.ok) return { ok: false, 阶段: "解压", 原因: (解 && 解.原因) || "解压失败" };
  const 条目 = 解.条目;
  报进度("安装", "正在写入文件", 90);
  let 写 = 0, 跳过 = 0;
  const 跳过示例 = [];
  try {
    for (const [名, 内容] of 条目) {
      const n = 剥包前缀(名);
      if (!n || n.endsWith("/")) continue;              // 目录条目跳过
      const 目标 = path.join(插件目录, n);
      const 相对 = path.relative(插件目录, 目标);
      if (相对.startsWith("..") || path.isAbsolute(相对)) continue;   // 防路径穿越
      if (fs.existsSync(目标)) {
        跳过 += 1;
        if (跳过示例.length < 5) 跳过示例.push(n);
        continue;                                        // 只写不存在，保护用户自定义
      }
      fs.mkdirSync(path.dirname(目标), { recursive: true });
      fs.writeFileSync(目标, 内容);
      写 += 1;
    }
  } catch (e) {
    return { ok: false, 阶段: "安装", 原因: "写盘失败：" + (e && e.message ? e.message : String(e)), 写入: 写, 跳过: 跳过 };
  }
  报进度("完成", "数据包安装完成", 100);
  return { ok: true, 阶段: "完成", 版本: 查.版本, 写入: 写, 跳过: 跳过, 跳过示例: 跳过示例, 签名 };
}

export async function 执行更新(插件目录, 目标版本, 源键, 源目录, 允许无签名 = false, 进度回调 = null, 允许预发布 = false) {
  // 3.3.34：进度回调接收 {阶段, 进度, 说明}；webui 用它写状态文件供前端轮询。
  const 报进度 = (阶段, 说明) => {
    if (typeof 进度回调 !== "function") return;
    try { 进度回调({ 阶段: 阶段, 进度: 更新阶段进度[阶段] || 0, 说明: 说明 || 阶段, 时间: Date.now() }); } catch (e) { /* 忽略 */ }
  };
  报进度("检查版本", "正在查询 GitHub 最新版本");
  const 查 = await 查发布(目标版本);
  if (!查.ok) return { ok: false, 阶段: "查版本", 原因: 查.原因 };
  if (目标版本 && 查.版本 !== String(目标版本).replace(/^v/, "")) {
    return { ok: false, 阶段: "查版本", 原因: "版本不匹配（想要 v" + 目标版本 + "，GitHub 返回 v" + 查.版本 + "）" };
  }
  // 3.5.0：方向/通道拦截（不支持回退 + 预发布每次确认）
  const 拦截 = 检查更新拦截(查.版本, 版本, 允许预发布);
  if (拦截) return 拦截;
  报进度("签名验证", "正在验证官方签名");
  // 3.3.27 签名门禁：必须在下载之前！无官方签名且用户未显式同意 → 直接拒绝，不下载不落盘。
  const 签名 = 查.签名 || await 验证官方签名(查.版本);
  if (!签名.官方已验证 && !允许无签名) {
    return {
      ok: false, 阶段: "签名验证", 需要风险确认: true, 签名,
      原因: 签名.原因 + "。如仍要安装，请确认承担风险后继续。",
    };
  }
  // 3.3.39：下载阶段用字节进度把 45%→58% 平滑推进，不再停在 45% 直到成功
  const 下载百分 = 45, 下载跨度 = 更新阶段进度.解压 - 下载百分;
  const 上次上报 = { 值: -1 };
  const 下载进度回调 = (已读, 总) => {
    const 比例 = 总 > 0 ? Math.min(1, 已读 / 总) : 0;
    const 值 = 下载百分 + Math.floor(下载跨度 * 比例);
    if (值 === 上次上报.值) return;   // 去重，避免高频写盘
    上次上报.值 = 值;
    if (typeof 进度回调 === "function") {
      try { 进度回调({ 阶段: "下载", 进度: 值, 说明: "正在下载更新包 " + (总 > 0 ? Math.floor(比例 * 100) + "%" : fmtBytes(已读)), 时间: Date.now() }); } catch (e) { /* ignore */ }
    }
  };
  报进度("下载", "正在下载更新包（约几秒到几十秒）");
  const 下 = await 下载zip(源键, 查, 下载进度回调);
  if (!下.ok) return { ok: false, 阶段: "下载", 原因: 下.原因 };
  报进度("解压", "正在解压校验更新包");
  const 解 = 解压到内存(下.内容);
  if (!解.ok) return { ok: false, 阶段: "解压", 原因: 解.原因 };
  报进度("校验", "正在校验包内容与版本号");
  const 校 = 校验包(解.条目, 查.版本);
  if (!校.ok) return { ok: false, 阶段: "校验", 原因: 校.原因 };

  // 要写的目录：源目录（宿主重载的复制来源）+ 运行副本（当前正在跑的）
  const 目标目录组 = [];
  const 源可用 = 源目录 && fs.existsSync(源目录);
  if (源可用) 目标目录组.push({ 角色: "源目录", 路径: 源目录 });
  if (!源可用 || path.resolve(源目录) !== path.resolve(插件目录)) {
    目标目录组.push({ 角色: "运行副本", 路径: 插件目录 });
  }

  报进度("备份", "正在备份当前插件目录");
  const 备份组 = [];
  for (const d of 目标目录组) {
    const 备 = 备份插件目录(d.路径);
    if (!备.ok) return { ok: false, 阶段: "备份", 原因: 备.原因 + "（" + d.角色 + "）" };
    备份组.push({ 角色: d.角色, 路径: 备.路径 });
  }

  报进度("安装", "正在写入新版本文件");
  const 写入组 = [];
  try {
    for (const d of 目标目录组) {
      写入组.push({ 角色: d.角色, 路径: d.路径, 写了: 覆盖安装(解.条目, d.路径) });
    }
  } catch (e) {
    return { ok: false, 阶段: "覆盖", 原因: "写入失败：" + e.message + "（备份见 " + (备份组[0] && 备份组[0].路径) + "）" };
  }

  报进度("回读校验", "正在回读磁盘版本确认生效");
  // 写后回读：确认磁盘上的版本号真的变成了目标版本（这是「更新到底有没有生效」的硬证据）
  const 回读 = 目标目录组.map((d) => ({ 角色: d.角色, 路径: d.路径, 版本: 读包版本(d.路径) }));
  const 没写对 = 回读.filter((x) => x.版本 !== 校.版本);
  if (没写对.length) {
    return {
      ok: false,
      阶段: "回读校验",
      原因: "写入后磁盘版本没对上（期望 v" + 校.版本 + "，实际 " +
        没写对.map((x) => x.角色 + " v" + (x.版本 || "未知")).join(" / ") + "）",
    };
  }

  报进度("完成", "更新完成，即将重载");
  return {
    ok: true,
    旧版本: 版本,
    新版本: 校.版本,
    备份: 备份组.map((x) => x.角色 + "：" + x.路径).join("\n"),
    写了: 写入组.reduce((a, x) => a + x.写了, 0),
    写入: 写入组,
    回读: 回读,
    标题: 查.标题,
    页面: 查.页面,
    源: 下.源 || "",
    签名: 签名,
    风险已确认: !签名.官方已验证 && !!允许无签名,
  };
}
