// lib/media/host-adapter.mjs —— 3.4.2：宿主同款解析引擎适配层
// 直接复用宿主 src/tools/media 编译产物（lib/media/host/engine.js），把归一化结果
// 转成插件 parseCmd 期望的字段。宿主引擎失败时由 parse.mjs 回退到旧实现。
const S = (v) => (v === undefined || v === null ? "" : String(v));

let enginePromise = null;
async function 引擎() {
  if (!enginePromise) {
    enginePromise = import("./host/engine.js").catch((e) => {
      enginePromise = null;
      throw e;
    });
  }
  return enginePromise;
}

// 宿主平台 → 插件平台（插件多一个 pan，宿主没有）
const 平台映射 = { blbl: "blbl", dy: "dy", xhs: "xhs", ks: "ks", tt: "tt", yt: "yt", x: "x", tg: "tg" };

/* 调用宿主引擎解析。返回 null 表示宿主引擎不可用/不支持，走旧逻辑兜底。 */
export async function 宿主解析(text) {
  const mod = await 引擎();
  if (!mod || typeof mod.parseMedia !== "function") return null;
  const r = await mod.parseMedia(S(text));
  if (!r) return null;
  const platform = 平台映射[r.platform] || (r.ok ? "" : r.platform || "");
  if (!r.ok) {
    return {
      ok: false, platform,
      message: S(r.message) || "宿主解析引擎未能解析该链接",
      type: "", title: "", author: "", cover: "", videoUrl: "", images: [], description: "", duration: null,
      stats: r.stats || {}
    };
  }
  const 图 = Array.isArray(r.images) ? r.images.filter((x) => /^https?:\/\//i.test(S(x))) : [];
  const 直链 = /^https?:\/\//i.test(S(r.videoUrl)) ? S(r.videoUrl) : "";
  return {
    ok: true,
    platform,
    type: S(r.type) === "image" || (图.length && !直链) ? "image" : (S(r.type) || (直链 ? "video" : "")),
    title: S(r.title).slice(0, 120),
    author: S(r.author),
    cover: /^https?:\/\//i.test(S(r.cover)) ? S(r.cover) : (图[0] || ""),
    videoUrl: 直链,
    images: 图,
    description: S(r.description).slice(0, 200),
    duration: r.duration === null || r.duration === undefined ? null : (typeof r.duration === "number" ? r.duration : S(r.duration)),
    stats: r.stats || {},
    publishTime: S(r.publishTime) || undefined,
    sizeText: S(r.sizeText) || undefined,
    tags: Array.isArray(r.tags) ? r.tags.slice(0, 10) : [],
    liveItems: Array.isArray(r.liveItems) ? r.liveItems : [],
    music: r.music || undefined
  };
}

export default 宿主解析;
