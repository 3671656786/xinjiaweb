// src/tools/media/bili-session.ts
import { createHash } from "node:crypto";

// src/tools/media/http-utils.ts
var DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/103.0.0.0 Safari/537.36";
var EDGE_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0";
var FETCH_TIMEOUT_MS = 15e3;
var PAGE_TIMEOUT_MS = 2e4;
function fetchWithTimeout(url, init = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const timer = AbortSignal.timeout(timeoutMs);
  if (!init.signal) return fetch(url, { ...init, signal: timer });
  const ctrl = new AbortController();
  const forward = () => ctrl.abort();
  init.signal.addEventListener("abort", forward, { once: true });
  timer.addEventListener("abort", forward, { once: true });
  return fetch(url, { ...init, signal: ctrl.signal }).finally(() => {
    init.signal?.removeEventListener("abort", forward);
  });
}
async function fetchWithConnectTimeout(url, init = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("\u4E0A\u6E38\u8FDE\u63A5\u8D85\u65F6")), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}
function createDeadline(ms) {
  const end = Date.now() + ms;
  return {
    expired: () => Date.now() >= end,
    leftMs: () => Math.max(0, end - Date.now())
  };
}
async function fetchText(url, init = {}, userAgent = DEFAULT_USER_AGENT) {
  const headers = new Headers(init.headers);
  if (!headers.has("User-Agent")) {
    headers.set("User-Agent", userAgent);
  }
  const res = await fetchWithTimeout(url, {
    ...init,
    headers,
    redirect: init.redirect ?? "follow"
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.text();
}
async function followRedirect(url, userAgent = DEFAULT_USER_AGENT, isAllowed) {
  if (!isAllowed) {
    const res = await fetchWithTimeout(url, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": userAgent }
    });
    return res.url || url;
  }
  const r = await fetchFollowingAllowedRedirects({
    url,
    headers: { "User-Agent": userAgent },
    isAllowed,
    maxRedirects: 5,
    timeoutMs: PAGE_TIMEOUT_MS
  });
  if (!r.ok) throw new Error(r.message);
  r.response.body?.cancel().catch(() => {
  });
  return r.url;
}
function cleanUrlTail(url) {
  return url.replace(/[^\w\-./?=&:#]+$/u, "");
}
function isAllowedDomain(url, allowedDomains) {
  const cleaned = cleanUrlTail(String(url || ""));
  if (!cleaned) return false;
  let host;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    host = parsed.hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!host) return false;
  return allowedDomains.some((allowed) => {
    const domain = String(allowed || "").trim().toLowerCase().replace(/^\./, "");
    return Boolean(domain) && (host === domain || host.endsWith(`.${domain}`));
  });
}
async function fetchFollowingAllowedRedirects(opts) {
  const maxRedirects = opts.maxRedirects ?? 4;
  let current = opts.url;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!opts.isAllowed(current)) {
      return { ok: false, status: 403, message: `\u8BE5\u57DF\u540D\u4E0D\u5141\u8BB8\u4EE3\u7406\u4E0B\u8F7D\uFF1A${hostnameOf(current)}` };
    }
    let res;
    try {
      res = await fetchWithConnectTimeout(
        current,
        {
          method: opts.method ?? "GET",
          redirect: "manual",
          headers: opts.headers ?? {}
        },
        opts.timeoutMs
      );
    } catch (e) {
      return { ok: false, status: 502, message: e instanceof Error ? e.message : "\u62C9\u53D6\u8D44\u6E90\u5931\u8D25" };
    }
    const location = res.headers.get("location");
    const isRedirect = [301, 302, 303, 307, 308].includes(res.status) && Boolean(location);
    if (!isRedirect) return { ok: true, response: res, url: current };
    res.body?.cancel().catch(() => {
    });
    let next;
    try {
      next = new URL(String(location), current).toString();
    } catch {
      return { ok: false, status: 502, message: "\u4E0A\u6E38\u8FD4\u56DE\u4E86\u65E0\u6CD5\u89E3\u6790\u7684\u8DF3\u8F6C\u5730\u5740" };
    }
    if (!opts.isAllowed(next)) {
      return {
        ok: false,
        status: 403,
        message: `\u8DF3\u8F6C\u76EE\u6807\u4E0D\u5728\u767D\u540D\u5355\uFF1A${hostnameOf(next)}`
      };
    }
    current = next;
  }
  return { ok: false, status: 502, message: "\u91CD\u5B9A\u5411\u6B21\u6570\u8FC7\u591A" };
}
function hostnameOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return String(url).slice(0, 60);
  }
}
function extractBalancedJsonFrom(html, marker) {
  const startIdx = html.indexOf(marker);
  if (startIdx < 0) return null;
  const eqIdx = html.indexOf("=", startIdx);
  if (eqIdx < 0) return null;
  const braceStart = html.indexOf("{", eqIdx);
  if (braceStart < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  let quote = "";
  for (let i = braceStart; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === quote) inString = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return html.slice(braceStart, i + 1);
      }
    }
  }
  return null;
}

// src/tools/media/bili-session.ts
var BILI_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var API = "https://api.bilibili.com";
var HOME = "https://www.bilibili.com/";
var SESSION_TTL_MS = 6 * 60 * 60 * 1e3;
var SESSION_FAIL_TTL_MS = 60 * 1e3;
var WBI_KEY_TTL_MS = 20 * 60 * 1e3;
var MIXIN_KEY_ENC_TAB = [
  46,
  47,
  18,
  2,
  53,
  8,
  23,
  32,
  15,
  50,
  10,
  31,
  58,
  3,
  45,
  35,
  27,
  43,
  5,
  49,
  33,
  9,
  42,
  19,
  29,
  28,
  14,
  39,
  12,
  38,
  41,
  13,
  37,
  48,
  7,
  16,
  24,
  55,
  40,
  11,
  26,
  54,
  1,
  34,
  21,
  52,
  30,
  60,
  20,
  51,
  17,
  25,
  44,
  6,
  57,
  4,
  36,
  22,
  59,
  0,
  61,
  56,
  31,
  62,
  63
];
var session = null;
var sessionPending = null;
var wbiKeys = null;
var wbiPending = null;
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function browserHeaders(cookie) {
  const headers = {
    "User-Agent": BILI_USER_AGENT,
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    Referer: HOME,
    Origin: "https://www.bilibili.com",
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-site"
  };
  if (cookie) headers.Cookie = cookie;
  return headers;
}
async function loadSession() {
  const now = Date.now();
  if (session) {
    const ttl = session.ok ? SESSION_TTL_MS : SESSION_FAIL_TTL_MS;
    if (now - session.fetchedAt < ttl) return session;
  }
  if (sessionPending) return sessionPending;
  sessionPending = (async () => {
    const override = (process.env.BILI_COOKIE || "").trim();
    if (override) {
      return { cookie: override, ok: true, fetchedAt: now };
    }
    try {
      const raw = await fetchText(
        `${API}/x/frontend/finger/spi`,
        { headers: browserHeaders("") },
        BILI_USER_AGENT
      );
      const json = JSON.parse(raw);
      const b3 = String(json.data?.b_3 ?? "").trim();
      const b4 = String(json.data?.b_4 ?? "").trim();
      if (!b3 && !b4) return { cookie: "", ok: false, fetchedAt: Date.now() };
      const parts = [`b_nut=${Math.floor(Date.now() / 1e3)}`];
      if (b3) parts.push(`buvid3=${b3}`);
      if (b4) parts.push(`buvid4=${b4}`);
      return { cookie: parts.join("; "), ok: true, fetchedAt: Date.now() };
    } catch {
      return { cookie: "", ok: false, fetchedAt: Date.now() };
    }
  })().finally(() => {
    sessionPending = null;
  });
  session = await sessionPending;
  return session;
}
function fileKey(url) {
  return String(url || "").split("/").pop()?.split(".")[0] ?? "";
}
async function loadWbiKeys() {
  const now = Date.now();
  if (wbiKeys && now - wbiKeys.fetchedAt < WBI_KEY_TTL_MS) return wbiKeys;
  if (wbiPending) return wbiPending;
  wbiPending = (async () => {
    try {
      const s = await loadSession();
      const raw = await fetchText(
        `${API}/x/web-interface/nav`,
        { headers: browserHeaders(s.cookie) },
        BILI_USER_AGENT
      );
      const json = JSON.parse(raw);
      const imgKey = fileKey(json.data?.wbi_img?.img_url ?? "");
      const subKey = fileKey(json.data?.wbi_img?.sub_url ?? "");
      if (!imgKey || !subKey) return null;
      wbiKeys = { imgKey, subKey, fetchedAt: Date.now() };
      return { imgKey, subKey };
    } catch {
      return null;
    }
  })().finally(() => {
    wbiPending = null;
  });
  return wbiPending;
}
function mixinKey(orig) {
  return MIXIN_KEY_ENC_TAB.map((n) => orig[n] ?? "").join("").slice(0, 32);
}
function signWbi(url, imgKey, subKey) {
  const u = new URL(url);
  const params = [...u.searchParams.entries()];
  params.push(["wts", String(Math.floor(Date.now() / 1e3))]);
  params.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const query = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v.replace(/[!'()*]/g, ""))}`).join("&");
  const wRid = createHash("md5").update(query + mixinKey(imgKey + subKey)).digest("hex");
  return `${u.origin}${u.pathname}?${query}&w_rid=${wRid}`;
}
function isRiskBlocked(e) {
  const msg = e instanceof Error ? e.message : String(e);
  return /HTTP (412|429)/.test(msg);
}
function resetBiliSession() {
  session = null;
  wbiKeys = null;
}
async function biliFetchText(url, opts = {}) {
  const wantSign = opts.sign !== false;
  const run = async () => {
    const s = await loadSession();
    let target = url;
    if (wantSign && url.includes("/wbi/")) {
      const keys = await loadWbiKeys();
      if (keys) target = signWbi(url, keys.imgKey, keys.subKey);
    }
    return fetchText(target, { headers: browserHeaders(s.cookie) }, BILI_USER_AGENT);
  };
  try {
    return await run();
  } catch (e) {
    if (!isRiskBlocked(e)) throw e;
    resetBiliSession();
    await sleep(400);
    return await run();
  }
}
function isRiskCode(code) {
  return code === -352 || code === -412;
}
async function biliGetJson(url) {
  const parse9 = (text) => JSON.parse(text);
  const first = parse9(await biliFetchText(url));
  if (!isRiskCode(first.code)) return first;
  resetBiliSession();
  await sleep(600);
  const second = parse9(await biliFetchText(url));
  if (!isRiskCode(second.code) || !url.includes("/wbi/")) return second;
  const third = parse9(await biliFetchText(url, { sign: false }));
  return third;
}
async function biliFollowRedirect(url, isAllowed) {
  const run = async () => {
    const s = await loadSession();
    const r = await fetchFollowingAllowedRedirects({
      url,
      headers: browserHeaders(s.cookie),
      isAllowed,
      maxRedirects: 5,
      timeoutMs: PAGE_TIMEOUT_MS
    });
    if (!r.ok) throw new Error(r.message);
    const status = r.response.status;
    r.response.body?.cancel().catch(() => {
    });
    if (status >= 400) throw new Error(`HTTP ${status}`);
    return r.url;
  };
  try {
    return await run();
  } catch (e) {
    if (!isRiskBlocked(e)) throw e;
    resetBiliSession();
    await sleep(400);
    return await run();
  }
}

// src/tools/media/blbl.ts
function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds % 3600 / 60);
  const s = seconds % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}
function formatPubDate(ts) {
  const d = new Date(ts * 1e3);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
function stripHtml(s) {
  return String(s || "").replace(/<[^>]*>/g, "").trim();
}
function findBv(text) {
  return text.match(/BV[a-zA-Z0-9]{10}/i)?.[0] ?? null;
}
function findAv(text) {
  return text.match(/(?:^|[^\w])av(\d{1,12})(?!\d)/i)?.[1] ?? null;
}
function findEp(text) {
  return text.match(/(?:^|[^\w])ep(\d{1,10})(?!\d)/i)?.[1] ?? null;
}
function findSs(text) {
  return text.match(/(?:^|[^\w])ss(\d{1,10})(?!\d)/i)?.[1] ?? null;
}
function findOpus(text) {
  return text.match(/\/opus\/(\d{6,25})/i)?.[1] ?? null;
}
function isBiliUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "b23.tv" || host === "bilibili.com" || host.endsWith(".bilibili.com");
  } catch {
    return false;
  }
}
async function fetchPlayUrl(bvid, cid, pgc) {
  const attempts = pgc ? ["bvid=%s&cid=%s&qn=80&fnval=0&fourk=1&platform=html5", "bvid=%s&cid=%s&platform=html5"] : [
    "bvid=%s&cid=%s&fnval=0&qn=80&fourk=1",
    "bvid=%s&cid=%s&fnval=1&qn=80&fourk=1",
    "gaia_source=view-card&fnval=4048&platform=html5&bvid=%s&cid=%s"
  ];
  const base = pgc ? "https://api.bilibili.com/pgc/player/web/playurl" : "https://api.bilibili.com/x/player/wbi/playurl";
  for (const tpl of attempts) {
    const query = tpl.replace("%s", bvid).replace("%s", String(cid));
    try {
      const json = await biliGetJson(`${base}?${query}`);
      const durl = (json.data ?? json.result)?.durl?.[0];
      if (durl?.url) return { url: durl.url, length: durl.length, size: durl.size };
    } catch {
    }
  }
  return null;
}
async function lookupAv(aid) {
  const json = await biliGetJson(
    `https://api.bilibili.com/x/web-interface/view?aid=${encodeURIComponent(aid)}`
  );
  return json.code === 0 && json.data?.bvid ? json.data.bvid : null;
}
async function parsePgc(ep, ss) {
  const query = ep ? `ep_id=${encodeURIComponent(ep)}` : `season_id=${encodeURIComponent(String(ss))}`;
  const json = await biliGetJson(`https://api.bilibili.com/pgc/view/web/season?${query}`);
  const result = json.result;
  if (json.code !== 0 || !result?.episodes?.length) {
    return { \u72B6\u6001\u7801: 403, \u6D88\u606F: json.message || "\u756A\u5267\u4FE1\u606F\u83B7\u53D6\u5931\u8D25\uFF08\u53EF\u80FD\u9700\u8981\u5927\u4F1A\u5458\u6216\u5730\u533A\u53D7\u9650\uFF09", \u6570\u636E: null };
  }
  const episode = (ep ? result.episodes.find((e) => String(e.id) === ep) : void 0) ?? result.episodes[0];
  if (!episode.bvid || !episode.cid) {
    return { \u72B6\u6001\u7801: 403, \u6D88\u606F: "\u8BE5\u5267\u96C6\u6CA1\u6709\u53EF\u7528\u7684\u64AD\u653E\u4FE1\u606F\uFF08\u53EF\u80FD\u9700\u8981\u5927\u4F1A\u5458\uFF09", \u6570\u636E: null };
  }
  const play = await fetchPlayUrl(episode.bvid, episode.cid, true);
  if (!play) {
    return { \u72B6\u6001\u7801: 403, \u6D88\u606F: "\u83B7\u53D6\u64AD\u653E\u5730\u5740\u5931\u8D25\uFF08\u8BE5\u5267\u96C6\u53EF\u80FD\u9700\u8981\u5927\u4F1A\u5458\u6216\u5DF2\u4E0B\u67B6\uFF09", \u6570\u636E: null };
  }
  const \u65F6\u957F\u79D2 = episode.duration ? Math.round(episode.duration / 1e3) : 0;
  const \u5927\u5C0F = play.size != null ? Math.round(play.size / (1024 * 1024) * 100) / 100 : 0;
  const \u6807\u9898 = [result.title, episode.title, episode.long_title].filter(Boolean).join(" \xB7 ");
  const stat = result.stat ?? {};
  const tags = [result.type_name, ...(result.styles ?? []).map((s) => s.name)].map((t) => String(t || "").trim()).filter(Boolean);
  return {
    \u72B6\u6001\u7801: 200,
    \u6D88\u606F: "\u83B7\u53D6\u6210\u529F",
    \u6570\u636E: {
      \u89C6\u9891\u6807\u9898: \u6807\u9898,
      \u89C6\u9891\u5C01\u9762: episode.cover || result.cover || "",
      \u53D1\u5E03\u65F6\u95F4: episode.pub_time ? formatPubDate(episode.pub_time) : result.pubdate ? formatPubDate(result.pubdate) : "\u672A\u77E5",
      \u89C6\u9891\u63CF\u8FF0: stripHtml(result.evaluate ?? "") || "\u65E0\u63CF\u8FF0",
      \u89C6\u9891\u94FE\u63A5: play.url.replace(/\\/g, ""),
      \u89C6\u9891\u65F6\u957F: formatDuration(\u65F6\u957F\u79D2),
      \u89C6\u9891\u65F6\u957F\u79D2: \u65F6\u957F\u79D2,
      \u89C6\u9891\u5927\u5C0F: `${\u5927\u5C0F}MB`,
      \u64AD\u653E\u6B21\u6570: num(stat.views),
      \u5F39\u5E55\u6570\u91CF: num(stat.danmaku),
      \u70B9\u8D5E\u6570\u91CF: num(stat.likes),
      \u6295\u5E01\u6570\u91CF: num(stat.coins),
      \u6536\u85CF\u6570\u91CF: num(stat.favorite),
      \u5206\u4EAB\u6570\u91CF: num(stat.share),
      \u8BC4\u8BBA\u6570\u91CF: num(stat.reply),
      \u6807\u7B7E: [...new Set(tags)]
    }
  };
}
async function fetchOpusFromPage(opusId) {
  const html = await biliFetchText(
    `https://www.bilibili.com/opus/${encodeURIComponent(opusId)}`
  );
  const keyIdx = html.indexOf('"pics":');
  if (keyIdx === -1) return null;
  const start = html.indexOf("[", keyIdx);
  if (start === -1) return null;
  let depth = 0;
  let end = -1;
  for (let i = start; i < html.length; i++) {
    if (html[i] === "[") depth++;
    else if (html[i] === "]") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) return null;
  try {
    const arr = JSON.parse(html.slice(start, end + 1));
    const pics = arr.map((p) => String(p?.url ?? "")).filter(Boolean);
    if (!pics.length) return null;
    const title = stripHtml(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "") || "B\u7AD9\u56FE\u6587\u52A8\u6001";
    return { pics, title };
  } catch {
    return null;
  }
}
async function parseOpus(opusId) {
  const json = await biliGetJson(
    `https://api.bilibili.com/x/polymer/web-dynamic/v1/detail?timezone_offset=-480&id=${encodeURIComponent(opusId)}&features=itemOpusStyle`
  );
  const item = json.data?.item;
  if (json.code !== 0 || !item) {
    const fromPage = await fetchOpusFromPage(opusId).catch(() => null);
    if (fromPage) {
      return {
        \u72B6\u6001\u7801: 200,
        \u6D88\u606F: "\u83B7\u53D6\u6210\u529F",
        \u6570\u636E: {
          \u89C6\u9891\u6807\u9898: fromPage.title,
          \u89C6\u9891\u5C01\u9762: fromPage.pics[0] ?? "",
          \u53D1\u5E03\u65F6\u95F4: "\u672A\u77E5",
          \u89C6\u9891\u63CF\u8FF0: "\u65E0\u63CF\u8FF0",
          \u89C6\u9891\u94FE\u63A5: "",
          \u89C6\u9891\u65F6\u957F: "00:00:00",
          \u89C6\u9891\u65F6\u957F\u79D2: 0,
          \u89C6\u9891\u5927\u5C0F: "",
          \u64AD\u653E\u6B21\u6570: 0,
          \u5F39\u5E55\u6570\u91CF: 0,
          \u70B9\u8D5E\u6570\u91CF: 0,
          \u6295\u5E01\u6570\u91CF: 0,
          \u6536\u85CF\u6570\u91CF: 0,
          \u5206\u4EAB\u6570\u91CF: 0,
          \u8BC4\u8BBA\u6570\u91CF: 0,
          \u6807\u7B7E: [],
          \u56FE\u7247: fromPage.pics
        }
      };
    }
    return { \u72B6\u6001\u7801: 403, \u6D88\u606F: json.message || "\u52A8\u6001\u4FE1\u606F\u83B7\u53D6\u5931\u8D25\uFF08\u53EF\u80FD\u5DF2\u5220\u9664\u6216\u4EC5\u597D\u53CB\u53EF\u89C1\uFF09", \u6570\u636E: null };
  }
  const major = item.modules?.module_dynamic?.major;
  const bvid = major?.archive?.bvid;
  if (bvid) return await parse(bvid);
  const opus = major?.opus;
  const pics = (opus?.pics ?? []).map((p) => String(p?.url ?? "")).filter(Boolean);
  if (!pics.length) {
    return { \u72B6\u6001\u7801: 403, \u6D88\u606F: "\u8BE5\u52A8\u6001\u6CA1\u6709\u53EF\u89E3\u6790\u7684\u56FE\u7247\u5185\u5BB9\uFF08\u53EF\u80FD\u662F\u7EAF\u6587\u5B57\u6216\u62BD\u5956\u52A8\u6001\uFF09", \u6570\u636E: null };
  }
  const author = item.modules?.module_author ?? {};
  const stat = item.modules?.module_stat ?? {};
  const \u6B63\u6587 = stripHtml(opus?.summary?.text ?? item.modules?.module_dynamic?.desc?.text ?? "");
  const \u6807\u9898 = stripHtml(opus?.title ?? "") || (\u6B63\u6587 ? \u6B63\u6587.slice(0, 30) : "B\u7AD9\u56FE\u6587\u52A8\u6001");
  const tags = [];
  for (const m of \u6B63\u6587.matchAll(/#([^\s#]+)/g)) {
    const t = m[1]?.trim();
    if (t && !tags.includes(t)) tags.push(t);
  }
  const \u5934\u50CF = author.face || author.avatar?.layers?.[0]?.resource?.res_image?.image_src?.remote?.url || "";
  return {
    \u72B6\u6001\u7801: 200,
    \u6D88\u606F: "\u83B7\u53D6\u6210\u529F",
    \u6570\u636E: {
      \u89C6\u9891\u6807\u9898: \u6807\u9898,
      \u89C6\u9891\u5C01\u9762: pics[0] ?? "",
      \u53D1\u5E03\u65F6\u95F4: author.pub_time ?? (author.pub_ts ? formatPubDate(author.pub_ts) : "\u672A\u77E5"),
      \u89C6\u9891\u63CF\u8FF0: \u6B63\u6587 || "\u65E0\u63CF\u8FF0",
      // 图文没有视频轨，留空；parse-media 靠 图片 字段判定为图文
      \u89C6\u9891\u94FE\u63A5: "",
      \u89C6\u9891\u65F6\u957F: "00:00:00",
      \u89C6\u9891\u65F6\u957F\u79D2: 0,
      \u89C6\u9891\u5927\u5C0F: "",
      \u64AD\u653E\u6B21\u6570: 0,
      \u5F39\u5E55\u6570\u91CF: 0,
      \u70B9\u8D5E\u6570\u91CF: num(stat.like?.count),
      \u6295\u5E01\u6570\u91CF: 0,
      \u6536\u85CF\u6570\u91CF: 0,
      \u5206\u4EAB\u6570\u91CF: num(stat.forward?.count),
      \u8BC4\u8BBA\u6570\u91CF: num(stat.comment?.count),
      \u6807\u7B7E: tags,
      \u56FE\u7247: pics,
      ...author.mid != null || author.name ? { UP\u4E3B\u4FE1\u606F: { UP\u4E3BID: author.mid ?? "", UP\u4E3B\u540D\u79F0: author.name ?? "", UP\u4E3B\u5934\u50CF: \u5934\u50CF } } : {}
    }
  };
}
async function parse(lq) {
  const \u539F\u59CB\u94FE\u63A5 = lq.trim();
  if (!\u539F\u59CB\u94FE\u63A5) {
    return { \u72B6\u6001\u7801: 403, \u6D88\u606F: "\u53C2\u6570lq\u4E3A\u7A7A", \u6570\u636E: null };
  }
  try {
    let \u94FE\u63A5 = \u539F\u59CB\u94FE\u63A5;
    const \u77ED\u94FE = \u539F\u59CB\u94FE\u63A5.match(/https?:\/\/b23\.tv\/[a-zA-Z0-9]+/i);
    if (\u77ED\u94FE) {
      const \u8DF3\u8F6C\u540E\u94FE\u63A5 = await biliFollowRedirect(\u77ED\u94FE[0], isBiliUrl).catch(() => "");
      if (\u8DF3\u8F6C\u540E\u94FE\u63A5 && !isBiliUrl(\u8DF3\u8F6C\u540E\u94FE\u63A5)) {
        return { \u72B6\u6001\u7801: 403, \u6D88\u606F: `\u77ED\u94FE\u8DF3\u8F6C\u5230\u4E86\u975E B\u7AD9 \u57DF\u540D\uFF1A${\u8DF3\u8F6C\u540E\u94FE\u63A5.slice(0, 80)}`, \u6570\u636E: null };
      }
      if (\u8DF3\u8F6C\u540E\u94FE\u63A5) \u94FE\u63A5 = `${\u539F\u59CB\u94FE\u63A5} ${\u8DF3\u8F6C\u540E\u94FE\u63A5}`;
    }
    const \u65E0\u77ED\u94FE\u6587\u672C = \u94FE\u63A5.replace(/https?:\/\/b23\.tv\/[a-zA-Z0-9]+/gi, " ");
    let BV\u53F7 = findBv(\u94FE\u63A5);
    if (!BV\u53F7) {
      const av\u53F7 = findAv(\u65E0\u77ED\u94FE\u6587\u672C);
      if (av\u53F7) {
        BV\u53F7 = await lookupAv(av\u53F7).catch(() => null);
        if (!BV\u53F7) return { \u72B6\u6001\u7801: 403, \u6D88\u606F: `av${av\u53F7} \u8F6C\u6362 BV \u53F7\u5931\u8D25\uFF08\u89C6\u9891\u53EF\u80FD\u5DF2\u5220\u9664\u6216\u4EC5\u4F1A\u5458\u53EF\u89C1\uFF09`, \u6570\u636E: null };
      }
    }
    if (!BV\u53F7) {
      const opusId = findOpus(\u94FE\u63A5);
      if (opusId) return await parseOpus(opusId);
    }
    if (!BV\u53F7) {
      const ep = findEp(\u65E0\u77ED\u94FE\u6587\u672C);
      const ss = findSs(\u65E0\u77ED\u94FE\u6587\u672C);
      if (ep || ss) return await parsePgc(ep, ss);
      if (/\/bangumi\/play\//i.test(\u94FE\u63A5)) {
        return { \u72B6\u6001\u7801: 403, \u6D88\u606F: "\u756A\u5267\u94FE\u63A5\u91CC\u6CA1\u6709\u627E\u5230 ep / ss \u53F7", \u6570\u636E: null };
      }
      return { \u72B6\u6001\u7801: 403, \u6D88\u606F: "\u672A\u627E\u5230 BV \u53F7 / av \u53F7 / \u56FE\u6587\u52A8\u6001\u53F7 / \u756A\u5267 ep \u53F7\uFF08\u652F\u6301 BV\u3001av\u3001b23.tv \u77ED\u94FE\u3001opus \u52A8\u6001\u4E0E bangumi \u94FE\u63A5\uFF09", \u6570\u636E: null };
    }
    const \u89C6\u9891\u4FE1\u606F = await biliGetJson(`https://api.bilibili.com/x/web-interface/wbi/view?bvid=${BV\u53F7}`);
    if (\u89C6\u9891\u4FE1\u606F.code !== 0 || !\u89C6\u9891\u4FE1\u606F.data) {
      return { \u72B6\u6001\u7801: 403, \u6D88\u606F: \u89C6\u9891\u4FE1\u606F.message || "\u83B7\u53D6\u89C6\u9891\u4FE1\u606F\u5931\u8D25", \u6570\u636E: null };
    }
    const cid = \u89C6\u9891\u4FE1\u606F.data.cid;
    if (!cid) return { \u72B6\u6001\u7801: 403, \u6D88\u606F: "\u89C6\u9891\u4FE1\u606F\u91CC\u6CA1\u6709 cid\uFF0C\u65E0\u6CD5\u53D6\u64AD\u653E\u5730\u5740", \u6570\u636E: null };
    const play = await fetchPlayUrl(BV\u53F7, cid, false);
    if (!play) {
      return { \u72B6\u6001\u7801: 403, \u6D88\u606F: "\u83B7\u53D6\u64AD\u653E\u5730\u5740\u5931\u8D25\uFF08\u89C6\u9891\u53EF\u80FD\u5DF2\u4E0B\u67B6\u6216\u4EC5\u4F1A\u5458\u53EF\u89C1\uFF09", \u6570\u636E: null };
    }
    const \u65F6\u957F\u79D2 = play.length != null ? Math.round(play.length / 1e3) : 0;
    const \u5927\u5C0F = play.size != null ? Math.round(play.size / (1024 * 1024) * 100) / 100 : 0;
    const stat = \u89C6\u9891\u4FE1\u606F.data.stat ?? {};
    const tags = [];
    const tname = \u89C6\u9891\u4FE1\u606F.data.tname_v2 || \u89C6\u9891\u4FE1\u606F.data.tname;
    if (tname) tags.push(tname);
    const desc = \u89C6\u9891\u4FE1\u606F.data.desc ?? "";
    for (const m of desc.matchAll(/#([^\s#]+)/g)) {
      const t = m[1]?.trim();
      if (t && !tags.includes(t)) tags.push(t);
    }
    const \u6570\u636E = {
      \u89C6\u9891\u6807\u9898: \u89C6\u9891\u4FE1\u606F.data.title ?? "",
      \u89C6\u9891\u5C01\u9762: \u89C6\u9891\u4FE1\u606F.data.pic ?? "",
      \u53D1\u5E03\u65F6\u95F4: \u89C6\u9891\u4FE1\u606F.data.pubdate ? formatPubDate(\u89C6\u9891\u4FE1\u606F.data.pubdate) : "\u672A\u77E5",
      // B 站未填简介时返回空字符串，?? 兜不住，需按空白判断
      \u89C6\u9891\u63CF\u8FF0: String(\u89C6\u9891\u4FE1\u606F.data.desc ?? "").trim() || "\u65E0\u63CF\u8FF0",
      \u89C6\u9891\u94FE\u63A5: play.url.replace(/\\/g, ""),
      \u89C6\u9891\u65F6\u957F: formatDuration(\u65F6\u957F\u79D2),
      \u89C6\u9891\u65F6\u957F\u79D2: \u65F6\u957F\u79D2,
      \u89C6\u9891\u5927\u5C0F: `${\u5927\u5C0F}MB`,
      \u64AD\u653E\u6B21\u6570: stat.view ?? 0,
      \u5F39\u5E55\u6570\u91CF: stat.danmaku ?? 0,
      \u70B9\u8D5E\u6570\u91CF: stat.like ?? 0,
      \u6295\u5E01\u6570\u91CF: stat.coin ?? 0,
      \u6536\u85CF\u6570\u91CF: stat.favorite ?? 0,
      \u5206\u4EAB\u6570\u91CF: stat.share ?? 0,
      \u8BC4\u8BBA\u6570\u91CF: stat.reply ?? 0,
      \u6807\u7B7E: tags
    };
    if (\u89C6\u9891\u4FE1\u606F.data.owner?.mid != null) {
      \u6570\u636E.UP\u4E3B\u4FE1\u606F = {
        UP\u4E3BID: \u89C6\u9891\u4FE1\u606F.data.owner.mid,
        UP\u4E3B\u540D\u79F0: \u89C6\u9891\u4FE1\u606F.data.owner.name ?? "",
        UP\u4E3B\u5934\u50CF: \u89C6\u9891\u4FE1\u606F.data.owner.face ?? ""
      };
    }
    return { \u72B6\u6001\u7801: 200, \u6D88\u606F: "\u83B7\u53D6\u6210\u529F", \u6570\u636E };
  } catch (e) {
    const \u539F\u56E0 = e instanceof Error ? e.message : String(e);
    if (/HTTP (412|429)/.test(\u539F\u56E0)) {
      return {
        \u72B6\u6001\u7801: 403,
        \u6D88\u606F: "\u54D4\u54E9\u54D4\u54E9\u98CE\u63A7\u62E6\u622A\uFF08412\uFF09\uFF1A\u5F53\u524D\u670D\u52A1\u5668\u51FA\u53E3 IP \u88AB\u9650\u5236\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\uFF0C\u6216\u4E3A\u8BE5\u51FA\u53E3\u914D\u7F6E\u4EE3\u7406",
        \u6570\u636E: null
      };
    }
    return {
      \u72B6\u6001\u7801: 500,
      \u6D88\u606F: `\u89E3\u6790\u5931\u8D25\uFF1A${\u539F\u56E0}`,
      \u6570\u636E: null
    };
  }
}

// src/tools/media/media-proxy-download.ts
import { randomUUID } from "node:crypto";
import { Readable as Readable2 } from "node:stream";

// src/tools/media/http-proxy.ts
import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import { Readable } from "node:stream";
var DEFAULT_PROXY_URL = "http://127.0.0.1:7897";
function envAnyCase(name) {
  return process.env[name] || process.env[name.toLowerCase()] || process.env[name.toUpperCase()] || void 0;
}
function getProxyUrl() {
  const raw = (envAnyCase("X_PROXY_URL") || envAnyCase("HTTPS_PROXY") || envAnyCase("HTTP_PROXY") || DEFAULT_PROXY_URL).trim();
  if (!raw || /^(off|false|none|direct)$/i.test(raw)) return null;
  return raw;
}
function proxyConfigured() {
  return getProxyUrl() !== null;
}
function connectTunnel(proxy, host, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: proxy.hostname,
      port: Number(proxy.port) || 80,
      method: "CONNECT",
      path: `${host}:${port}`,
      headers: {
        Host: `${host}:${port}`,
        ...proxy.username || proxy.password ? {
          "Proxy-Authorization": `Basic ${Buffer.from(
            `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`
          ).toString("base64")}`
        } : {}
      },
      timeout: timeoutMs
    });
    req.once("connect", (res, socket) => {
      if (res.statusCode === 200) resolve(socket);
      else {
        socket.destroy();
        reject(new Error(`\u4EE3\u7406 CONNECT \u5931\u8D25\uFF08HTTP ${res.statusCode}\uFF09`));
      }
    });
    req.once("timeout", () => req.destroy(new Error("\u4EE3\u7406\u8FDE\u63A5\u8D85\u65F6")));
    req.once("error", reject);
    req.end();
  });
}
async function proxyFetch(url, init = {}) {
  const proxyRaw = getProxyUrl();
  if (!proxyRaw) throw new Error("\u672A\u914D\u7F6E\u4EE3\u7406");
  const proxy = new URL(proxyRaw);
  let current = url;
  const maxRedirects = init.maxRedirects ?? 4;
  for (let hop = 0; ; hop++) {
    const target = new URL(current);
    if (target.protocol !== "https:") throw new Error("\u4EE3\u7406\u8BF7\u6C42\u4EC5\u652F\u6301 https \u76EE\u6807");
    const port = Number(target.port) || 443;
    const timeoutMs = init.timeoutMs ?? 15e3;
    const socket = await connectTunnel(proxy, target.hostname, port, timeoutMs);
    try {
      const res = await new Promise((resolve, reject) => {
        const tlsSocket = tls.connect({
          socket,
          servername: target.hostname
        });
        tlsSocket.once("secureConnect", () => {
          const timer = setTimeout(() => reject(new Error("\u4EE3\u7406\u8BF7\u6C42\u8D85\u65F6")), timeoutMs);
          const agent = new https.Agent({ keepAlive: false, maxSockets: 1 });
          agent.createConnection = () => tlsSocket;
          const req = https.request(
            target,
            {
              method: init.method ?? "GET",
              headers: init.headers ?? {},
              agent
            },
            (msg) => {
              clearTimeout(timer);
              resolve(msg);
            }
          );
          req.once("error", (e) => {
            clearTimeout(timer);
            reject(e);
          });
          req.end();
        });
        tlsSocket.once("error", reject);
      });
      const status = res.statusCode ?? 0;
      const location = res.headers.location;
      if ([301, 302, 303, 307, 308].includes(status) && location && hop < maxRedirects) {
        res.destroy();
        const next = new URL(location, target).toString();
        if (init.isAllowedRedirect && !init.isAllowedRedirect(next)) {
          throw new Error(`\u8DF3\u8F6C\u76EE\u6807\u4E0D\u5728\u767D\u540D\u5355\uFF1A${new URL(next).hostname}`);
        }
        current = next;
        continue;
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(res.headers)) {
        if (v == null) continue;
        if (["transfer-encoding", "content-length", "connection", "keep-alive"].includes(k)) continue;
        headers.set(k, Array.isArray(v) ? v.join(", ") : String(v));
      }
      const body = Readable.toWeb(res);
      return new Response(status === 204 ? null : body, { status, headers });
    } catch (e) {
      socket.destroy();
      throw e;
    }
  }
}
async function proxyFollowRedirect(url, maxHops = 5) {
  let current = url;
  for (let hop = 0; hop < maxHops; hop++) {
    const res = await proxyFetch(current, { maxRedirects: 0, timeoutMs: 15e3 });
    const status = res.status;
    const location = res.headers.get("location");
    res.body?.cancel().catch(() => {
    });
    if ([301, 302, 303, 307, 308].includes(status) && location) {
      current = new URL(location, current).toString();
      continue;
    }
    return current;
  }
  return current;
}

// src/tools/media/media-proxy-download.ts
var COOKIE_TTL_MS = 10 * 60 * 1e3;
var COOKIE_MAX_ENTRIES = 256;
var cookieRefs = /* @__PURE__ */ new Map();
function createCookieRef(cookie) {
  const value = String(cookie || "").trim();
  if (!value) return "";
  const now = Date.now();
  for (const [k, v] of cookieRefs) {
    if (v.expire <= now) cookieRefs.delete(k);
  }
  while (cookieRefs.size >= COOKIE_MAX_ENTRIES) {
    const oldest = cookieRefs.keys().next().value;
    if (oldest == null) break;
    cookieRefs.delete(oldest);
  }
  const ref = randomUUID();
  cookieRefs.set(ref, { cookie: value, expire: now + COOKIE_TTL_MS });
  return ref;
}

// src/tools/media/dy.ts
var MOBILE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1";
var ANDROID_UA = "Mozilla/5.0 (Linux; Android 12; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
var FEED_NODES = [
  "https://api5-normal-c-hl.amemv.com/aweme/v1/feed/",
  "https://aweme.snssdk.com/aweme/v1/feed/"
];
function output(code, msg, data) {
  return { code, msg, data };
}
function stripTags(text) {
  return text.replace(/<[^>]*>/g, "");
}
function extractDouyinUrl(text) {
  const shortMatch = text.match(/https?:\/\/v\.douyin\.com\/[\w-]+/i);
  if (shortMatch) return shortMatch[0].trim();
  const longMatch = text.match(/https?:\/\/(?:www\.)?douyin\.com\/[^\s]+/i);
  if (longMatch) return longMatch[0].trim().replace(/[^\w\-./?=&:#]+$/i, "");
  const anyMatch = text.match(/https?:\/\/[^\s]*douyin\.com[^\s]*/i);
  if (anyMatch) return anyMatch[0].trim().replace(/[^\w\-./?=&:#]+$/i, "");
  return text.trim();
}
function extractId(url) {
  const patterns = [
    /\/share\/note\/(\d+)/,
    /\/share\/video\/(\d+)/,
    /\/share\/slides\/(\d+)/,
    /\/video\/(\d+)/,
    /\/note\/(\d+)/,
    /\/slides\/(\d+)/,
    /modal_id=(\d+)/,
    /[?&]item_ids=(\d+)/,
    /^(\d+)$/
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}
function isNoteUrl(url) {
  return /\/note\/|share\/note/i.test(url);
}
function isSlidesUrl(url) {
  return /\/slides\/|share\/slides/i.test(url);
}
function buildShareFetchUrls(resolvedUrl, id) {
  const urls = [];
  if (isNoteUrl(resolvedUrl) || isSlidesUrl(resolvedUrl)) {
    urls.push(`https://m.douyin.com/share/note/${id}`);
    urls.push(`https://m.douyin.com/share/video/${id}`);
    urls.push(`https://m.douyin.com/share/slides/${id}/`);
    urls.push(`https://www.iesdouyin.com/share/note/${id}/`);
    urls.push(`https://www.iesdouyin.com/share/slides/${id}/`);
    urls.push(`https://www.douyin.com/note/${id}`);
  } else {
    urls.push(`https://m.douyin.com/share/video/${id}`);
    urls.push(`https://m.douyin.com/share/note/${id}`);
  }
  urls.push(`https://m.douyin.com/share/note/${id}`);
  urls.push(`https://m.douyin.com/share/video/${id}`);
  urls.push(`https://www.iesdouyin.com/share/video/${id}/`);
  urls.push(`https://www.douyin.com/video/${id}`);
  urls.push(`https://www.douyin.com/user/self?modal_id=${id}&showTab=like`);
  return [...new Set(urls)];
}
async function getRealUrl(url) {
  try {
    const res = await fetchWithTimeout(url, {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": MOBILE_UA }
    });
    const location = res.headers.get("location");
    if (location) {
      const loc = location;
      if (extractId(loc)) return loc;
      return loc;
    }
  } catch {
  }
  return followRedirect(url, MOBILE_UA);
}
function isBlockedHtml(html) {
  if (html.includes("waf-js") && html.length < 1e4) return true;
  if (html.length < 800 && !html.includes("_ROUTER_DATA") && !html.includes("RENDER_DATA")) return true;
  return false;
}
async function requestPage(url, userAgent = MOBILE_UA) {
  try {
    const html = await fetchText(
      url,
      {
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
          "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
          Referer: "https://www.douyin.com/",
          "Cache-Control": "no-cache",
          Pragma: "no-cache"
        }
      },
      userAgent
    );
    if (isBlockedHtml(html)) return false;
    return html;
  } catch {
    return false;
  }
}
async function fetchDetailById(resolvedUrl, id, deadline) {
  const fetchUrls = buildShareFetchUrls(resolvedUrl, id).slice(0, 3);
  for (const pageUrl of fetchUrls) {
    if (deadline.expired()) return null;
    const html = await requestPage(pageUrl, ANDROID_UA);
    if (!html) continue;
    const detail = extractJsonFromHtml(html);
    if (detail) return detail;
  }
  return null;
}
var WEB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var DETAIL_API = "https://www.douyin.com/aweme/v1/web/aweme/detail/";
function sleep2(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
var OPEN_ORIGIN = "https://open.douyin.com";
var OPEN_REFERER = "https://open.douyin.com/";
async function fetchDetailByApi(id, deadline) {
  let filterMsg = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (deadline.expired()) break;
    if (attempt > 0) await sleep2(400 + Math.floor(Math.random() * 500));
    const url = `${DETAIL_API}?aweme_id=${encodeURIComponent(id)}&aid=6383`;
    try {
      const res = await fetchWithTimeout(url, {
        headers: {
          Accept: "application/json, text/plain, */*",
          "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
          "User-Agent": WEB_UA,
          Origin: OPEN_ORIGIN,
          Referer: OPEN_REFERER
        }
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (!text.trim()) continue;
      if (text.includes("ArgusSecurityPlugin")) break;
      const json = JSON.parse(text);
      const detail = json.aweme_detail ?? json.aweme_details?.[0];
      if (detail && String(detail.aweme_id ?? "") === id && (detail.video || detail.images)) {
        return { detail };
      }
      const msg = json.filter_detail?.detail_msg || json.filter_detail?.notice || "";
      if (msg) {
        filterMsg = msg;
        break;
      }
    } catch {
    }
  }
  return filterMsg ? { filterMsg } : {};
}
async function fetchDetailByFeed(id, deadline) {
  for (const node of FEED_NODES) {
    if (deadline.expired()) return null;
    const url = `${node}?aweme_id=${encodeURIComponent(id)}&aid=1128`;
    try {
      const res = await fetchWithTimeout(url, {
        headers: {
          "User-Agent": ANDROID_UA,
          Accept: "application/json",
          "Accept-Language": "zh-CN,zh;q=0.9"
        }
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (!text.trim()) continue;
      const json = JSON.parse(text);
      const list = json.aweme_list;
      if (!Array.isArray(list) || !list.length) continue;
      const hit = list.find((item) => String(item?.aweme_id) === id);
      if (hit) return hit;
    } catch {
    }
  }
  return null;
}
function looksLikeDetail(node) {
  const hasMedia = node.video && typeof node.video === "object" || Array.isArray(node.images) && node.images.length > 0;
  if (!hasMedia) return false;
  return typeof node.desc === "string" || typeof node.aweme_id === "string" || typeof node.awemeId === "string" || node.author !== void 0 || node.authorInfo !== void 0;
}
function findDetailNode(node, depth = 0) {
  if (!node || typeof node !== "object" || depth > 8) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findDetailNode(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const obj = node;
  if (looksLikeDetail(obj)) return obj;
  for (const key of Object.keys(obj)) {
    const found = findDetailNode(obj[key], depth + 1);
    if (found) return found;
  }
  return null;
}
function extractJsonFromHtml(html) {
  const renderStart = '<script id="RENDER_DATA" type="application/json">';
  const posStart = html.indexOf(renderStart);
  if (posStart >= 0) {
    const jsonStr = html.slice(posStart + renderStart.length);
    const posEnd = jsonStr.indexOf("</script>");
    if (posEnd >= 0) {
      try {
        const decoded = decodeURIComponent(jsonStr.slice(0, posEnd));
        const data = JSON.parse(decoded);
        if (data.app?.videoDetail) return data.app.videoDetail;
      } catch {
      }
    }
  }
  const routerJson = extractBalancedJsonFrom(html, "window._ROUTER_DATA");
  if (routerJson) {
    try {
      const json = JSON.parse(routerJson);
      const loaderData = json.loaderData;
      if (loaderData) {
        for (const key of Object.keys(loaderData)) {
          const page = loaderData[key];
          if (page?.videoInfoRes?.item_list?.[0]) {
            return page.videoInfoRes.item_list[0];
          }
        }
        const found = findDetailNode(loaderData);
        if (found) return found;
      }
    } catch {
    }
  }
  return null;
}
function pickBestPlayUrl(candidates) {
  if (!candidates.length) return null;
  let v26Link = null;
  for (const candidate of candidates) {
    if (candidate.includes("v3-web")) return candidate;
    if (candidate.includes("v26-web")) v26Link = candidate;
  }
  if (v26Link) return v26Link.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
  return candidates[0];
}
function isAnimatedImageUrl(url) {
  const u = String(url || "").toLowerCase();
  if (!u) return false;
  if (u.includes(".gif")) return true;
  if (u.includes("awebp") || u.includes("animated")) return true;
  if (u.includes("lqen") || u.includes("livephoto") || u.includes("live_photo")) return true;
  return false;
}
function collectImageUrls(img) {
  const out = [];
  const lists = [img.url_list, img.urlList, img.download_url_list, img.downloadUrlList];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const s = String(item || "").trim();
      if (s && !out.includes(s)) out.push(s);
    }
  }
  return out;
}
function pickImageUrl(img) {
  const all = collectImageUrls(img);
  if (!all.length) return "";
  const animated = all.find((u) => isAnimatedImageUrl(u));
  if (animated) return animated;
  const clean = all.find((u) => !isWatermarkedUrl(u));
  return clean || all[0];
}
function isWatermarkedUrl(url) {
  const u = String(url || "");
  if (!u) return false;
  if (/playwm/i.test(u)) return true;
  if (/[?&]watermark=(1|true)(?=[&#]|$)/i.test(u)) return true;
  if (/tplv-dy-water/i.test(u)) return true;
  return false;
}
function stripWatermark(url) {
  let u = String(url || "");
  if (!u) return "";
  u = u.replace(/playwm/gi, "play");
  u = u.replace(/([?&]watermark=)(?:1|true)(?=[&#]|$)/gi, (_m, prefix) => `${prefix}0`);
  return u;
}
function cdnRank(url) {
  if (url.includes("v3-web")) return 0;
  if (url.includes("v26-web")) return 1;
  return 2;
}
function buildPlayApiUrl(videoInfo) {
  const fromPlayAddr = videoInfo.play_addr?.uri;
  const fromCamel = videoInfo.playAddr?.uri;
  const uri = [fromPlayAddr, fromCamel, videoInfo.uri].find((v) => typeof v === "string" && v);
  if (!uri) return null;
  return `https://aweme.snssdk.com/aweme/v1/play/?video_id=${encodeURIComponent(String(uri))}&ratio=1080p&line=0`;
}
function extractLiveVideoUrl(videoInfo) {
  if (!videoInfo || typeof videoInfo !== "object") return null;
  const candidates = [];
  const push = (value, weight) => {
    const s = typeof value === "string" ? value.trim() : "";
    if (s) candidates.push({ url: s, weight });
  };
  const pushList = (list, weight) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (typeof item === "string") push(item, weight);
      else if (item && typeof item === "object") push(item.src, weight);
    }
  };
  const playAddr = videoInfo.playAddr;
  if (Array.isArray(playAddr)) {
    for (const addr of playAddr) push(addr?.src, 0);
  } else if (playAddr && typeof playAddr === "object") {
    pushList(playAddr.url_list, 0);
  }
  pushList(videoInfo.play_addr?.url_list, 0);
  for (const key of ["play_addr_h264", "play_addr_265", "play_addr_lowbr"]) {
    pushList(videoInfo[key]?.url_list, 1);
  }
  const bitRates = videoInfo.bit_rate || videoInfo.bitRateList || videoInfo.bit_rate_list;
  if (Array.isArray(bitRates)) {
    for (const rate of bitRates) {
      pushList(rate.play_addr?.url_list, 2);
      const pa2 = rate.playAddr;
      if (Array.isArray(pa2)) for (const a of pa2) push(a?.src, 2);
    }
  }
  push(videoInfo.playApi, 3);
  push(videoInfo.play_api, 3);
  if (videoInfo.download_addr && typeof videoInfo.download_addr === "object") {
    pushList(videoInfo.download_addr.url_list, 9);
  }
  let media = candidates.filter((c) => !/ies-music|\/obj\/ies-music\//i.test(c.url));
  if (!media.length) media = candidates;
  if (!media.length) return null;
  const score = (c) => (isWatermarkedUrl(c.url) ? 1e3 : 0) + c.weight * 10 + cdnRank(c.url);
  media.sort((a, b) => score(a) - score(b));
  const best = media[0];
  let url = stripWatermark(best.url);
  if (url.includes("v26-web")) url = url.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
  if (isWatermarkedUrl(url) || best.weight >= 9) {
    const clean = buildPlayApiUrl(videoInfo);
    if (clean) return clean;
  }
  return url;
}
function extractImageLiveVideo(img) {
  const nested = img.video || img.live_photo || img.livePhoto || img.clip || {};
  let url = extractLiveVideoUrl(nested);
  if (!url && typeof img.video === "string") url = img.video;
  if (!url && typeof img.live_video_url === "string") url = img.live_video_url;
  return url ? stripWatermark(url) : null;
}
function extractHighestQualityVideo(detail) {
  let url = null;
  const backup = [];
  const video = detail.video;
  const bitRateList = video?.bitRateList ?? video?.bit_rate ?? video?.bit_rate_list;
  if (Array.isArray(bitRateList) && bitRateList.length) {
    const sorted = [...bitRateList].sort(
      (a, b) => (Number(b.bitRate ?? b.bit_rate) || 0) - (Number(a.bitRate ?? a.bit_rate) || 0)
    );
    for (const rateItem of sorted) {
      const candidates = [];
      const playAddr = rateItem.playAddr;
      if (Array.isArray(playAddr)) {
        for (const pa of playAddr) {
          if (pa.src) candidates.push(pa.src);
        }
      } else {
        const playAddrSnake = rateItem.play_addr;
        if (playAddrSnake?.url_list) candidates.push(...playAddrSnake.url_list);
      }
      if (!candidates.length) continue;
      const cleanOnes = candidates.filter((c) => !isWatermarkedUrl(c));
      const pool = cleanOnes.length ? cleanOnes : candidates;
      const currentBest = pickBestPlayUrl(pool);
      if (!url && currentBest) url = currentBest;
      for (let candidate of pool) {
        if (candidate.includes("v26-web")) {
          candidate = candidate.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
        }
        candidate = stripWatermark(candidate);
        if (candidate !== url && !backup.includes(candidate)) backup.push(candidate);
      }
      if (url && backup.length) break;
    }
  }
  if (!url && video) {
    const uri = video.uri;
    const playApi = video.playApi ?? video.play_addr?.url_list?.[0];
    if (playApi) {
      url = stripWatermark(playApi);
    } else if (uri) {
      url = `https://aweme.snssdk.com/aweme/v1/play/?video_id=${encodeURIComponent(uri)}&ratio=720p&line=0`;
    }
    const urlList = video.play_addr?.url_list ?? [];
    for (let i = 1; i < urlList.length; i++) {
      backup.push(stripWatermark(urlList[i]));
    }
  }
  if (url) url = stripWatermark(url);
  if (url && isWatermarkedUrl(url) && video) {
    const clean = buildPlayApiUrl(video);
    if (clean) url = clean;
  }
  return { url, backup };
}
function extractCover(detail) {
  const video = detail.video;
  let cover = "";
  const originCover = video?.originCover;
  const originCoverSnake = video?.origin_cover;
  if (originCover?.urlList?.[0]) cover = originCover.urlList[0];
  else if (originCoverSnake?.url_list?.[0]) cover = originCoverSnake.url_list[0];
  else if (typeof video?.originCover === "string") cover = video.originCover;
  else if (Array.isArray(video?.originCoverUrlList) && video.originCoverUrlList[0]) {
    cover = String(video.originCoverUrlList[0]);
  }
  if (!cover && video) {
    const coverObj = video.cover;
    if (typeof coverObj === "string") cover = coverObj;
    else cover = coverObj?.urlList?.[0] ?? coverObj?.url_list?.[0] ?? "";
  }
  const detailCover = detail.cover;
  if (!cover && detailCover?.url_list?.[0]) cover = detailCover.url_list[0];
  if (!cover && video) {
    const dynamicCover = video.dynamicCover;
    const dynamicCoverSnake = video.dynamic_cover;
    cover = dynamicCover?.urlList?.[0] ?? dynamicCoverSnake?.url_list?.[0] ?? "";
  }
  return cover;
}
function extractDyTags(detail, desc) {
  const tags = [];
  const push = (t) => {
    const s = typeof t === "string" ? t.trim() : "";
    if (s && !tags.includes(s)) tags.push(s);
  };
  const textExtra = detail.text_extra;
  if (Array.isArray(textExtra)) {
    for (const item of textExtra) push(item.hashtag_name || item.name);
  }
  const textExtraCamel = detail.textExtra;
  if (Array.isArray(textExtraCamel)) {
    for (const item of textExtraCamel) push(item.hashtagName || item.name);
  }
  const chaList = detail.cha_list;
  if (Array.isArray(chaList)) {
    for (const item of chaList) push(item.cha_name);
  }
  const videoTag = detail.video_tag;
  if (Array.isArray(videoTag)) {
    for (const item of videoTag) push(item.tag_name);
  }
  for (const m of desc.matchAll(/#([^\s#]+)/g)) push(m[1]);
  return tags;
}
function extractDyStats(detail) {
  const s = detail.statistics || detail.stats || {};
  const n = (v) => {
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
  };
  return {
    views: n(s.play_count ?? s.playCount ?? s.view_count ?? detail.playCount),
    likes: n(s.digg_count ?? s.diggCount ?? s.like_count ?? s.admire_count),
    comments: n(s.comment_count ?? s.commentCount),
    shares: n(s.share_count ?? s.shareCount),
    favorites: n(s.collect_count ?? s.collectCount ?? s.forward_count)
  };
}
function normalizeDuration(value) {
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return ms / 1e3;
}
function formatData(detail) {
  const authorInfo = detail.authorInfo;
  const author = detail.author;
  const music = detail.music;
  const video = detail.video;
  const desc = detail.desc ?? "";
  const result = {
    type: "unknown",
    title: desc,
    desc,
    author: {
      name: authorInfo?.nickname ?? author?.nickname ?? "",
      id: String(authorInfo?.uid ?? author?.uid ?? ""),
      avatar: authorInfo?.avatarUri ?? (author?.avatar_thumb?.url_list?.[0] ?? "")
    },
    cover: extractCover(detail),
    url: null,
    // 部分响应把 duration 放在顶层而不是 video 下，两处都兜
    duration: normalizeDuration(video?.duration ?? detail.duration),
    create_time: Number(detail.createTime ?? detail.create_time) || void 0,
    video_backup: null,
    images: [],
    live_photo: [],
    music: {
      title: music?.musicName ?? music?.title ?? "",
      author: music?.ownerNickname ?? music?.author ?? "",
      url: music?.playUrl?.uri ?? music?.play_url?.uri ?? "",
      cover: music?.coverThumb?.urlList?.[0] ?? music?.cover_thumb?.url_list?.[0] ?? ""
    },
    tags: extractDyTags(detail, desc),
    stats: extractDyStats(detail)
  };
  const imagePostInfo = detail.image_post_info;
  const images = (Array.isArray(detail.images) ? detail.images : void 0) ?? (Array.isArray(imagePostInfo?.images) ? imagePostInfo.images : void 0) ?? (Array.isArray(imagePostInfo?.image_list) ? imagePostInfo.image_list : void 0);
  if (Array.isArray(images) && images.length) {
    result.type = "image";
    let animatedCount = 0;
    for (const img of images) {
      const imgUrl = pickImageUrl(img);
      if (imgUrl) {
        result.images.push(imgUrl);
        if (isAnimatedImageUrl(imgUrl)) animatedCount++;
      }
      const liveVideoUrl = extractImageLiveVideo(img);
      if (liveVideoUrl) {
        result.live_photo.push({ image: imgUrl || liveVideoUrl, video: liveVideoUrl });
      }
    }
    const descHint = /动图|实况|live\s*photo/i.test(result.desc || result.title || "");
    if (result.live_photo.length) {
      result.type = "live";
    } else if (animatedCount > 0 || descHint) {
      result.type = "animated";
      result.live_photo = result.images.map((image) => ({ image, video: "" }));
    }
    if (!result.cover && result.images.length) result.cover = result.images[0];
    if (!result.cover && result.live_photo.length) result.cover = result.live_photo[0].image;
  } else {
    result.type = "video";
    const videoInfo = extractHighestQualityVideo(detail);
    result.url = videoInfo.url;
    result.video_backup = videoInfo.backup.length ? videoInfo.backup : null;
    result.video_id = video?.uri ?? "";
  }
  return output(200, "\u89E3\u6790\u6210\u529F", result);
}
async function parse2(urlInput) {
  let url = cleanUrlTail(stripTags(extractDouyinUrl(urlInput)));
  if (!url) return output(400, "\u8BF7\u8F93\u5165\u6296\u97F3\u94FE\u63A5");
  try {
    let host = "";
    try {
      host = new URL(url).hostname;
    } catch {
      return output(400, "\u94FE\u63A5\u683C\u5F0F\u9519\u8BEF");
    }
    if (host === "v.douyin.com" || !url.includes("douyin.com") || !extractId(url)) {
      url = await getRealUrl(url);
    }
    const id = extractId(url);
    if (!id) {
      return output(400, `\u94FE\u63A5\u683C\u5F0F\u9519\u8BEF\uFF0C\u65E0\u6CD5\u63D0\u53D6ID\u3002\u5904\u7406\u540E\u7684\u94FE\u63A5: ${url}`);
    }
    const deadline = createDeadline(35 * 1e3);
    const api = await fetchDetailByApi(id, deadline);
    let detail = api.detail ?? null;
    const filterMsg = api.filterMsg ?? "";
    if (!detail) detail = await fetchDetailByFeed(id, deadline);
    if (!detail) detail = await fetchDetailById(url, id, deadline);
    if (!detail) {
      if (filterMsg) return output(404, `\u89E3\u6790\u5931\u8D25\uFF1A${filterMsg}`);
      const routes = "\u8BE6\u60C5\u63A5\u53E3\u3001\u79FB\u52A8\u7AEF Feed\u3001\u5206\u4EAB\u9875 \u4E09\u6761\u8DEF\u7EBF\u90FD\u5931\u8D25";
      if (deadline.expired()) return output(504, `\u89E3\u6790\u5931\u8D25\uFF1A\u6296\u97F3\u54CD\u5E94\u592A\u6162\uFF0C\u5DF2\u5230\u603B\u65F6\u9650\uFF08${routes}\uFF09`);
      return output(404, `\u89E3\u6790\u5931\u8D25\uFF1A${routes}\uFF08\u4F5C\u54C1\u53EF\u80FD\u672A\u6536\u5F55\uFF0C\u6216\u94FE\u63A5\u5DF2\u5931\u6548\uFF09`);
    }
    return formatData(detail);
  } catch (e) {
    return output(500, e instanceof Error ? e.message : "\u89E3\u6790\u5931\u8D25");
  }
}

// src/tools/media/xhs.ts
var ALLOWED_DOMAINS = [
  // 主站：国内 + 国际版
  "xiaohongshu.com",
  "rednote.com",
  // 短链：老的一组 + 新的一组，.com / .cn 都要
  "xhslink.com",
  "xhslink.cn",
  "xhsurl.com",
  "xhsurl.cn",
  "xhs.com",
  // CDN：图片 / 视频 / 头像直链与跳转目标都会落在这两个域
  "xhscdn.com",
  "xhscdn.cn"
];
var BACKUP_UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0";
function extractId2(url) {
  const patterns = [
    /discovery\/item\/([a-zA-Z0-9]+)/,
    /explore\/([a-zA-Z0-9]+)/,
    /item\/([a-zA-Z0-9]+)/,
    /note\/([a-zA-Z0-9]+)/
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}
async function getRealUrl2(url) {
  try {
    const res = await fetchWithTimeout(url, {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": EDGE_USER_AGENT }
    });
    const location = res.headers.get("location");
    if (location) {
      const loc = location;
      if (extractId2(loc)) return loc;
      return loc;
    }
  } catch {
  }
  return followRedirect(url, EDGE_USER_AGENT, (u) => isAllowedDomain(u, ALLOWED_DOMAINS));
}
async function requestPage2(url, userAgent = EDGE_USER_AGENT) {
  if (!isAllowedDomain(url, ALLOWED_DOMAINS)) return false;
  try {
    return await fetchText(
      url,
      {
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
          "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6"
        }
      },
      userAgent
    );
  } catch {
    return false;
  }
}
function processImageUrl(url) {
  if (!url) return "";
  const notesMatch = url.match(/\/([a-zA-Z0-9_]+)\/([a-zA-Z0-9]+)!/);
  if (notesMatch) {
    const dir = notesMatch[1];
    if (!/^[a-f0-9]{32}$/.test(dir) && !/^\d+$/.test(dir)) {
      return `https://sns-img-hw.xhscdn.com/${dir}/${notesMatch[2]}?imageView2/2/w/1080/format/jpg`;
    }
  }
  const shortMatch = url.match(/(notes_pre_post|spectrum|notes_uhdr)\/([a-zA-Z0-9]+)/);
  if (shortMatch) {
    return `https://sns-img-hw.xhscdn.com/${shortMatch[1]}/${shortMatch[2]}?imageView2/2/w/1080/format/jpg`;
  }
  const bangMatch = url.match(/\/([a-zA-Z0-9]+)!/);
  if (bangMatch) {
    return `https://ci.xiaohongshu.com/${bangMatch[1]}?imageView2/2/w/1080/format/jpg`;
  }
  return url.replace(/^http:\/\//i, "https://");
}
function formatNoteData(note) {
  let type = note.type ?? "unknown";
  if (type === "normal") type = "image";
  let coverUrl = "";
  const imageList = note.imageList;
  if (imageList?.length) {
    const firstImage = imageList[0];
    coverUrl = firstImage.urlPre || firstImage.urlDefault || firstImage.url || "";
  }
  const videoObj = note.video;
  const videoImage = videoObj?.image;
  if (!coverUrl && type === "video" && videoImage?.thumbnailFileid) {
    coverUrl = `https://sns-img-hw.xhscdn.com/${videoImage.thumbnailFileid}`;
  }
  const cover = note.cover;
  if (!coverUrl && cover?.url) {
    coverUrl = cover.url;
  }
  if (!coverUrl && cover?.fileId) {
    coverUrl = `https://sns-img-hw.xhscdn.com/${cover.fileId}?imageView2/2/w/1080/format/jpg`;
  }
  const user = note.user;
  const interact = note.interactInfo || note.interact_info || {};
  const num2 = (v) => {
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
  };
  const tags = [];
  const pushTag = (t) => {
    const s = typeof t === "string" ? t.trim() : "";
    if (s && !tags.includes(s)) tags.push(s);
  };
  const tagList = note.tagList || note.tag_list || note.hashTag || note.hash_tag;
  if (Array.isArray(tagList)) {
    for (const item of tagList) {
      if (typeof item === "string") pushTag(item);
      else pushTag(item?.name || item?.tagName);
    }
  }
  const desc = note.desc ?? "";
  for (const m of desc.matchAll(/#([^\s#【】\[\]]+)/g)) pushTag(m[1]);
  const result = {
    \u7C7B\u578B: type,
    \u6807\u9898: note.title ?? "",
    \u63CF\u8FF0: desc,
    \u4F5C\u8005: {
      \u540D\u79F0: user?.nickname ?? user?.nickName ?? "",
      ID: user?.userId ?? "",
      \u5934\u50CF: user?.avatar ?? ""
    },
    \u5C01\u9762: processImageUrl(coverUrl),
    \u89C6\u9891\u94FE\u63A5: null,
    \u56FE\u7247: [],
    \u5B9E\u51B5\u56FE: [],
    \u6807\u7B7E: tags,
    \u70B9\u8D5E: num2(interact.likedCount ?? interact.liked_count ?? interact.likeCount),
    \u6536\u85CF: num2(interact.collectedCount ?? interact.collected_count ?? interact.collectCount),
    \u8BC4\u8BBA: num2(interact.commentCount ?? interact.comment_count),
    \u5206\u4EAB: num2(interact.shareCount ?? interact.share_count),
    \u6D4F\u89C8: num2(interact.viewCount ?? interact.view_count ?? note.viewCount)
  };
  if (result.\u7C7B\u578B === "video" && videoObj) {
    const streams = [];
    const media = videoObj.media;
    if (media?.stream?.h265) {
      for (const stream of media.stream.h265) {
        streams.push({ ...stream, _codec: "h265" });
      }
    }
    if (media?.stream?.h264) {
      for (const stream of media.stream.h264) {
        streams.push({ ...stream, _codec: "h264" });
      }
    }
    if (streams.length) {
      streams.sort((a, b) => {
        if (a._codec !== b._codec) {
          if (a._codec === "h264") return -1;
          if (b._codec === "h264") return 1;
        }
        const bitrateA = a.avgBitrate ?? a.videoBitrate ?? 0;
        const bitrateB = b.avgBitrate ?? b.videoBitrate ?? 0;
        return bitrateB - bitrateA;
      });
      result.\u89C6\u9891\u94FE\u63A5 = toHttps(streams[0].masterUrl ?? null);
      if (streams.length > 1) {
        result.\u5907\u7528\u89C6\u9891\u94FE\u63A5 = toHttps(streams[1].masterUrl ?? null);
      }
    }
    const consumer = videoObj.consumer;
    if (!result.\u89C6\u9891\u94FE\u63A5 && consumer?.originVideoKey) {
      result.\u89C6\u9891\u94FE\u63A5 = `https://sns-video-bd.xhscdn.com/${consumer.originVideoKey}`;
    }
  }
  if (imageList?.length) {
    for (const img of imageList) {
      const imageUrl = img.url || img.urlDefault || img.urlPre;
      if (imageUrl) {
        result.\u56FE\u7247.push(processImageUrl(imageUrl));
      }
      const stream = img.stream;
      let liveVideoUrl = null;
      if (stream?.h264?.[0]?.masterUrl) {
        liveVideoUrl = stream.h264[0].masterUrl;
      } else if (stream?.h265?.[0]?.masterUrl) {
        liveVideoUrl = stream.h265[0].masterUrl;
      }
      if (liveVideoUrl) {
        result.\u5B9E\u51B5\u56FE.push({
          \u56FE\u7247: processImageUrl(imageUrl ?? ""),
          \u89C6\u9891: toHttps(liveVideoUrl) ?? ""
        });
      }
    }
    if (result.\u5B9E\u51B5\u56FE.length) {
      result.\u7C7B\u578B = "live";
    }
  }
  return result;
}
function extractJson(html, id) {
  const pattern = /<script>\s*window\.__INITIAL_STATE__\s*=\s*({[\s\S]*?})<\/script>/i;
  const match = html.match(pattern);
  if (!match) return null;
  const jsonStr = match[1].replace(/undefined/g, "null");
  let json;
  try {
    json = JSON.parse(jsonStr);
  } catch {
    return null;
  }
  const noteRoot = json.note;
  let note = noteRoot?.noteDetailMap?.[id]?.note ?? null;
  if (!note) {
    const noteData = json.noteData;
    note = noteData?.data?.noteData ?? null;
  }
  if (note) {
    return formatNoteData(note);
  }
  return null;
}
function extractXsecToken(...sources) {
  for (const src of sources) {
    const s = String(src || "");
    if (!s) continue;
    const queryMatch = s.match(/[?&]xsec_token=([^&\s"']+)/i);
    if (queryMatch?.[1]) return queryMatch[1];
    const jsonMatch = s.match(/"xsec_token"\s*:\s*"([^"]+)"/);
    if (jsonMatch?.[1]) return jsonMatch[1];
    const legacyMatch = s.match(/token=(.*?)&/);
    if (legacyMatch?.[1]) return legacyMatch[1];
  }
  return "";
}
var NOTE_HOSTS = ["xiaohongshu.com", "www.xiaohongshu.com", "rednote.com", "www.rednote.com"];
function toHttps(u) {
  if (!u) return null;
  return u.replace(/^http:\/\//i, "https://");
}
async function tryParseWithToken(url, id, response, preferHost) {
  const token = extractXsecToken(url, response);
  if (!token) return null;
  const hosts = preferHost.includes("rednote") ? ["www.rednote.com", "www.xiaohongshu.com"] : ["www.xiaohongshu.com", "www.rednote.com"];
  for (const host of hosts) {
    for (const source of ["pc_search", "pc_feed"]) {
      const webUrl = `https://${host}/explore/${id}?xsec_token=${token}&xsec_source=${source}`;
      const webResponse = await requestPage2(webUrl, EDGE_USER_AGENT);
      if (webResponse) {
        const data = extractJson(webResponse, id);
        if (data) return data;
      }
    }
  }
  const apiUrl = `https://${hosts[0]}/discovery/item/${id}?app_platform=android&ignoreEngage=true&app_version=8.69.5&share_from_user_hidden=true&xsec_source=app_share&type=video&xsec_token=${token}`;
  const apiResponse = await requestPage2(apiUrl, EDGE_USER_AGENT);
  if (!apiResponse) return null;
  return extractJson(apiResponse, id);
}
var XHS_URL_PATTERNS = [
  // 短链：xhslink.com|cn / xhsurl.com|cn / xhs.com（App 分享默认就是这种）
  /https?:\/\/(?:(?:xhslink|xhsurl)\.(?:com|cn)|xhs\.com)\/[A-Za-z0-9_\-/.?=&%#~]+/i,
  // 主站完整链接：国内 xiaohongshu.com / 国际版 rednote.com（常带 xsec_token 一长串 query）
  /https?:\/\/(?:[\w-]+\.)?(?:xiaohongshu|rednote)\.com\/[A-Za-z0-9_\-/.?=&%#~]+/i
];
function extractXhsUrl(text) {
  const s = String(text || "");
  for (const p of XHS_URL_PATTERNS) {
    const m = s.match(p);
    if (m) return m[0];
  }
  return s;
}
function hasXhsUrl(text) {
  const s = String(text || "");
  return XHS_URL_PATTERNS.some((p) => p.test(s));
}
async function parse3(urlInput) {
  try {
    let url = cleanUrlTail(stripTags2(extractXhsUrl(urlInput.trim())));
    if (!url) {
      throw new Error("\u8BF7\u8F93\u5165\u5C0F\u7EA2\u4E66\u94FE\u63A5");
    }
    if (!isAllowedDomain(url, ALLOWED_DOMAINS)) {
      throw new Error(
        hasXhsUrl(urlInput) ? `\u4E0D\u652F\u6301\u7684\u5C0F\u7EA2\u4E66\u94FE\u63A5\uFF1A${url}` : "\u6CA1\u627E\u5230\u5C0F\u7EA2\u4E66\u94FE\u63A5\uFF0C\u8BF7\u628A\u5E26 xiaohongshu.com / rednote.com / xhslink / xhsurl \u7684\u94FE\u63A5\u7C98\u8D34\u8FDB\u6765"
      );
    }
    url = url.replace(/^https?:\/\/xhs\.com\//i, "https://xhslink.com/");
    const domain = new URL(url).hostname;
    let id;
    if (NOTE_HOSTS.includes(domain)) {
      id = extractId2(url);
    } else {
      url = await getRealUrl2(url);
      id = extractId2(url);
    }
    if (!id) {
      throw new Error(`\u94FE\u63A5\u683C\u5F0F\u9519\u8BEF\uFF0C\u65E0\u6CD5\u63D0\u53D6ID\u3002\u5904\u7406\u540E\u7684\u94FE\u63A5: ${url}`);
    }
    let response = await requestPage2(url, EDGE_USER_AGENT);
    if (!response) {
      throw new Error("\u89E3\u6790\u5931\u8D25\uFF1A\u5206\u4EAB\u9875\u6293\u53D6\u5931\u8D25\uFF08\u8BF7\u6C42\u88AB\u62D2\u6216\u8D85\u65F6\uFF09");
    }
    let data = extractJson(response, id);
    if (!data) {
      response = await requestPage2(url, BACKUP_UA) || response;
      data = extractJson(response, id);
    }
    if (!data) {
      let host = domain;
      try {
        host = new URL(url).hostname || domain;
      } catch {
      }
      data = await tryParseWithToken(url, id, response, host);
    }
    if (data) {
      return { success: true, data };
    }
    throw new Error(
      "\u89E3\u6790\u5931\u8D25\uFF1A\u9875\u9762\u91CC\u6CA1\u6709\u53EF\u7528\u7684 __INITIAL_STATE__ \u7B14\u8BB0\u6570\u636E\uFF0C\u5E26 xsec_token \u7684\u8BE6\u60C5\u63A5\u53E3\u4E5F\u6CA1\u53D6\u5230\uFF08\u901A\u5E38\u662F\u88AB\u98CE\u63A7\uFF0C\u6216\u9875\u9762\u7ED3\u6784\u5DF2\u53D8\u66F4\uFF09"
    );
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "\u89E3\u6790\u5931\u8D25",
      code: 400
    };
  }
}
function stripTags2(text) {
  return text.replace(/<[^>]*>/g, "");
}

// src/tools/media/ks.ts
var USER_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1 Edg/122.0.0.0";
var ALLOWED_DOMAINS2 = [
  "kuaishou.com",
  "kuaishouapp.com",
  "gifshow.com",
  "chenzhongtech.com",
  "kwimgs.com",
  "yximgs.com",
  "ksapisrv.com"
];
function extractKuaishouUrl(text) {
  const shortMatch = text.match(/https?:\/\/v\.kuaishou\.com\/[\w-]+/i);
  if (shortMatch) return shortMatch[0].trim();
  const anyMatch = text.match(/https?:\/\/[^\s]*kuaishou\.com[^\s]*/i);
  if (anyMatch) return anyMatch[0].trim().replace(/[^\w\-./?=&:#]+$/i, "");
  return text.trim();
}
async function getRedirectedUrl(url) {
  try {
    return await followRedirect(url, USER_AGENT, (u) => isAllowedDomain(u, ALLOWED_DOMAINS2));
  } catch {
    return null;
  }
}
async function curlRequest(url) {
  try {
    return await fetchText(
      url,
      {
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
          "Accept-Language": "zh-CN,zh;q=0.9",
          "Cache-Control": "no-cache",
          Pragma: "no-cache",
          "Upgrade-Insecure-Requests": "1"
        }
      },
      USER_AGENT
    );
  } catch {
    return false;
  }
}
function extractContentIdAndType(url) {
  const patterns = {
    "short-video": /short-video\/([^?]+)/,
    "long-video": /long-video\/([^?]+)/,
    photo: /photo\/([^?]+)/
  };
  for (const [type, pattern] of Object.entries(patterns)) {
    const match = url.match(pattern);
    if (match) return [type, match[1]];
  }
  return ["", ""];
}
var VIDEO_EXT = /\.(mp4|mov|m4v|webm|flv|m3u8)(?:[?#]|$)/i;
function isVideoEntry(path) {
  return VIDEO_EXT.test(path);
}
function cdnUrl(cdnList, fallbackCdn, path) {
  const list = Array.isArray(cdnList) ? cdnList : [];
  const cdn = list[0]?.cdn || fallbackCdn;
  return `https://${cdn}/${String(path || "").replace(/^\/+/, "")}`;
}
function sleep3(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function extractKsMeta(photo, title) {
  const n = (v) => {
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
  };
  const tags = [];
  for (const m of title.matchAll(/#([^\s#]+)/g)) {
    const t = m[1]?.trim();
    if (t && !tags.includes(t)) tags.push(t);
  }
  return {
    like: n(photo.likeCount ?? photo.like_count),
    view: n(photo.viewCount ?? photo.view_count ?? photo.playCount ?? photo.photoViewCount),
    comment: n(photo.commentCount ?? photo.comment_count),
    share: n(photo.shareCount ?? photo.share_count ?? photo.forwardCount),
    tags
  };
}
function filterMediaData(data) {
  const filtered = {};
  for (const [key, value] of Object.entries(data)) {
    if (!key.startsWith("tusjoh")) continue;
    const item = value;
    if (item.fid !== void 0 || item.photo !== void 0) {
      filtered[key] = value;
    }
  }
  return filtered;
}
function buildMusicInfo(photo) {
  const musicSource = photo.music ?? photo.soundTrack ?? {};
  return {
    name: musicSource.name ?? "",
    artist: musicSource.artist ?? "",
    cover: musicSource.imageUrls?.[0]?.url ?? musicSource.avatarUrls?.[0]?.url ?? "",
    url: musicSource.audioUrls?.[0]?.url ?? ""
  };
}
function parseInitState(pageContent) {
  let jsonString = extractBalancedJsonFrom(pageContent, "window.INIT_STATE");
  if (!jsonString) return null;
  jsonString = jsonString.replace(/;\s*$/, "");
  let data;
  try {
    data = JSON.parse(jsonString);
  } catch {
    let cleaned = jsonString.replace(/\\"/g, '"').replace(
      /"\{"err_msg":"launchApplication:fail"\}"/g,
      '"err_msg","launchApplication:fail"'
    ).replace(
      /"\{"err_msg":"system:access_denied"\}"/g,
      '"err_msg","system:access_denied"'
    );
    try {
      data = JSON.parse(cleaned);
    } catch (e) {
      return { code: 500, msg: `JSON\u89E3\u6790\u9519\u8BEF: ${e instanceof Error ? e.message : "unknown"}` };
    }
  }
  const filteredData = filterMediaData(data);
  if (!Object.keys(filteredData).length) return null;
  const firstItem = Object.values(filteredData)[0];
  const photo = firstItem.photo ?? {};
  const musicInfo = buildMusicInfo(photo);
  const extParams = photo.ext_params;
  const atlasInfo = extParams?.atlas;
  const imageList = atlasInfo?.list ?? [];
  if (imageList.length) {
    const title = photo.caption ?? "";
    const meta = extractKsMeta(photo, title);
    const staticPaths = imageList.filter((p) => !isVideoEntry(p));
    const videoPaths = imageList.filter((p) => isVideoEntry(p));
    const images = staticPaths.map((p) => cdnUrl(atlasInfo?.cdnList, "tx2.a.yximgs.com", p));
    const videos = videoPaths.map((p) => cdnUrl(atlasInfo?.cdnList, "tx2.a.yximgs.com", p));
    const musicPath = String(atlasInfo?.music ?? "");
    const music = {
      name: "",
      artist: "",
      cover: "",
      url: musicPath ? cdnUrl(atlasInfo?.musicCdnList, "txmov2.a.kwimgs.com", musicPath) : ""
    };
    const onlyVideo = images.length === 0 && videos.length > 0;
    return {
      code: 200,
      msg: "success",
      data: {
        type: onlyVideo ? "video" : "image",
        title,
        author: photo.userName ?? "",
        avatar: photo.headUrl ?? "",
        count: imageList.length,
        like: meta.like,
        view: meta.view,
        comment: meta.comment,
        share: meta.share,
        tags: meta.tags,
        time: Number(photo.timestamp) || 0,
        music,
        // 一律 https：面板通过 HTTPS 访问时，明文地址会被浏览器按混合内容拦掉
        images,
        ...!onlyVideo && videos.length ? { liveItems: videos.map((v) => ({ image: "", video: v })) } : {},
        cover: onlyVideo ? photo.coverUrls?.[0]?.url ?? "" : images[0] ?? "",
        url: onlyVideo ? videos[0] ?? "" : images[0] ?? "",
        api: 1
      }
    };
  }
  if (photo.photoType === "SINGLE_PICTURE" || photo.singlePicture === true) {
    const coverUrls = photo.coverUrls;
    const imageUrl = coverUrls?.[0]?.url ?? "";
    if (imageUrl) {
      const title = photo.caption ?? "";
      const meta = extractKsMeta(photo, title);
      return {
        code: 200,
        msg: "\u89E3\u6790\u6210\u529F",
        data: {
          type: "image",
          author: photo.userName ?? "",
          avatar: photo.headUrl ?? "",
          like: meta.like,
          view: meta.view,
          comment: meta.comment,
          share: meta.share,
          tags: meta.tags,
          time: Number(photo.timestamp) || 0,
          title,
          cover: imageUrl,
          url: imageUrl,
          images: [imageUrl],
          music: musicInfo
        }
      };
    }
  }
  if (photo.mainMvUrls || photo.photoType === "VIDEO") {
    const mainMvUrls = photo.mainMvUrls;
    let videoUrl = mainMvUrls?.[0]?.url ?? "";
    const manifest = photo.manifest;
    if (!videoUrl) {
      videoUrl = manifest?.adaptationSet?.[0]?.representation?.[0]?.url ?? "";
    }
    if (videoUrl) {
      const coverUrls = photo.coverUrls;
      const title = photo.caption ?? "";
      const meta = extractKsMeta(photo, title);
      return {
        code: 200,
        msg: "\u89E3\u6790\u6210\u529F",
        data: {
          type: "video",
          author: photo.userName ?? "",
          avatar: photo.headUrl ?? "",
          like: meta.like,
          view: meta.view,
          comment: meta.comment,
          share: meta.share,
          tags: meta.tags,
          time: Number(photo.timestamp) || 0,
          title,
          cover: coverUrls?.[0]?.url ?? "",
          url: videoUrl,
          music: musicInfo
        }
      };
    }
  }
  return null;
}
function parseApolloState(pageContent, contentId, contentType) {
  let raw = extractBalancedJsonFrom(pageContent, "window.__APOLLO_STATE__");
  if (!raw) return null;
  let cleanedData = raw.replace(/function\s*\([^)]*\)\s*{[^}]*}/g, ":").replace(/,\s*(?=}|])/g, "").replace(/;\(:?\(\)\);/g, "");
  let apolloState;
  try {
    apolloState = JSON.parse(cleanedData);
  } catch {
    return null;
  }
  const videoInfo = apolloState.defaultClient;
  if (!videoInfo) return null;
  const key = `VisionVideoDetailPhoto:${contentId}`;
  const videoData = videoInfo[key];
  if (!videoData) return null;
  let authorData = null;
  for (const k of Object.keys(videoInfo)) {
    if (k.startsWith("VisionVideoDetailAuthor:")) {
      authorData = videoInfo[k];
      break;
    }
  }
  let videoUrl = "";
  if (contentType === "long-video") {
    const manifestH265 = videoData.manifestH265;
    videoUrl = manifestH265?.json?.adaptationSet?.[0]?.representation?.[0]?.backupUrl?.[0] ?? "";
  } else {
    videoUrl = videoData.photoUrl ?? "";
  }
  if (!videoUrl) return null;
  const title = videoData.caption ?? "";
  const meta = extractKsMeta(videoData, title);
  return {
    code: 200,
    msg: "\u89E3\u6790\u6210\u529F",
    data: {
      type: contentType === "photo" ? "image" : "video",
      author: authorData?.name ?? "",
      avatar: authorData?.headerUrl ?? "",
      title,
      cover: videoData.coverUrl ?? "",
      url: videoUrl,
      like: meta.like || Number(videoData.likeCount) || 0,
      view: meta.view,
      comment: meta.comment,
      share: meta.share,
      tags: meta.tags,
      time: 0
    }
  };
}
async function parse4(urlInput) {
  const url = cleanUrlTail(extractKuaishouUrl(urlInput));
  if (!url) return { code: 201, msg: "url\u4E3A\u7A7A" };
  try {
    const redirectUrl = await getRedirectedUrl(url);
    if (!redirectUrl) return { code: 400, msg: "\u89E3\u6790\u5931\u8D25\uFF1A\u77ED\u94FE\u8DF3\u8F6C\u5931\u8D25\uFF08v.kuaishou.com \u65E0\u54CD\u5E94 / \u88AB\u62E6\u622A\uFF0C\u6216\u8DF3\u8F6C\u5230\u4E86\u975E\u5FEB\u624B\u57DF\u540D\uFF09" };
    const [contentType, contentId] = extractContentIdAndType(redirectUrl);
    if (!contentId) {
      return { code: 400, msg: `\u89E3\u6790\u5931\u8D25\uFF1A\u65E0\u6CD5\u8BC6\u522B\u7684\u94FE\u63A5\u7C7B\u578B\uFF08\u8DF3\u8F6C\u540E ${redirectUrl.slice(0, 80)}\uFF09` };
    }
    let fetchFailed = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await sleep3(300 + Math.floor(Math.random() * 400));
      const pageContent = await curlRequest(redirectUrl);
      if (pageContent === false) {
        fetchFailed = true;
        continue;
      }
      const result = parseInitState(pageContent) ?? parseApolloState(pageContent, contentId, contentType);
      if (result) return result;
    }
    if (fetchFailed) return { code: 500, msg: "\u89E3\u6790\u5931\u8D25\uFF1A\u5206\u4EAB\u9875\u6293\u53D6\u5931\u8D25\uFF08\u8BF7\u6C42\u5931\u8D25\u6216\u8D85\u65F6\uFF09" };
    return {
      code: 404,
      msg: "\u89E3\u6790\u5931\u8D25\uFF1A\u5206\u4EAB\u9875\u91CC\u6CA1\u6709 INIT_STATE \u4E5F\u6CA1\u6709 Apollo \u6570\u636E\uFF08\u5DF2\u91CD\u8BD5 3 \u6B21\uFF0C\u901A\u5E38\u662F\u88AB\u98CE\u63A7\uFF0C\u6216\u9875\u9762\u7ED3\u6784\u5DF2\u53D8\u66F4\uFF09"
    };
  } catch (e) {
    return { code: 500, msg: e instanceof Error ? e.message : "\u89E3\u6790\u5931\u8D25" };
  }
}

// src/tools/media/tg.ts
var ALLOWED_DOMAINS3 = ["t.me", "telegram.me", "telegram.dog", "telegram.org"];
var MEDIA_DOMAINS = ["telesco.pe"];
var DEADLINE_MS = 2e4;
var TITLE_MAX = 80;
function output2(code, msg, data) {
  return data ? { code, msg, data } : { code, msg };
}
function extractTelegramLink(text) {
  const m = String(text || "").match(
    /(?:https?:\/\/)?(?:www\.|m\.)?(?:t\.me|telegram\.me|telegram\.dog)\/[^\s"'<>)\]]*/i
  );
  return m ? m[0] : null;
}
function resolvePostRef(text) {
  const link = extractTelegramLink(text);
  if (!link) return { ok: false, msg: "\u4E0D\u662F Telegram \u5E16\u5B50\u94FE\u63A5" };
  const parts = link.replace(/^https?:\/\//i, "").replace(/^(?:www\.|m\.)?/i, "").replace(/^(?:t\.me|telegram\.me|telegram\.dog)\//i, "").split(/[?#]/)[0].split("/").filter(Boolean);
  if (parts[0]?.toLowerCase() === "s") parts.shift();
  const head = parts[0] ?? "";
  if (head.toLowerCase() === "c") {
    return {
      ok: false,
      msg: "\u8FD9\u662F\u79C1\u6709\u9891\u9053\u7684\u5185\u90E8\u94FE\u63A5\uFF08t.me/c/\u2026\uFF09\uFF0C\u516C\u5F00\u9875\u9762\u8BFB\u4E0D\u5230\uFF1A\u9700\u8981 Telegram \u8D26\u53F7\uFF08api_id + \u767B\u5F55\u4F1A\u8BDD\uFF09\u624D\u80FD\u4E0B\u8F7D"
    };
  }
  if (head.startsWith("+") || head.toLowerCase() === "joinchat") {
    return {
      ok: false,
      msg: "\u8FD9\u662F\u7FA4\u7EC4\u9080\u8BF7\u94FE\u63A5\uFF08t.me/+\u2026\uFF09\uFF0C\u4E0D\u662F\u5E16\u5B50\u94FE\u63A5\uFF1B\u8BF7\u6539\u7528\u5177\u4F53\u5E16\u5B50\u5730\u5740\uFF08t.me/\u9891\u9053/\u5E16\u53F7\uFF09"
    };
  }
  const channel = head;
  const id = parts[1] ?? "";
  if (!channel) return { ok: false, msg: "\u94FE\u63A5\u91CC\u6CA1\u6709\u9891\u9053\u540D" };
  if (!id) {
    return {
      ok: false,
      msg: `\u8FD9\u662F\u9891\u9053\u94FE\u63A5\uFF08@${channel}\uFF09\uFF0C\u8BF7\u7ED9\u5177\u4F53\u5E16\u5B50\u5730\u5740\uFF0C\u4F8B\u5982 https://t.me/${channel}/1`
    };
  }
  if (!/^\d{1,20}$/.test(id)) return { ok: false, msg: `\u5E16\u5B50\u7F16\u53F7\u65E0\u6548\uFF1A${id}` };
  if (!/^[A-Za-z0-9_]{3,64}$/.test(channel)) return { ok: false, msg: `\u9891\u9053\u540D\u65E0\u6548\uFF1A${channel}` };
  return { ok: true, channel, id };
}
var NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  middot: "\xB7",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  laquo: "\xAB",
  raquo: "\xBB",
  ldquo: "\u201C",
  rdquo: "\u201D",
  lsquo: "\u2018",
  rsquo: "\u2019"
};
function entityChar(code) {
  if (!Number.isFinite(code) || code <= 0 || code > 1114111) return "";
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}
function decodeEntities(raw) {
  return String(raw || "").replace(/&#x([0-9a-f]+);/gi, (_m, hex) => entityChar(parseInt(hex, 16))).replace(/&#(\d+);/g, (_m, dec) => entityChar(Number(dec))).replace(
    /&([a-z]+);/gi,
    (whole, name) => NAMED_ENTITIES[name.toLowerCase()] ?? whole
  );
}
function decodeAttr(raw) {
  return decodeEntities(raw).trim();
}
function textOf(html) {
  return decodeEntities(
    String(html || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "")
  ).replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function extractError(html) {
  const m = html.match(/tgme_widget_message_error[^>]*>([\s\S]{0,600}?)<\/div>/i);
  if (!m) return "";
  const text = textOf(m[1]);
  if (!text) return "\u9875\u9762\u8FD4\u56DE\u4E86\u9519\u8BEF";
  if (/not found/i.test(text)) return `${text}\uFF08\u5E16\u5B50\u5DF2\u5220\u9664\u3001\u9891\u9053\u6539\u540D\uFF0C\u6216\u8BE5\u9891\u9053\u672A\u516C\u5F00\uFF09`;
  return text;
}
function extractAuthor(html) {
  const m = html.match(/tgme_widget_message_owner_name[^>]*>([\s\S]{0,200}?)<\/a>/i);
  return m ? textOf(m[1]) : "";
}
function extractText(html) {
  const m = html.match(/tgme_widget_message_text[^>]*>([\s\S]{0,8000}?)<\/div>/i);
  return m ? textOf(m[1]) : "";
}
function extractPublishTime(html) {
  const m = html.match(/<time[^>]*datetime="([^"]+)"/i);
  if (!m) return void 0;
  const d = new Date(m[1]);
  if (Number.isNaN(d.getTime())) return void 0;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function extractDuration(html) {
  const m = html.match(/<time[^>]*duration[^>]*>([\d:]+)<\/time>/i);
  if (!m) return null;
  const parts = m[1].split(":").map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}
function extractVideos(html) {
  const out = [];
  for (const m of html.matchAll(/<video[^>]+src="([^"]+)"/gi)) {
    const url = decodeAttr(m[1]);
    if (url && !out.includes(url)) out.push(url);
  }
  return out;
}
function extractPhotos(html) {
  const out = [];
  for (const m of html.matchAll(
    /tgme_widget_message_photo_wrap[^>]*background-image\s*:\s*url\(['"]?([^'")]+)['"]?\)/gi
  )) {
    const url = decodeAttr(m[1]);
    if (url && !out.includes(url)) out.push(url);
  }
  return out;
}
function extractVideoThumb(html) {
  const m = html.match(
    /tgme_widget_message_video_thumb[^>]*background-image\s*:\s*url\(['"]?([^'")]+)['"]?\)/i
  );
  return m ? decodeAttr(m[1]) : "";
}
function extractBlockedLabel(html) {
  const m = html.match(/message_media_not_supported_label[^>]*>([\s\S]{0,300}?)<\/div>/i);
  if (!m) return "";
  const text = textOf(m[1]);
  return /open telegram/i.test(text) ? text : "";
}
function extractDocumentName(html) {
  const name = html.match(
    /tgme_widget_message_document_title[^>]*>([\s\S]{0,300}?)(?:<\/div>|<\/span>)/i
  );
  const extra = html.match(
    /tgme_widget_message_document_extra[^>]*>([\s\S]{0,200}?)(?:<\/div>|<\/span>)/i
  );
  const title = name ? textOf(name[1]) : "";
  const size = extra ? textOf(extra[1]) : "";
  if (!title && !size) return "";
  return size ? `${title}\uFF08${size}\uFF09` : title;
}
function describeNoMedia(html) {
  const docName = extractDocumentName(html);
  if (docName) {
    return {
      code: 415,
      msg: `\u8FD9\u662F\u6587\u4EF6\u5E16\uFF1A${docName}\u3002Telegram \u7684\u516C\u5F00\u7F51\u9875\u53EA\u5217\u6587\u4EF6\u540D\u548C\u5927\u5C0F\uFF0C\u4E0D\u7ED9\u4E0B\u8F7D\u5730\u5740\uFF0C\u8BF7\u5728 Telegram App \u5185\u67E5\u770B\u6216\u4FDD\u5B58`
    };
  }
  if (/tgme_widget_message_poll\b/i.test(html)) {
    return { code: 400, msg: "\u8BE5\u5E16\u662F\u6295\u7968\uFF0C\u6CA1\u6709\u53EF\u4E0B\u8F7D\u7684\u5A92\u4F53" };
  }
  if (extractBlockedLabel(html)) {
    return {
      code: 415,
      msg: "\u8FD9\u6761\u5E16\u5B50\u7684\u9644\u4EF6\u4E0D\u5BF9\u7F51\u9875\u516C\u5F00\uFF1A\u6587\u4EF6\u3001\u97F3\u9891\u3001\u8BED\u97F3\u8FD9\u7C7B\u5185\u5BB9 Telegram \u53EA\u5728 App \u5185\u5C55\u793A\uFF0C\u516C\u5F00\u9875\u9762\u91CC\u6CA1\u6709\u6587\u4EF6\u540D\u4E5F\u6CA1\u6709\u4E0B\u8F7D\u5730\u5740\uFF0C\u8BF7\u5728 Telegram App \u5185\u67E5\u770B\u6216\u4FDD\u5B58"
    };
  }
  return { code: 400, msg: "\u8BE5\u5E16\u6CA1\u6709\u89C6\u9891\u6216\u56FE\u7247\uFF08\u7EAF\u6587\u5B57\u5E16\uFF09" };
}
function pageAllowed(url) {
  return isAllowedDomain(url, ALLOWED_DOMAINS3);
}
function mediaAllowed(url) {
  return isAllowedDomain(url, MEDIA_DOMAINS);
}
async function fetchEmbedPage(embedUrl, deadline) {
  const headers = {
    "User-Agent": DEFAULT_USER_AGENT,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
  };
  const failures = [];
  if (proxyConfigured() && !deadline.expired()) {
    try {
      const res = await proxyFetch(embedUrl, {
        headers,
        timeoutMs: Math.min(PAGE_TIMEOUT_MS, deadline.leftMs()),
        maxRedirects: 3,
        isAllowedRedirect: pageAllowed
      });
      if (res.ok) return { ok: true, html: await res.text() };
      failures.push(`\u4EE3\u7406\u8FD4\u56DE HTTP ${res.status}`);
    } catch (e) {
      failures.push(`\u4EE3\u7406\u8BF7\u6C42\u5931\u8D25\uFF08${e instanceof Error ? e.message : "\u672A\u77E5\u539F\u56E0"}\uFF09`);
    }
  }
  if (!deadline.expired()) {
    const direct = await fetchFollowingAllowedRedirects({
      url: embedUrl,
      headers,
      isAllowed: pageAllowed,
      maxRedirects: 3,
      timeoutMs: Math.min(PAGE_TIMEOUT_MS, deadline.leftMs())
    });
    if (direct.ok) return { ok: true, html: await direct.response.text() };
    failures.push(direct.message);
  }
  const hint = proxyConfigured() ? "" : "\uFF08t.me \u5728\u56FD\u5185\u65E0\u6CD5\u76F4\u8FDE\uFF1A\u628A X_PROXY_URL \u6307\u5411\u672C\u673A\u4EE3\u7406\u540E\u518D\u8BD5\uFF09";
  return { ok: false, msg: `\u6293\u53D6\u5E16\u5B50\u9875\u9762\u5931\u8D25${hint}\uFF1B${failures.join("\uFF1B")}` };
}
async function probeVideoSize(videoUrl, deadline) {
  const headers = { "User-Agent": DEFAULT_USER_AGENT, Range: "bytes=0-0" };
  const timeoutMs = Math.min(PAGE_TIMEOUT_MS, deadline.leftMs());
  let res = null;
  if (proxyConfigured()) {
    try {
      res = await proxyFetch(videoUrl, {
        headers,
        timeoutMs,
        maxRedirects: 3,
        isAllowedRedirect: mediaAllowed
      });
    } catch {
      res = null;
    }
  }
  if (!res) {
    const direct = await fetchFollowingAllowedRedirects({
      url: videoUrl,
      headers,
      isAllowed: mediaAllowed,
      maxRedirects: 3,
      timeoutMs
    });
    if (!direct.ok) return { expired: false, failure: direct.message };
    res = direct.response;
  }
  const okStatus = res.ok;
  const status = res.status;
  const contentRange = res.headers.get("content-range");
  const contentLength = res.headers.get("content-length");
  res.body?.cancel().catch(() => {
  });
  if (!okStatus) {
    return {
      expired: status === 404,
      failure: `HTTP ${status}`
    };
  }
  const total = contentRange ? Number(contentRange.split("/")[1]) : Number(contentLength);
  return { expired: false, sizeText: Number.isFinite(total) && total > 0 ? formatBytes(total) : void 0 };
}
function formatBytes(n) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)}GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(2)}MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)}KB`;
  return `${n}B`;
}
function splitTitleAndDesc(text) {
  const clean = String(text || "").trim();
  if (!clean) return { title: "", description: "" };
  const lines = clean.split("\n");
  const firstLine = lines[0].trim();
  const rest = lines.slice(1).join("\n").trim();
  const truncated = firstLine.length > TITLE_MAX;
  const title = truncated ? `${firstLine.slice(0, TITLE_MAX)}\u2026` : firstLine;
  return { title, description: rest || (truncated ? clean : "") };
}
async function parse5(urlInput) {
  const ref = resolvePostRef(urlInput);
  if (!ref.ok) return output2(400, ref.msg);
  const embedUrl = `https://t.me/${ref.channel}/${ref.id}?embed=1&single`;
  if (!pageAllowed(embedUrl)) return output2(400, "\u975E Telegram \u57DF\u540D\u94FE\u63A5");
  const deadline = createDeadline(DEADLINE_MS);
  let page;
  try {
    page = await fetchEmbedPage(embedUrl, deadline);
  } catch (e) {
    return output2(502, e instanceof Error ? e.message : "\u89E3\u6790\u5931\u8D25");
  }
  if (!page.ok) return output2(502, `\u89E3\u6790\u5931\u8D25\uFF1A${page.msg}`);
  const html = page.html;
  const errText = extractError(html);
  if (errText) return output2(404, `\u65E0\u6CD5\u89E3\u6790\u8BE5\u5E16\uFF1A${errText}`);
  if (!/tgme_widget_message/i.test(html)) {
    return output2(502, "\u89E3\u6790\u5931\u8D25\uFF1A\u5E16\u5B50\u9875\u9762\u7ED3\u6784\u5DF2\u53D8\u66F4\uFF08\u6CA1\u627E\u5230\u6D88\u606F\u5BB9\u5668\uFF09");
  }
  const videos = extractVideos(html);
  const photos = extractPhotos(html);
  const videoThumb = extractVideoThumb(html);
  if (!videos.length && !photos.length) {
    const noMedia = describeNoMedia(html);
    return output2(noMedia.code, noMedia.msg);
  }
  const text = extractText(html);
  const { title, description } = splitTitleAndDesc(text);
  const type = videos.length ? "video" : "image";
  const videoUrl = videos[0] ?? "";
  let sizeText;
  let warning = "";
  if (videoUrl && !deadline.expired()) {
    const probe = await probeVideoSize(videoUrl, deadline);
    sizeText = probe.sizeText;
    if (probe.expired) {
      warning = "\u89C6\u9891\u76F4\u94FE\u5DF2\u5931\u6548\uFF08CDN \u8FD4\u56DE 404\uFF09\uFF0C\u4E0B\u8F7D\u524D\u8BF7\u91CD\u65B0\u89E3\u6790\u3002";
    }
  }
  if (videos.length > 1) {
    const extra = `\u8BE5\u5E16\u5305\u542B ${videos.length} \u4E2A\u89C6\u9891\uFF0C\u8FD9\u91CC\u53EA\u5C55\u793A\u7B2C 1 \u4E2A\u3002`;
    warning = warning ? `${warning} ${extra}` : extra;
  }
  return output2(200, "\u89E3\u6790\u6210\u529F", {
    type,
    title,
    description,
    author: extractAuthor(html),
    // 视频帖优先用视频自己的缩略图，纯图帖用第一张图
    cover: videoThumb || photos[0] || "",
    url: videoUrl,
    images: photos,
    duration: extractDuration(html),
    publishTime: extractPublishTime(html),
    ...sizeText ? { sizeText } : {},
    videoCount: videos.length,
    ...warning ? { message: warning } : {}
  });
}

// src/tools/media/tt.ts
var ALLOWED_DOMAINS4 = ["tiktok.com", "tiktokv.com", "tiktokcdn.com", "musical.ly"];
var UA_COBALT_LIKE = "kakake/0.4.15 (+tiktok-webapp)";
var UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
var UA_ANDROID = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36";
var UA_DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";
var UA_SHORT_LINK = UA_DESKTOP.split(" Chrome/")[0];
var FETCH_UA_LIST = [UA_COBALT_LIKE, UA_IPHONE, UA_ANDROID, UA_DESKTOP];
function output3(code, msg, data) {
  return data ? { code, msg, data } : { code, msg };
}
function extractTikTokUrl(text) {
  const pathShort = text.match(/https?:\/\/(?:www\.)?tiktok\.com\/t\/[\w-]+\/?(?:\?[^\s]*)?/i);
  if (pathShort) return cleanUrlTail(pathShort[0]);
  const vm = text.match(/https?:\/\/(?:vm|vt|t)\.tiktok\.com\/[\w-]+\/?(?:\?[^\s]*)?/i);
  if (vm) return cleanUrlTail(vm[0]);
  const video = text.match(
    /https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[^/\s]+\/video\/\d+(?:\?[^\s]*)?/i
  );
  if (video) return cleanUrlTail(video[0]);
  const photo = text.match(
    /https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[^/\s]+\/photo\/\d+(?:\?[^\s]*)?/i
  );
  if (photo) return cleanUrlTail(photo[0]);
  const any = text.match(/https?:\/\/[^\s]*tiktok\.com\/[^\s]*/i);
  if (any) return cleanUrlTail(any[0]);
  return cleanUrlTail(text.trim());
}
function mergeCookies(...parts) {
  const map = /* @__PURE__ */ new Map();
  for (const part of parts) {
    for (const piece of String(part || "").split(";")) {
      const s = piece.trim();
      if (!s || !s.includes("=")) continue;
      const eq = s.indexOf("=");
      const k = s.slice(0, eq).trim();
      const v = s.slice(eq + 1).trim();
      if (k) map.set(k, v);
    }
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}
function pickCookieHeader(res) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  if (list.length) {
    return list.map((c) => c.split(";")[0].trim()).filter(Boolean).join("; ");
  }
  const single = res.headers.get("set-cookie");
  if (!single) return "";
  return single.split(",").map((p) => p.split(";")[0].trim()).filter((s) => s.includes("=")).join("; ");
}
function extractVideoId(url) {
  const m = String(url || "").match(/\/video\/(\d+)/i) || String(url || "").match(/\/photo\/(\d+)/i) || String(url || "").match(/\/v\/(\d+)/i) || String(url || "").match(/[?&]item_id=(\d+)/i) || String(url || "").match(/[?&]aweme_id=(\d+)/i);
  return m?.[1] ?? null;
}
function extractShortLinkCode(url) {
  const m = String(url || "").match(/(?:vm|vt|t)\.tiktok\.com\/([\w-]+)/i) || String(url || "").match(/tiktok\.com\/t\/([\w-]+)/i);
  return m?.[1] ?? null;
}
async function resolveShortLinkPostId(shortCode) {
  try {
    const res = await fetchWithTimeout(`https://vt.tiktok.com/${shortCode}`, {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": UA_SHORT_LINK }
    });
    const loc = res.headers.get("location") || "";
    if (loc) {
      const postId2 = extractVideoId(loc);
      if (postId2) return { postId: postId2, finalUrl: loc };
    }
    const html = await res.text();
    if (html.startsWith('<a href="https://')) {
      const href = html.split('<a href="')[1]?.split("?")[0] || "";
      const postId2 = extractVideoId(href);
      if (postId2) return { postId: postId2, finalUrl: href };
    }
    const fromHtml = html.match(/https?:\/\/(?:www\.)?tiktok\.com\/@[^/\s"']+\/(?:video|photo)\/\d+/i)?.[0] || "";
    const postId = extractVideoId(fromHtml) || extractVideoId(html);
    if (postId) return { postId, finalUrl: fromHtml || `https://www.tiktok.com/@i/video/${postId}` };
  } catch {
  }
  return null;
}
function extractBalancedObject(src, fromIdx) {
  const braceStart = src.indexOf("{", fromIdx);
  if (braceStart < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  let quote = "";
  for (let i = braceStart; i < src.length; i++) {
    const ch = src[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === quote) inString = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return src.slice(braceStart, i + 1);
    }
  }
  return null;
}
function extractUniversalJson(html) {
  const marker = 'id="__UNIVERSAL_DATA_FOR_REHYDRATION__"';
  const alt = "id='__UNIVERSAL_DATA_FOR_REHYDRATION__'";
  let idx = html.indexOf(marker);
  if (idx < 0) idx = html.indexOf(alt);
  if (idx >= 0) {
    const gt = html.indexOf(">", idx);
    const end = html.indexOf("</script>", gt);
    if (gt >= 0 && end > gt) {
      const raw = html.slice(gt + 1, end).trim();
      try {
        return JSON.parse(raw);
      } catch {
      }
    }
  }
  const re = /<script\b[^>]*\bid=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>\s*([\s\S]*?)\s*<\/script>/i;
  const m = html.match(re);
  if (m?.[1]) {
    try {
      return JSON.parse(m[1]);
    } catch {
    }
  }
  const start = html.indexOf("__UNIVERSAL_DATA_FOR_REHYDRATION__");
  if (start >= 0) {
    const raw = extractBalancedObject(html, start);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {
      }
    }
  }
  return null;
}
function pickItemStruct(root) {
  const scope = root.__DEFAULT_SCOPE__ || {};
  const candidates = [
    scope["webapp.video-detail"],
    scope["webapp.reflow.video.detail"]
  ];
  for (const block of candidates) {
    const item = block?.itemInfo?.itemStruct;
    if (item && typeof item === "object") return item;
  }
  return null;
}
function extractItemStructFromHtml(html) {
  const uni = extractUniversalJson(html);
  if (uni) {
    const item = pickItemStruct(uni);
    if (item) return item;
  }
  const key = '"itemStruct"';
  let from = 0;
  while (from < html.length) {
    const idx = html.indexOf(key, from);
    if (idx < 0) break;
    const colon = html.indexOf(":", idx + key.length);
    if (colon < 0) break;
    const raw = extractBalancedObject(html, colon);
    if (raw) {
      try {
        const obj = JSON.parse(raw);
        if (obj && (obj.video || obj.id || obj.desc)) return obj;
      } catch {
      }
    }
    from = idx + key.length;
  }
  return null;
}
function firstUrl(value) {
  if (typeof value === "string" && /^https?:\/\//i.test(value)) return value;
  if (Array.isArray(value)) {
    for (const x of value) {
      const u = firstUrl(x);
      if (u) return u;
    }
  }
  if (value && typeof value === "object") {
    const o = value;
    for (const k of ["urlList", "UrlList", "url", "Url"]) {
      const u = firstUrl(o[k]);
      if (u) return u;
    }
  }
  return "";
}
function pickVideoUrl(video, preferH265 = false) {
  if (!video) return "";
  if (preferH265) {
    const bitrate2 = video.bitrateInfo;
    if (Array.isArray(bitrate2)) {
      for (const b of bitrate2) {
        const codec = String(b?.CodecType ?? b?.codecType ?? "");
        if (/h265|hevc/i.test(codec)) {
          const u = firstUrl(
            b?.PlayAddr ?? b?.playAddr
          );
          if (u) return u;
        }
      }
    }
  }
  const play = firstUrl(video.playAddr);
  if (play) return play;
  const download = firstUrl(video.downloadAddr);
  if (download) return download;
  const bitrate = video.bitrateInfo;
  if (Array.isArray(bitrate)) {
    for (const b of bitrate) {
      const u = firstUrl(
        b?.PlayAddr ?? b?.playAddr
      );
      if (u) return u;
    }
  }
  return "";
}
function pickImageList(item) {
  const images = [];
  const push = (u) => {
    if (u && !images.includes(u)) images.push(u);
  };
  const imagePost = item.imagePost;
  if (Array.isArray(imagePost?.images)) {
    for (const img of imagePost.images) {
      const list = firstUrl(img?.imageURL) || firstUrl(img?.urlList) || firstUrl(img);
      if (list) {
        const jpegPrefer = (Array.isArray(img?.imageURL?.urlList) ? img.imageURL.urlList.find(
          (p) => String(p).includes(".jpeg?")
        ) : "") || list;
        push(String(jpegPrefer));
      }
    }
  }
  const slideshow = item.image_post_info || item.imagePostInfo;
  if (slideshow && typeof slideshow === "object") {
    const arr = slideshow.images;
    if (Array.isArray(arr)) {
      for (const img of arr) push(firstUrl(img));
    }
  }
  return images.filter(Boolean);
}
function pickMusic(item) {
  const music = item.music;
  if (!music) return void 0;
  const url = firstUrl(music.playUrl);
  if (!url) return void 0;
  return {
    title: music.title ? String(music.title) : void 0,
    author: String(music.authorName || music.author || "") || void 0,
    url
  };
}
async function fetchPage(url, ua, cookie = "") {
  const res = await fetchWithTimeout(url, {
    method: "GET",
    redirect: "follow",
    headers: {
      "User-Agent": ua,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9,zh-CN;q=0.8",
      ...cookie ? { Cookie: cookie } : {}
    }
  }, PAGE_TIMEOUT_MS);
  const nextCookie = mergeCookies(cookie, pickCookieHeader(res));
  const html = await res.text();
  return {
    ok: res.ok,
    status: res.status,
    finalUrl: res.url || url,
    html,
    cookie: nextCookie
  };
}
function formatFromItem(item, cookie) {
  const video = item.video;
  const images = pickImageList(item);
  const streamUrl = pickVideoUrl(video);
  const authorObj = item.author || {};
  const author = String(authorObj.nickname || authorObj.uniqueId || "");
  const title = String(item.desc || "");
  const cover = firstUrl(video?.cover) || firstUrl(video?.originCover) || images[0] || "";
  const durationRaw = Number(video?.duration);
  const videoId = String(item.id || video?.id || "");
  const music = pickMusic(item);
  if (images.length && !streamUrl) {
    return output3(200, "\u89E3\u6790\u6210\u529F", {
      type: "image",
      title,
      author,
      cover,
      url: "",
      duration: null,
      video_id: videoId,
      images,
      ...music ? { music } : {},
      ...cookie ? { cookie } : {}
    });
  }
  if (!streamUrl) return output3(404, "\u672A\u627E\u5230\u89C6\u9891\u76F4\u94FE");
  return output3(200, "\u89E3\u6790\u6210\u529F", {
    type: "video",
    title,
    author,
    cover,
    url: streamUrl,
    duration: Number.isFinite(durationRaw) ? durationRaw : null,
    video_id: videoId,
    ...music ? { music } : {},
    ...cookie ? { cookie } : {}
  });
}
async function parse6(urlInput) {
  const url = extractTikTokUrl(urlInput);
  if (!url) return output3(400, "\u8BF7\u8F93\u5165 TikTok \u94FE\u63A5");
  if (!isAllowedDomain(url, ALLOWED_DOMAINS4)) {
    return output3(400, "\u975E TikTok \u57DF\u540D\u94FE\u63A5");
  }
  const deadline = createDeadline(25 * 1e3);
  try {
    let cookie = "";
    let finalUrl = url;
    let item = null;
    let lastStatus = 0;
    let tried = 0;
    let postId = extractVideoId(url);
    const routes = [];
    if (!postId) {
      const shortCode = extractShortLinkCode(url);
      if (shortCode) {
        routes.push("\u77ED\u94FE\u8DF3\u8F6C");
        const resolved = await resolveShortLinkPostId(shortCode);
        if (resolved) {
          postId = resolved.postId;
          finalUrl = resolved.finalUrl || finalUrl;
        }
      }
    }
    if (postId && !deadline.expired()) {
      routes.push("\u8BE6\u60C5\u9875");
      const detailUrls = [
        `https://www.tiktok.com/@i/video/${postId}`,
        `https://www.tiktok.com/@/video/${postId}`,
        `https://m.tiktok.com/v/${postId}`
      ];
      for (const detailUrl of detailUrls) {
        for (const ua of FETCH_UA_LIST) {
          if (deadline.expired()) break;
          tried += 1;
          const page = await fetchPage(detailUrl, ua, cookie);
          cookie = page.cookie;
          finalUrl = page.finalUrl || finalUrl;
          lastStatus = page.status;
          item = extractItemStructFromHtml(page.html);
          if (item) break;
        }
        if (item || deadline.expired()) break;
      }
    }
    if (!item && !deadline.expired()) {
      routes.push("\u539F\u59CB\u94FE\u63A5");
      for (const ua of FETCH_UA_LIST) {
        if (deadline.expired()) break;
        tried += 1;
        const page = await fetchPage(url, ua, cookie);
        cookie = page.cookie;
        finalUrl = page.finalUrl || finalUrl;
        lastStatus = page.status;
        if (!page.ok && page.status >= 400) continue;
        item = extractItemStructFromHtml(page.html);
        if (item) break;
      }
    }
    if (!item && !deadline.expired()) {
      const id2 = extractVideoId(finalUrl) || postId;
      if (id2 && id2 !== postId) {
        routes.push("\u8DF3\u8F6C\u540E\u8BE6\u60C5\u9875");
        for (const ua of FETCH_UA_LIST) {
          if (deadline.expired()) break;
          tried += 1;
          const page = await fetchPage(`https://www.tiktok.com/@i/video/${id2}`, ua, cookie);
          cookie = page.cookie;
          lastStatus = page.status;
          item = extractItemStructFromHtml(page.html);
          if (item) break;
        }
      }
    }
    if (!item) {
      const detail = `\u5DF2\u5C1D\u8BD5 ${routes.length ? routes.join(" \u2192 ") : "\u65E0\u53EF\u7528\u8DEF\u7EBF"}\uFF0C\u5171 ${tried} \u6B21\u8BF7\u6C42` + (lastStatus ? `\uFF0C\u6700\u540E\u72B6\u6001 HTTP ${lastStatus}` : "");
      if (deadline.expired()) {
        return output3(504, `\u89E3\u6790\u5931\u8D25\uFF1ATikTok \u54CD\u5E94\u592A\u6162\uFF0C\u5DF2\u5230\u603B\u65F6\u9650\uFF08${detail}\uFF09`);
      }
      if (!postId) {
        return output3(400, `\u89E3\u6790\u5931\u8D25\uFF1A\u6CA1\u80FD\u4ECE\u94FE\u63A5\u91CC\u5B9A\u4F4D\u5230\u4F5C\u54C1 ID\uFF08${detail}\uFF09`);
      }
      return output3(404, `\u89E3\u6790\u5931\u8D25\uFF1A\u9875\u9762\u91CC\u6CA1\u6709\u5185\u5D4C\u4F5C\u54C1\u6570\u636E\uFF08${detail}\uFF0C\u901A\u5E38\u662F\u88AB\u98CE\u63A7\u6216\u9875\u9762\u7ED3\u6784\u5DF2\u53D8\u66F4\uFF09`);
    }
    return formatFromItem(item, cookie);
  } catch (e) {
    return output3(500, e instanceof Error ? e.message : "\u89E3\u6790\u5931\u8D25");
  }
}

// src/tools/media/yt.ts
var ALLOWED_DOMAINS5 = [
  "youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "googlevideo.com",
  "ytimg.com"
];
var USER_AGENT2 = "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip";
var INNERTUBE_CLIENT = {
  clientName: "ANDROID",
  clientVersion: "20.10.38",
  androidSdkVersion: 34,
  hl: "en",
  gl: "US"
};
function output4(code, msg, data) {
  return data ? { code, msg, data } : { code, msg };
}
function extractYoutubeUrl(text) {
  const shorts = text.match(
    /https?:\/\/(?:www\.|m\.|music\.)?youtube\.com\/shorts\/[\w-]+(?:\?[^\s]*)?/i
  );
  if (shorts) return cleanUrlTail(shorts[0]);
  const watch = text.match(
    /https?:\/\/(?:www\.|m\.|music\.)?youtube\.com\/watch\?[^\s]*/i
  );
  if (watch) return cleanUrlTail(watch[0]);
  const embed = text.match(
    /https?:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/(?:embed|live)\/[\w-]+(?:\?[^\s]*)?/i
  );
  if (embed) return cleanUrlTail(embed[0]);
  const short = text.match(/https?:\/\/youtu\.be\/[\w-]+(?:\?[^\s]*)?/i);
  if (short) return cleanUrlTail(short[0]);
  const any = text.match(/https?:\/\/[^\s]*youtu(?:\.be|be\.com)[^\s]*/i);
  if (any) return cleanUrlTail(any[0]);
  return cleanUrlTail(text.trim());
}
function extractVideoId2(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.split("/").filter(Boolean)[0];
      return id && /^[\w-]{6,}$/.test(id) ? id : null;
    }
    if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
      const v = u.searchParams.get("v");
      if (v && /^[\w-]{6,}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      const kind = parts[0]?.toLowerCase();
      if (["shorts", "embed", "live", "v"].includes(kind) && parts[1] && /^[\w-]{6,}$/.test(parts[1])) {
        return parts[1];
      }
    }
  } catch {
  }
  const m = url.match(/[?&]v=([\w-]{6,})/i) || url.match(/\/(?:shorts|embed|live|v)\/([\w-]{6,})/i) || url.match(/youtu\.be\/([\w-]{6,})/i);
  return m?.[1] ?? null;
}
function pickCover(details) {
  const thumbs = details?.thumbnail?.thumbnails;
  if (!Array.isArray(thumbs) || !thumbs.length) {
    const id = String(details?.videoId || "");
    return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "";
  }
  const sorted = [...thumbs].sort((a, b) => (Number(b.width) || 0) - (Number(a.width) || 0));
  return String(sorted[0]?.url || "");
}
function pickProgressiveUrl(streamingData) {
  const formats = Array.isArray(streamingData?.formats) ? streamingData.formats : [];
  const candidates = formats.filter((f) => {
    if (!f?.url || typeof f.url !== "string") return false;
    const mime = String(f.mimeType || "");
    return /video\/(mp4|webm)/i.test(mime) && /avc1|vp9|av01|mp4a|opus/i.test(mime);
  });
  if (!candidates.length) return "";
  return pickBest(candidates, 1);
}
function pickAdaptiveVideoUrl(streamingData) {
  const formats = Array.isArray(streamingData?.adaptiveFormats) ? streamingData.adaptiveFormats : [];
  const videoOnly = formats.filter((f) => {
    if (!f?.url || typeof f.url !== "string") return false;
    const mime = String(f.mimeType || "");
    return /video\//i.test(mime) && !/mp4a|opus/i.test(mime);
  });
  if (!videoOnly.length) return "";
  return pickBest(videoOnly, 0);
}
function pickBest(candidates, combined) {
  const codecRank = (f) => {
    const mime = String(f.mimeType || "");
    if (/avc1/i.test(mime)) return 2;
    if (/vp9|vp09/i.test(mime)) return 1;
    return 0;
  };
  const sorted = [...candidates].sort((a, b) => {
    if (combined === 0 && codecRank(a) !== codecRank(b)) return codecRank(b) - codecRank(a);
    const ha = Number(a.height) || 0;
    const hb = Number(b.height) || 0;
    if (hb !== ha) return hb - ha;
    return (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0);
  });
  return sorted[0]?.url || "";
}
async function fetchPlayer(videoId) {
  const body = {
    videoId,
    context: { client: { ...INNERTUBE_CLIENT } },
    contentCheckOk: true,
    racyCheckOk: true
  };
  const res = await fetchWithTimeout("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT2,
      "X-YouTube-Client-Name": "3",
      "X-YouTube-Client-Version": INNERTUBE_CLIENT.clientVersion
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`InnerTube HTTP ${res.status}`);
  return await res.json();
}
async function parse7(urlInput) {
  const url = extractYoutubeUrl(urlInput);
  if (!url) return output4(400, "\u8BF7\u8F93\u5165 YouTube \u94FE\u63A5");
  if (!isAllowedDomain(url, ALLOWED_DOMAINS5)) {
    return output4(400, "\u975E YouTube \u57DF\u540D\u94FE\u63A5");
  }
  const videoId = extractVideoId2(url);
  if (!videoId) return output4(400, "\u65E0\u6CD5\u63D0\u53D6\u89C6\u9891 ID");
  try {
    const player = await fetchPlayer(videoId);
    const status = player.playabilityStatus?.status;
    if (status && status !== "OK") {
      const reason = player.playabilityStatus?.reason || status;
      return output4(403, `\u65E0\u6CD5\u64AD\u653E\uFF1A${reason}`);
    }
    const details = player.videoDetails;
    const streamingData = player.streamingData;
    let streamUrl = pickProgressiveUrl(streamingData);
    let warning = "";
    if (!streamUrl) {
      streamUrl = pickAdaptiveVideoUrl(streamingData);
      if (streamUrl) {
        warning = "\u8BE5\u89C6\u9891\u53EA\u6709\u5206\u79BB\u7684\u97F3\u89C6\u9891\u6D41\uFF0C\u5DF2\u7ED9\u51FA\u6700\u9AD8\u753B\u8D28\u7684\u753B\u9762\u8F68\uFF1A\u53EF\u6B63\u5E38\u89C2\u770B\u4E0E\u4E0B\u8F7D\uFF0C\u4F46\u6CA1\u6709\u58F0\u97F3\u3002";
      }
    }
    if (!streamUrl) {
      return output4(404, "\u672A\u627E\u5230\u53EF\u7528\u7684\u89C6\u9891\u76F4\u94FE\uFF08\u89C6\u9891\u53EF\u80FD\u53D7\u5730\u533A\u3001\u5E74\u9F84\u6216\u4F1A\u5458\u9650\u5236\uFF09");
    }
    const title = String(details?.title || "");
    const author = String(details?.author || "");
    const durationRaw = Number(details?.lengthSeconds);
    const cover = pickCover(details);
    return output4(200, "\u89E3\u6790\u6210\u529F", {
      type: "video",
      title,
      author,
      cover,
      url: streamUrl,
      duration: Number.isFinite(durationRaw) ? durationRaw : null,
      video_id: String(details?.videoId || videoId),
      ...warning ? { message: warning } : {}
    });
  } catch (e) {
    return output4(500, e instanceof Error ? e.message : "\u89E3\u6790\u5931\u8D25");
  }
}

// src/tools/media/x.ts
var UA = DEFAULT_USER_AGENT;
var SYNDICATION_API = "https://cdn.syndication.twimg.com/tweet-result";
var FXTWITTER_API = "https://api.fxtwitter.com/status";
function output5(code, msg, data) {
  return { code, msg, ...data ? { data } : {} };
}
var X_HOST_RE = /https?:\/\/(?:[\w-]+\.)*(?:x\.com|twitter\.com|fxtwitter\.com|fixupx\.com|vxtwitter\.com)\/[^\s"'<>()\[\]]+/i;
var TCO_RE = /https?:\/\/t\.co\/[\w]+/i;
var STATUS_ID_RE = /\/(?:status|statuses)\/(\d{1,25})/i;
var PLAIN_ID_RE = /^(\d{10,25})$/;
function extractStatusId(url) {
  const m = url.match(STATUS_ID_RE);
  return m ? m[1] : null;
}
function extractTweetId(input) {
  const plain = input.trim().match(PLAIN_ID_RE);
  if (plain) return { url: null, id: plain[1] };
  const urlMatch = input.match(X_HOST_RE);
  if (urlMatch) {
    const url = urlMatch[0].replace(/[.,!?;：，。！？]+$/, "");
    return { url, id: extractStatusId(url) };
  }
  const tco = input.match(TCO_RE);
  if (tco) return { url: tco[0], id: null };
  return { url: null, id: null };
}
function syndicationToken(id) {
  return (Number(id) / 1e15 * Math.PI).toString(36).replace(/(0+|\.)/g, "").slice(-3);
}
async function fetchBySyndication(id) {
  if (!proxyConfigured()) return null;
  const headers = { "User-Agent": UA, Accept: "application/json" };
  for (const token of [syndicationToken(id), "a"]) {
    const url = `${SYNDICATION_API}?id=${id}&lang=zh-cn&token=${encodeURIComponent(token)}`;
    try {
      const res = await proxyFetch(url, { headers, timeoutMs: 15e3 });
      if (!res.ok) continue;
      const json = await res.json();
      if (json && typeof json === "object" && (json.text || json.mediaDetails || json.user)) return json;
    } catch {
    }
  }
  return null;
}
function fxFallbackEnabled() {
  const v = process.env.X_FXTWITTER_FALLBACK;
  return !v || !/^(off|false|0|no)$/i.test(v.trim());
}
async function fetchByFxtwitter(id) {
  if (!fxFallbackEnabled()) return null;
  try {
    const res = await fetchWithTimeout(`${FXTWITTER_API}/${id}`, {
      headers: { "User-Agent": UA, Accept: "application/json" }
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json && typeof json === "object" ? json.tweet ?? null : null;
  } catch {
    return null;
  }
}
function decodeHtmlEntities(s) {
  return String(s || "").replace(
    /&(amp|lt|gt|quot|apos|nbsp);|&#(\d+);/g,
    (m, name, num2) => {
      if (name) return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[name] ?? m;
      const code = Number(num2);
      return code > 0 && code < 1114112 ? String.fromCodePoint(code) : m;
    }
  );
}
function cleanText(text, urlEntities, dropUrls) {
  let out = text;
  const map = /* @__PURE__ */ new Map();
  for (const e of urlEntities || []) {
    if (!e.url) continue;
    const expanded = e.expanded_url && !dropUrls.has(e.url) ? e.expanded_url : "";
    map.set(e.url, expanded);
  }
  for (const [short, real] of map) {
    out = out.replaceAll(short, real);
  }
  for (const short of dropUrls) {
    out = out.replaceAll(short, "");
  }
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function collectTags(text, hashtags) {
  const tags = [];
  const push = (t) => {
    const s = String(t || "").trim();
    if (s && !tags.includes(s)) tags.push(s);
  };
  if (Array.isArray(hashtags)) {
    for (const h of hashtags) push(h?.text);
  }
  for (const m of text.matchAll(/(?:^|[\s(（>])#([^\s#.,!?：:，。！？（）()]{1,40})/g)) push(m[1]);
  return tags.slice(0, 20);
}
function firstLineTitle(text) {
  const line = String(text || "").split("\n").map((s) => s.trim()).find(Boolean) || "";
  return line.slice(0, 80);
}
function upgradeImageUrl(url) {
  const u = String(url || "");
  if (!u) return "";
  if (/name=\w+/.test(u)) return u.replace(/name=\w+/, "name=large");
  if (/pbs\.twimg\.com\/media\//.test(u) && !u.includes("format=")) return `${u}?format=jpg&name=large`;
  return u;
}
function mapSyndicationUser(u) {
  return {
    name: String(u?.name || ""),
    screen_name: String(u?.screen_name || ""),
    id: String(u?.id ?? ""),
    avatar: String(u?.avatar_url || u?.profile_image_url_https || "").replace(/_normal/, "_400x400"),
    description: u?.description || void 0,
    location: u?.location || void 0,
    website: u?.website || void 0,
    verified: Boolean(u?.is_blue_verified ?? u?.verification?.verified ?? u?.verified),
    protected: Boolean(u?.protected),
    followers: Number(u?.followers ?? u?.followers_count) || void 0
  };
}
function rankVariant(v) {
  if (Number(v.bitrate) > 0) return Number(v.bitrate);
  const m = String(v.url || "").match(/\/(\d{2,5})x(\d{2,5})\//);
  if (m) return Number(m[1]) * Number(m[2]);
  return 0;
}
function pickMp4(variants) {
  const mp4s = (variants || []).filter((v) => v.url && /video\/mp4/i.test(String(v.content_type)));
  const sorted = [...mp4s].sort((a, b) => rankVariant(b) - rankVariant(a));
  const urls = sorted.map((v) => String(v.url)).filter(Boolean);
  return { best: urls[0] || "", backup: urls.slice(1) };
}
function mapSyndicationTweet(t, id) {
  const media = t.mediaDetails || [];
  const photos = t.photos || [];
  const videoObj = t.video ?? t.videoInfo;
  const entities = t.entities || {};
  const dropUrls = /* @__PURE__ */ new Set();
  const photoImages = [];
  const livePhoto = [];
  let videoUrl = null;
  let videoBackup = [];
  let cover = "";
  let duration = null;
  let hasVideo = false;
  let hasGif = false;
  for (const m of media) {
    const kind = String(m.type || "");
    const thumb = upgradeImageUrl(String(m.media_url_https || ""));
    if (!cover && thumb) cover = thumb;
    if (kind === "photo") {
      if (thumb && !photoImages.includes(thumb)) photoImages.push(thumb);
      continue;
    }
    const variants = m.video_info?.variants;
    const { best, backup } = pickMp4(variants);
    if (!best) continue;
    if (kind === "animated_gif") {
      hasGif = true;
      livePhoto.push({ image: thumb || best, video: best });
    } else if (kind === "video" && !videoUrl) {
      hasVideo = true;
      videoUrl = best;
      videoBackup = backup;
      duration = Number(m.video_info?.duration_millis) > 0 ? Math.round(Number(m.video_info?.duration_millis) / 1e3) : duration;
      if (!cover && thumb) cover = thumb;
    }
  }
  if (!videoUrl && videoObj && Array.isArray(videoObj.variants)) {
    const mp4s = videoObj.variants.filter((v) => v.src && /video\/mp4/i.test(String(v.type))).map((v) => String(v.src)).filter(Boolean);
    if (mp4s.length) {
      const areaOf = (u) => {
        const m = u.match(/\/(\d{2,5})x(\d{2,5})\//);
        return m ? Number(m[1]) * Number(m[2]) : 0;
      };
      mp4s.sort((a, b) => areaOf(b) - areaOf(a));
      videoUrl = mp4s[0];
      videoBackup = mp4s.slice(1);
      hasVideo = true;
      duration = Number(videoObj.durationMs) > 0 ? Math.round(Number(videoObj.durationMs) / 1e3) : duration;
    }
  }
  if (!cover && videoObj?.poster) cover = String(videoObj.poster);
  if (!photoImages.length) {
    for (const p of photos) {
      const u = upgradeImageUrl(String(p.url || ""));
      if (u && !photoImages.includes(u)) photoImages.push(u);
      if (!cover && u) cover = u;
    }
  }
  for (const m of media) {
    if (m.url) dropUrls.add(String(m.url));
  }
  const desc = decodeHtmlEntities(cleanText(String(t.text || ""), entities.urls || [], dropUrls));
  const type = hasVideo ? "video" : hasGif ? "animated" : photoImages.length ? "image" : "unknown";
  const rawQuote = t.quoted_tweet;
  let quote = null;
  if (rawQuote && rawQuote.id_str) {
    const q = mapSyndicationTweet(rawQuote, String(rawQuote.id_str));
    quote = {
      id: String(rawQuote.id_str),
      url: `https://x.com/${q.author.screen_name}/status/${String(rawQuote.id_str)}`,
      text: q.desc || q.title,
      author: q.author,
      images: q.images,
      videoUrl: q.url || q.live_photo[0]?.video || null,
      cover: q.cover || q.images[0] || "",
      duration: q.duration
    };
  }
  return {
    id: String(t.id_str || id),
    type,
    title: firstLineTitle(desc) || `X \u63A8\u6587 ${String(t.id_str || id)}`,
    desc,
    author: mapSyndicationUser(t.user),
    cover,
    url: videoUrl,
    duration,
    video_backup: videoBackup,
    images: photoImages,
    live_photo: livePhoto,
    quote,
    retweet_from: "",
    tags: collectTags(desc, entities.hashtags),
    stats: {
      likes: Number(t.favorite_count) || void 0,
      comments: Number(t.conversation_count) || void 0,
      views: Number(videoObj?.viewCount) > 0 ? Number(videoObj?.viewCount) : void 0
    },
    created_at: String(t.created_at || ""),
    sensitive: Boolean(t.possibly_sensitive)
  };
}
function mapFxAuthor(a) {
  const verification = a?.verification;
  return {
    name: String(a?.name || ""),
    screen_name: String(a?.screen_name || ""),
    id: String(a?.id || ""),
    avatar: String(a?.avatar_url || "").replace(/_normal/, "_400x400"),
    description: a?.description || void 0,
    location: a?.location || void 0,
    website: a?.website?.url || void 0,
    verified: Boolean(verification?.verified),
    protected: Boolean(a?.protected),
    followers: Number(a?.followers) || void 0
  };
}
function mapFxTweet(tweet) {
  const author = mapFxAuthor(tweet.author);
  const media = tweet.media;
  const all = media?.all || [];
  const images = [];
  const livePhoto = [];
  let videoUrl = null;
  let videoBackup = [];
  let cover = "";
  let duration = null;
  let hasVideo = false;
  let hasGif = false;
  for (const m of all) {
    const kind = String(m.type || "");
    if (kind === "photo") {
      const u = upgradeImageUrl(String(m.url || ""));
      if (u && !images.includes(u)) images.push(u);
      if (!cover && u) cover = u;
      continue;
    }
    const thumb = upgradeImageUrl(String(m.thumbnail_url || ""));
    if (!cover && thumb) cover = thumb;
    const mp4 = String(m.url || "");
    if (!mp4) continue;
    if (kind === "gif") {
      hasGif = true;
      livePhoto.push({ image: thumb || mp4, video: mp4 });
    } else {
      if (!hasVideo) {
        hasVideo = true;
        videoUrl = mp4;
      } else if (!videoBackup.includes(mp4) && mp4 !== videoUrl) {
        videoBackup.push(mp4);
      }
      duration = Number(m.duration) > 0 ? Math.round(Number(m.duration) / 1e3) : duration;
    }
  }
  const text = decodeHtmlEntities(String(tweet.text || ""));
  const rawQuote = tweet.quote;
  let quote = null;
  if (rawQuote && rawQuote.id) {
    const q = mapFxTweet(rawQuote);
    quote = {
      id: String(rawQuote.id),
      url: String(rawQuote.url || `https://x.com/${q.author.screen_name}/status/${String(rawQuote.id)}`),
      text: q.desc || q.title,
      author: q.author,
      images: q.images,
      videoUrl: q.url || q.live_photo[0]?.video || null,
      cover: q.cover || q.images[0] || "",
      duration: q.duration
    };
  }
  const statsRaw = tweet.stats || {};
  const count = (...vals) => {
    for (const v of vals) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return void 0;
  };
  const type = hasVideo ? "video" : hasGif ? "animated" : images.length ? "image" : "unknown";
  return {
    id: String(tweet.id || ""),
    type,
    title: firstLineTitle(text) || `X \u63A8\u6587 ${String(tweet.id || "")}`,
    desc: text,
    author,
    cover,
    url: videoUrl,
    duration,
    video_backup: videoBackup,
    images,
    live_photo: livePhoto,
    quote,
    retweet_from: "",
    tags: Array.isArray(tweet.hashtags) ? tweet.hashtags.map((h) => String(h?.text || "")).filter(Boolean) : collectTags(text, []),
    stats: {
      views: count(tweet.views, statsRaw.views),
      likes: count(tweet.likes, statsRaw.likes),
      comments: count(tweet.replies, statsRaw.replies),
      shares: count(tweet.retweets, statsRaw.retweets),
      favorites: count(tweet.bookmarks, statsRaw.bookmarks)
    },
    created_at: String(tweet.created_at || tweet.created_timestamp || ""),
    sensitive: Boolean(tweet.sensitive)
  };
}
async function mergeFxExtras(data, id) {
  const fx = await fetchByFxtwitter(id);
  if (!fx) return;
  const mapped = mapFxTweet(fx);
  for (const key of ["views", "likes", "comments", "shares", "favorites"]) {
    if (data.stats[key] == null && mapped.stats[key] != null) data.stats[key] = mapped.stats[key];
  }
  if (data.author.followers == null) data.author.followers = mapped.author.followers;
  if (!data.quote && mapped.quote) data.quote = mapped.quote;
  if (!data.retweet_from && mapped.retweet_from) data.retweet_from = mapped.retweet_from;
}
function applyFxTweet(fx) {
  const data = mapFxTweet(fx);
  const inner = fx.retweet;
  if (inner) {
    const innerData = mapFxTweet(inner);
    innerData.retweet_from = data.author.screen_name ? `@${data.author.screen_name}` : "";
    return innerData;
  }
  const repostedBy = fx.reposted_by;
  if (repostedBy?.screen_name) data.retweet_from = `@${repostedBy.screen_name}`;
  return data;
}
function promoteQuoteIfBare(data) {
  if (data.type !== "unknown" || !data.quote) return;
  const q = data.quote;
  if (q.videoUrl) {
    data.url = q.videoUrl;
    data.type = "video";
    if (data.duration == null) data.duration = q.duration;
  } else if (q.images.length) {
    data.images = q.images;
    data.type = "image";
  } else {
    return;
  }
  if (!data.cover) data.cover = q.cover || q.images[0] || "";
}
function annotateQuote(data) {
  if (!data.quote) return;
  const q = data.quote;
  const label = q.author.screen_name ? `@${q.author.screen_name}` : q.author.name || "\u672A\u77E5\u7528\u6237";
  const qText = String(q.text || "").slice(0, 120);
  data.desc = `${data.desc ? `${data.desc}
` : ""}\u2198 \u5F15\u7528 ${label}\uFF1A${qText}`.trim();
  if (!data.title) data.title = firstLineTitle(data.desc) || `X \u63A8\u6587 ${data.id}`;
}
async function parse8(urlInput) {
  const raw = String(urlInput || "").trim();
  if (!raw) return output5(400, "\u8BF7\u8F93\u5165 X/Twitter \u94FE\u63A5");
  let { url, id } = extractTweetId(raw);
  if (!id && url && TCO_RE.test(url)) {
    try {
      if (proxyConfigured()) {
        url = await proxyFollowRedirect(url);
      } else {
        const res = await fetchWithTimeout(url, { redirect: "follow", headers: { "User-Agent": UA } });
        url = res.url || url;
      }
      id = url ? extractStatusId(url) : null;
    } catch {
      return output5(400, "t.co \u77ED\u94FE\u89E3\u6790\u5931\u8D25\uFF08\u9700\u8981\u672C\u673A\u4EE3\u7406\u53EF\u7528\uFF0C\u5F53\u524D\u4EE3\u7406\uFF1A" + (proxyConfigured() ? "\u5DF2\u914D\u7F6E" : "\u672A\u914D\u7F6E") + "\uFF09");
    }
  }
  if (!id) return output5(400, `\u65E0\u6CD5\u4ECE\u8F93\u5165\u63D0\u53D6\u63A8\u6587ID\uFF1A${raw.slice(0, 80)}`);
  try {
    let data = null;
    const synd = await fetchBySyndication(id).catch(() => null);
    if (synd) {
      data = mapSyndicationTweet(synd, id);
      await mergeFxExtras(data, id).catch(() => {
      });
    } else {
      const fx = await fetchByFxtwitter(id);
      if (fx) data = applyFxTweet(fx);
    }
    if (!data) {
      return output5(404, "\u89E3\u6790\u5931\u8D25\uFF1A\u5B98\u65B9\u5D4C\u5165\u63A5\u53E3\u4E0E FixTweet API \u5747\u672A\u53D6\u5230\u6570\u636E\uFF08\u63A8\u6587\u53EF\u80FD\u5DF2\u5220\u9664\u6216\u53D7\u4FDD\u62A4\uFF09");
    }
    promoteQuoteIfBare(data);
    annotateQuote(data);
    return output5(200, "\u89E3\u6790\u6210\u529F", data);
  } catch (e) {
    return output5(500, e instanceof Error ? e.message : "\u89E3\u6790\u5931\u8D25");
  }
}

// src/tools/media/parse-media.ts
function emptyResult(partial) {
  return {
    platform: null,
    type: "unknown",
    title: "",
    description: "",
    tags: [],
    stats: {},
    cover: "",
    videoUrl: null,
    images: [],
    liveItems: [],
    ...partial
  };
}
function failedResult(message, platform = null) {
  return emptyResult({ ok: false, platform, message });
}
function detectPlatform(text) {
  const s = String(text || "");
  if (/https?:\/\/b23\.tv\/[a-zA-Z0-9]+/i.test(s) || /https?:\/\/(?:www\.)?bilibili\.com\/video\/BV[a-zA-Z0-9]{10}/i.test(s) || /\bBV[a-zA-Z0-9]{10}\b/i.test(s) || /^\s*av\d{1,12}\s*$/i.test(s) || /^\s*(?:ep|ss)\d{1,10}\s*$/i.test(s) || /https?:\/\/[^\s]*bilibili\.com\/(?:video|bangumi|opus)\/[^\s]*/i.test(s)) {
    return "blbl";
  }
  if (/https?:\/\/v\.douyin\.com\/[\w-]+/i.test(s) || /https?:\/\/(?:www\.)?douyin\.com\//i.test(s)) {
    return "dy";
  }
  if (/https?:\/\/(?:(?:xhslink|xhsurl)\.(?:com|cn)|xhs\.com)\/[^\s\]]+/i.test(s) || /https?:\/\/(?:www\.)?(?:xiaohongshu|rednote)\.com\/[^\s\]]+/i.test(s) || /https?:\/\/(?:(?:xhslink|xhsurl)\.(?:com|cn)|xhs\.com)\//i.test(s)) {
    return "xhs";
  }
  if (/https?:\/\/v\.kuaishou\.com\/[\w-]+/i.test(s) || /https?:\/\/(?:www\.)?kuaishou\.com\//i.test(s)) {
    return "ks";
  }
  if (/https?:\/\/(?:www\.|m\.)?tiktok\.com\//i.test(s) || /https?:\/\/(?:vm|vt|t)\.tiktok\.com\/[\w-]+/i.test(s)) {
    return "tt";
  }
  if (/https?:\/\/youtu\.be\/[\w-]+/i.test(s) || /https?:\/\/(?:www\.|m\.|music\.)?youtube\.com\//i.test(s)) {
    return "yt";
  }
  if (/(?:https?:\/\/)?(?:www\.|m\.)?(?:t\.me|telegram\.me|telegram\.dog)\//i.test(s)) {
    return "tg";
  }
  if (/https?:\/\/(?:[\w-]+\.)*(?:x\.com|twitter\.com|fxtwitter\.com|fixupx\.com|vxtwitter\.com)\//i.test(s) || /https?:\/\/t\.co\/[\w]+/i.test(s)) {
    return "x";
  }
  return null;
}
function asStr(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}
function asStrArr(v) {
  if (!Array.isArray(v)) return [];
  return v.map((x) => asStr(x)).filter(Boolean);
}
function asLiveItems(v, imageKey, videoKey) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const item of v) {
    if (!item || typeof item !== "object") continue;
    const o = item;
    const image = asStr(o[imageKey]);
    const video = asStr(o[videoKey]);
    if (image || video) out.push({ image, video });
  }
  return out;
}
function toMusic(v) {
  if (!v) return void 0;
  if (typeof v === "string") {
    return v.trim() ? { name: "", artist: "", url: toHttps2(v.trim()) } : void 0;
  }
  if (typeof v === "object") {
    const o = v;
    const url = asStr(o.url);
    if (!url) return void 0;
    return { name: asStr(o.name), artist: asStr(o.artist), url: toHttps2(url) };
  }
  return void 0;
}
function asAuthor(v) {
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object") return asStr(v.name);
  return "";
}
function asNum(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : void 0;
}
function distinctDesc(title, desc) {
  const t = title.trim();
  const d = desc.trim();
  if (!d || d === t || d === "\u65E0\u63CF\u8FF0") return "";
  return d;
}
function formatUnixTime(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return void 0;
  const ms = n > 1e12 ? n : n * 1e3;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return void 0;
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function toHttps2(url) {
  return url.startsWith("http://") ? `https://${url.slice("http://".length)}` : url;
}
function upgradeMediaSchemes(r) {
  if (!r.ok) return r;
  return {
    ...r,
    cover: toHttps2(r.cover),
    videoUrl: r.videoUrl ? toHttps2(r.videoUrl) : r.videoUrl,
    images: r.images.map(toHttps2),
    liveItems: r.liveItems.map((it) => ({
      image: toHttps2(it.image),
      video: toHttps2(it.video)
    }))
  };
}
async function parseMedia(text) {
  return upgradeMediaSchemes(await parseMediaInner(text));
}
async function parseMediaInner(text) {
  const input = String(text || "").trim();
  if (!input) {
    return emptyResult({ ok: false, message: "\u8BF7\u8F93\u5165\u94FE\u63A5\u6216\u542B\u94FE\u63A5\u7684\u6587\u672C" });
  }
  const platform = detectPlatform(input);
  if (!platform) {
    return emptyResult({
      ok: false,
      message: "\u672A\u80FD\u8BC6\u522B\u5E73\u53F0\uFF08\u652F\u6301 B\u7AD9 / \u6296\u97F3 / \u5C0F\u7EA2\u4E66 / \u5FEB\u624B / TikTok / YouTube / X\uFF08\u63A8\u7279\uFF09/ Telegram\uFF09"
    });
  }
  try {
    if (platform === "blbl") {
      const r2 = await parse(input);
      if (r2.\u72B6\u6001\u7801 !== 200 || !r2.\u6570\u636E) {
        return emptyResult({
          ok: false,
          platform,
          message: r2.\u6D88\u606F || "\u89E3\u6790\u5931\u8D25"
        });
      }
      const d2 = r2.\u6570\u636E;
      const title2 = asStr(d2.\u89C6\u9891\u6807\u9898);
      const images = asStrArr(d2.\u56FE\u7247);
      const isOpus = images.length > 0 && !asStr(d2.\u89C6\u9891\u94FE\u63A5);
      return {
        ok: true,
        platform,
        type: isOpus ? "image" : "video",
        title: title2,
        author: asStr(d2.UP\u4E3B\u4FE1\u606F?.UP\u4E3B\u540D\u79F0),
        duration: isOpus ? null : asNum(d2.\u89C6\u9891\u65F6\u957F\u79D2) ?? null,
        publishTime: asStr(d2.\u53D1\u5E03\u65F6\u95F4) || void 0,
        sizeText: isOpus ? void 0 : asStr(d2.\u89C6\u9891\u5927\u5C0F) || void 0,
        description: distinctDesc(title2, asStr(d2.\u89C6\u9891\u63CF\u8FF0)),
        tags: asStrArr(d2.\u6807\u7B7E),
        stats: {
          views: asNum(d2.\u64AD\u653E\u6B21\u6570),
          likes: asNum(d2.\u70B9\u8D5E\u6570\u91CF),
          comments: asNum(d2.\u8BC4\u8BBA\u6570\u91CF),
          shares: asNum(d2.\u5206\u4EAB\u6570\u91CF),
          favorites: asNum(d2.\u6536\u85CF\u6570\u91CF),
          coins: asNum(d2.\u6295\u5E01\u6570\u91CF),
          danmaku: asNum(d2.\u5F39\u5E55\u6570\u91CF)
        },
        cover: asStr(d2.\u89C6\u9891\u5C01\u9762),
        videoUrl: isOpus ? null : asStr(d2.\u89C6\u9891\u94FE\u63A5) || null,
        images,
        liveItems: []
      };
    }
    if (platform === "dy") {
      const r2 = await parse2(input);
      if (r2.code !== 200 || !r2.data) {
        return emptyResult({
          ok: false,
          platform,
          message: r2.msg || "\u89E3\u6790\u5931\u8D25"
        });
      }
      const d2 = r2.data;
      const title2 = asStr(d2.title);
      const desc = asStr(d2.desc);
      return {
        ok: true,
        platform,
        type: d2.type || "unknown",
        title: title2,
        author: asAuthor(d2.author) || void 0,
        duration: asNum(d2.duration) ?? null,
        publishTime: formatUnixTime(d2.create_time),
        description: distinctDesc(title2, desc),
        tags: asStrArr(d2.tags),
        stats: {
          views: asNum(d2.stats?.views),
          likes: asNum(d2.stats?.likes),
          comments: asNum(d2.stats?.comments),
          shares: asNum(d2.stats?.shares),
          favorites: asNum(d2.stats?.favorites)
        },
        cover: asStr(d2.cover),
        videoUrl: d2.url ? asStr(d2.url) : null,
        images: asStrArr(d2.images),
        liveItems: asLiveItems(d2.live_photo, "image", "video")
      };
    }
    if (platform === "xhs") {
      const r2 = await parse3(input);
      if (!r2.success || !r2.data) {
        return emptyResult({
          ok: false,
          platform,
          message: ("error" in r2 ? asStr(r2.error) : "") || "\u89E3\u6790\u5931\u8D25"
        });
      }
      const d2 = r2.data;
      const typeRaw = asStr(d2.\u7C7B\u578B);
      const type = typeRaw === "video" || typeRaw === "image" || typeRaw === "live" ? typeRaw : "unknown";
      const title2 = asStr(d2.\u6807\u9898);
      return {
        ok: true,
        platform,
        type,
        title: title2,
        author: asStr(d2.\u4F5C\u8005?.\u540D\u79F0) || void 0,
        description: distinctDesc(title2, asStr(d2.\u63CF\u8FF0)),
        tags: asStrArr(d2.\u6807\u7B7E),
        stats: {
          views: asNum(d2.\u6D4F\u89C8),
          likes: asNum(d2.\u70B9\u8D5E),
          comments: asNum(d2.\u8BC4\u8BBA),
          shares: asNum(d2.\u5206\u4EAB),
          favorites: asNum(d2.\u6536\u85CF)
        },
        cover: asStr(d2.\u5C01\u9762),
        videoUrl: d2.\u89C6\u9891\u94FE\u63A5 ? asStr(d2.\u89C6\u9891\u94FE\u63A5) : null,
        images: asStrArr(d2.\u56FE\u7247),
        liveItems: asLiveItems(d2.\u5B9E\u51B5\u56FE, "\u56FE\u7247", "\u89C6\u9891")
      };
    }
    if (platform === "tt") {
      const r2 = await parse6(input);
      if (r2.code !== 200 || !r2.data) {
        return emptyResult({
          ok: false,
          platform,
          message: r2.msg || "\u89E3\u6790\u5931\u8D25"
        });
      }
      const d2 = r2.data;
      return {
        ok: true,
        platform,
        type: d2.type === "image" ? "image" : "video",
        title: asStr(d2.title),
        author: asStr(d2.author),
        duration: d2.duration ?? null,
        description: "",
        tags: [],
        stats: {},
        cover: asStr(d2.cover),
        videoUrl: d2.type === "video" ? asStr(d2.url) || null : null,
        images: d2.type === "image" ? asStrArr(d2.images) : [],
        liveItems: [],
        // 服务端拿到的是 TikTok CDN 的 Cookie，浏览器不需要原文：
        // 换成一次性引用，下载时由服务端自己换回来（见 createCookieRef）
        ...d2.cookie ? { cookie: createCookieRef(String(d2.cookie)) } : {}
      };
    }
    if (platform === "yt") {
      const r2 = await parse7(input);
      if (r2.code !== 200 || !r2.data) {
        return emptyResult({
          ok: false,
          platform,
          message: r2.msg || "\u89E3\u6790\u5931\u8D25"
        });
      }
      const d2 = r2.data;
      return {
        ok: true,
        platform,
        type: "video",
        title: asStr(d2.title),
        author: asStr(d2.author),
        duration: d2.duration ?? null,
        description: "",
        tags: [],
        stats: {},
        cover: asStr(d2.cover),
        videoUrl: asStr(d2.url) || null,
        images: [],
        liveItems: [],
        // 只有分离流时的提醒（无音轨）由前端展示
        ...d2.message ? { message: asStr(d2.message) } : {}
      };
    }
    if (platform === "tg") {
      const r2 = await parse5(input);
      if (r2.code !== 200 || !r2.data) {
        return emptyResult({
          ok: false,
          platform,
          message: r2.msg || "\u89E3\u6790\u5931\u8D25"
        });
      }
      const d2 = r2.data;
      const title2 = asStr(d2.title);
      return {
        ok: true,
        platform,
        type: d2.type === "image" ? "image" : "video",
        title: title2,
        author: asStr(d2.author) || void 0,
        duration: d2.duration ?? null,
        publishTime: asStr(d2.publishTime) || void 0,
        sizeText: asStr(d2.sizeText) || void 0,
        description: distinctDesc(title2, asStr(d2.description)),
        tags: [],
        stats: {},
        cover: asStr(d2.cover),
        videoUrl: d2.type === "video" ? asStr(d2.url) || null : null,
        images: asStrArr(d2.images),
        liveItems: [],
        // 视频直链失效、一帖多视频等前提由前端展示
        ...d2.message ? { message: asStr(d2.message) } : {}
      };
    }
    if (platform === "x") {
      const r2 = await parse8(input);
      if (r2.code !== 200 || !r2.data) {
        return emptyResult({
          ok: false,
          platform,
          message: r2.msg || "\u89E3\u6790\u5931\u8D25"
        });
      }
      const d2 = r2.data;
      const title2 = asStr(d2.title);
      const desc = d2.retweet_from ? `\u{1F501} \u8F6C\u63A8\u81EA ${d2.retweet_from}\uFF1A${asStr(d2.desc)}` : asStr(d2.desc);
      return {
        ok: true,
        platform,
        type: d2.type,
        title: title2,
        author: asAuthor(d2.author) || asStr(d2.author?.screen_name),
        duration: d2.duration ?? null,
        description: distinctDesc(title2, desc),
        tags: asStrArr(d2.tags),
        stats: {
          views: asNum(d2.stats?.views),
          likes: asNum(d2.stats?.likes),
          comments: asNum(d2.stats?.comments),
          shares: asNum(d2.stats?.shares),
          favorites: asNum(d2.stats?.favorites)
        },
        cover: asStr(d2.cover),
        videoUrl: d2.url ? asStr(d2.url) : null,
        images: asStrArr(d2.images),
        liveItems: asLiveItems(d2.live_photo, "image", "video")
      };
    }
    const r = await parse4(input);
    if (r.code !== 200 || !r.data) {
      return emptyResult({
        ok: false,
        platform,
        message: r.msg || "\u89E3\u6790\u5931\u8D25"
      });
    }
    const d = r.data;
    const title = asStr(d.title);
    return {
      ok: true,
      platform,
      type: d.type === "image" ? "image" : "video",
      title,
      author: asAuthor(d.author) || void 0,
      publishTime: formatUnixTime(d.time),
      description: "",
      tags: asStrArr(d.tags),
      stats: {
        views: asNum(d.view),
        likes: asNum(d.like),
        comments: asNum(d.comment),
        shares: asNum(d.share)
      },
      cover: asStr(d.cover),
      videoUrl: d.type === "video" ? asStr(d.url) || null : null,
      images: d.type === "image" ? asStrArr(d.images).length ? asStrArr(d.images) : [asStr(d.url)].filter(Boolean) : asStrArr(d.images),
      // 动静态混搭：图集里夹的视频轨
      liveItems: asLiveItems(d.liveItems, "image", "video"),
      ...toMusic(d.music) ? { music: toMusic(d.music) } : {}
    };
  } catch (e) {
    return emptyResult({
      ok: false,
      platform,
      message: e instanceof Error ? e.message : String(e)
    });
  }
}
export {
  detectPlatform,
  failedResult,
  parseMedia
};
