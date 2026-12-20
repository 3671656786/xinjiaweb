const DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/103.0.0.0 Safari/537.36";
async function fetchText(url, init = {}, userAgent = DEFAULT_USER_AGENT) {
  const headers = new Headers(init.headers);
  if (!headers.has("User-Agent")) {
    headers.set("User-Agent", userAgent);
  }
  const res = await fetch(url, {
    ...init,
    headers,
    redirect: init.redirect ?? "follow"
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.text();
}
async function followRedirect(url, userAgent = DEFAULT_USER_AGENT) {
  const res = await fetch(url, {
    method: "GET",
    redirect: "follow",
    headers: { "User-Agent": userAgent }
  });
  return res.url || url;
}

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
/* 3.3.42：B站图文动态（opus）解析 —— 纯新增，仅当 BV 视频路线失败时兜底。
 * 官方 web 动态详情接口：/x/polymer/web-dynamic/v1/detail?id=<opus_id>
 * 返回 data.item.modules.module_content.modules[]，图片在 paragraph.image.images[]。 */
async function parseOpus(lq) {
  if (!lq || typeof lq !== "string") return { 状态码: 403, 消息: "参数lq为空", 数据: null };
  const m = lq.match(/(?:bilibili\.com|bilibili\.cn)\/opus\/(\d+)/i) || lq.match(/[?&]opus_id=(\d+)/i);
  if (!m) return { 状态码: 403, 消息: "未找到B站图文动态ID", 数据: null };
  const id = m[1];
  try {
    const raw = await fetchText(
      `https://api.bilibili.com/x/polymer/web-dynamic/v1/detail?timezone_offset=-480&id=${id}`,
      { headers: { Referer: "https://www.bilibili.com/" } }, DEFAULT_USER_AGENT
    );
    const j = JSON.parse(raw);
    if (j.code !== 0 || !j.data || !j.data.item) return { 状态码: 403, 消息: "获取图文动态失败", 数据: null };
    const item = j.data.item;
    const mods = item.modules || {};
    const author = mods.module_author || {};
    const content = mods.module_content || {};
    const 图片 = [];
    const 段落列表 = (content.modules || []).reduce((out, mo) => out.concat((mo && mo.paragraphs) || []), []);
    for (const para of 段落列表) {
      const imgs = (para && para.image && para.image.images) || [];
      for (const im of imgs) { const u = S(im && (im.src || im.url || (im.original && im.original.url))); if (/^https?:\/\//i.test(u) && 图片.indexOf(u) < 0) 图片.push(u); }
    }
    if (!图片.length) return { 状态码: 403, 消息: "图文动态无图片", 数据: null };
    const 标题 = (() => {
      for (const para of 段落列表) { const t = S(para && para.text); if (t.trim()) return t.trim().slice(0, 120); }
      return "B站图文动态";
    })();
    const 数据 = {
      视频标题: 标题, 视频封面: 图片[0], 视频描述: 标题, 视频链接: "",
      图片: 图片, 发布时间: 作者时间(author.pub_ts), 播放次数: 0, 点赞数量: 0, 投币数量: 0,
      UP主信息: { UP主ID: author.mid || 0, UP主名称: S(author.name), UP主头像: S(author.face) }
    };
    return { 状态码: 200, 消息: "获取成功", 数据 };
  } catch (e) { return { 状态码: 403, 消息: "图文动态解析异常：" + (e && e.message ? e.message : String(e)), 数据: null }; }
}
function 作者时间(ts) { const n = Number(ts); return n > 0 ? formatPubDate(n) : "未知"; }
function S(v) { return v === undefined || v === null ? "" : String(v); }

async function parse(lq) {
  const 原始链接 = lq.trim();
  if (!原始链接) {
    return { 状态码: 403, 消息: "参数lq为空", 数据: null };
  }
  const 短链接匹配 = 原始链接.match(/https?:\/\/b23\.tv\/[a-zA-Z0-9]{7}/i);
  const BV号匹配 = 原始链接.match(/BV[a-zA-Z0-9]{10}/i);
  let BV号 = null;
  if (短链接匹配) {
    const 跳转后链接 = await followRedirect(短链接匹配[0], DEFAULT_USER_AGENT);
    const 跳转BV号匹配 = 跳转后链接.match(/BV[a-zA-Z0-9]{10}/i);
    BV号 = 跳转BV号匹配?.[0] ?? BV号匹配?.[0] ?? null;
  } else {
    BV号 = BV号匹配?.[0] ?? null;
  }
  if (!BV号) {
    return { 状态码: 403, 消息: "未找到b23.tv短链接或BV号", 数据: null };
  }
  const 视频信息Raw = await fetchText(
    `https://api.bilibili.com/x/web-interface/wbi/view?bvid=${BV号}`,
    {},
    DEFAULT_USER_AGENT
  );
  const 视频信息 = JSON.parse(视频信息Raw);
  if (视频信息.code !== 0 || !视频信息.data) {
    return { 状态码: 403, 消息: "获取视频信息失败", 数据: null };
  }
  const cid = 视频信息.data.cid;
  const 播放信息Raw = await fetchText(
    `https://api.bilibili.com/x/player/wbi/playurl?gaia_source=view-card&fnval=4048&platform=html5&bvid=${BV号}&cid=${cid}`,
    {},
    DEFAULT_USER_AGENT
  );
  const 播放信息 = JSON.parse(播放信息Raw);
  if (播放信息.code !== 0 || !播放信息.data?.durl?.[0]?.url) {
    return { 状态码: 403, 消息: "获取播放地址失败", 数据: null };
  }
  const durl = 播放信息.data.durl[0];
  let 视频时长 = 0;
  let 视频大小 = 0;
  if (durl.length != null) {
    视频时长 = Math.round(durl.length / 1e3);
  }
  if (durl.size != null) {
    视频大小 = Math.round(durl.size / (1024 * 1024) * 100) / 100;
  }
  const stat = 视频信息.data.stat ?? {};
  const 数据 = {
    视频标题: 视频信息.data.title ?? "",
    视频封面: 视频信息.data.pic ?? "",
    发布时间: 视频信息.data.pubdate ? formatPubDate(视频信息.data.pubdate) : "未知",
    视频描述: 视频信息.data.desc ?? "无描述",
    视频链接: (durl.url ?? "").replace(/\\/g, ""),
    视频时长: formatDuration(视频时长),
    视频大小: `${视频大小}MB`,
    播放次数: stat.view ?? 0,
    弹幕数量: stat.danmaku ?? 0,
    点赞数量: stat.like ?? 0,
    投币数量: stat.coin ?? 0,
    收藏数量: stat.favorite ?? 0,
    分享数量: stat.share ?? 0,
    评论数量: stat.reply ?? 0
  };
  if (视频信息.data.owner?.mid != null) {
    数据.UP主信息 = {
      UP主ID: 视频信息.data.owner.mid,
      UP主名称: 视频信息.data.owner.name ?? "",
      UP主头像: 视频信息.data.owner.face ?? ""
    };
  }
  return { 状态码: 200, 消息: "获取成功", 数据 };
}
const blbl = { parse, parseOpus };

export { blbl as default, parse, parseOpus };
