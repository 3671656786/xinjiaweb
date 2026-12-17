// lib/media/upload-video.mjs —— 3.4.3：视频"带 Referer 下载 + 官方分片上传"
// 背景：解析出的 CDN 直链交给腾讯服务器下载会因防盗链 403。官方文档明确：
//   URL 上传失败时可先下载到本地再传；二进制直传上限 5M，超过需分片上传。
// 官方流程：upload_prepare → 逐片 PUT 预签名 URL → upload_part_finish → 带 upload_id 调 /files 合并。
// 文档依据：
//   https://bot.qq.com/wiki/develop/api-v2/server-inter/message/rich-media.html
//   https://bot.qq.com/wiki/develop/api-v2/autogen/api/v2_users_user_id_upload_prepare.post.html
//   https://bot.qq.com/wiki/develop/api-v2/autogen/api/v2_groups_group_id_upload_part_finish.post.html
import crypto from "node:crypto";
import { S } from "./../core/base.mjs?v=v1797484926765";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const 二进制直传上限 = 5 * 1024 * 1024;   // 官方：file_data 直传上限 5M
const 硬上限 = 200 * 1024 * 1024;          // 官方：视频硬限制 200M
const 下载超时 = 60000;   // 3.4.5：40MB 在 50M 下行几秒完成；60s 仍卡说明异常，快速失败给玩家反馈

/* 按平台/域名给出防盗链 Referer（移植宿主 media-proxy-download.ts 的规则） */
export function refererFor(url, platform) {
  const p = String(platform || "").toLowerCase();
  const host = (() => { try { return new URL(url).hostname.toLowerCase(); } catch (e) { return ""; } })();
  if (p === "dy" || /douyin|iesdouyin|byteimg|snssdk|amemv/i.test(host)) return "https://www.douyin.com/";
  if (p === "blbl" || /bili|hdslb/i.test(host)) return "https://www.bilibili.com/";
  if (p === "xhs" || /xiaohongshu|xhscdn|xhs/i.test(host)) return /rednote/i.test(host) ? "https://www.rednote.com/" : "https://www.xiaohongshu.com/";
  if (p === "ks" || /kuaishou|kwimgs|yximgs|gifshow/i.test(host)) return "https://www.kuaishou.com/";
  if (p === "tt" || /tiktok|ibyteimg/i.test(host)) return "https://www.tiktok.com/";
  if (p === "yt" || /youtube|ytimg|googlevideo/i.test(host)) return "https://www.youtube.com/";
  if (p === "x" || /twimg|x\.com/i.test(host)) return "https://x.com/";
  return "https://www.bilibili.com/";
}

// 3.4.4：服务器带宽 上行20M/下行50M，40MB 视频上传约十几秒，可接受。
// 官方视频软限制 30MB（超过降级为"文件"发送，不是不能传），硬限制 200MB 才是闸门。
// 直链 403 时玩家点链接也打不开，必须上传，所以阈值放到硬限制 200MB。
export const 上传体积上限 = 200 * 1024 * 1024;

/* HEAD 预检视频体积（拿不到就返回 -1，表示未知，仍尝试上传） */
export async function 预检体积(url, platform) {
  const ref = refererFor(url, platform);
  try {
    const res = await fetch(url, {
      method: "HEAD", redirect: "follow",
      headers: { "User-Agent": UA, Referer: ref, Origin: ref.replace(/\/$/, "") },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) return -1;
    const n = Number(res.headers && res.headers.get("content-length"));
    return Number.isFinite(n) && n > 0 ? n : -1;
  } catch (e) { return -1; }
}

/* 带 Referer 下载到 Buffer（内存），避免落盘被重载覆盖 */
export async function 下载视频(url, platform) {
  if (!/^https?:\/\//i.test(S(url))) throw new Error("视频地址不是 http(s)");
  const 主Referer = refererFor(url, platform);
  // 3.4.4：CDN 防盗链可能因 Referer 策略不同拒绝，依次尝试多个来源头
  const 候选 = [主Referer, "https://www.bilibili.com/", "https://www.douyin.com/", ""];
  let 最后错误 = "";
  for (const ref of 候选) {
    try {
      const headers = { "User-Agent": UA, Accept: "video/*,*/*;q=0.8" };
      if (ref) { headers.Referer = ref; headers.Origin = ref.replace(/\/$/, ""); }
      const res = await fetch(url, { method: "GET", redirect: "follow", headers, signal: AbortSignal.timeout(下载超时) });
      if (!res.ok) { 最后错误 = "HTTP " + res.status + "（Referer=" + (ref || "无") + "）"; continue; }
      const len = Number(res.headers && res.headers.get("content-length")) || 0;
      if (len > 硬上限) throw new Error("视频超过 200MB 官方上限，无法发送");
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length) { 最后错误 = "下载内容为空"; continue; }
      if (buf.length > 硬上限) throw new Error("视频超过 200MB 官方上限，无法发送");
      return { buf, referer: ref };
    } catch (e) {
      // 超上限是确定性错误，不重试
      if (/超过 200MB/.test(e && e.message ? e.message : "")) throw e;
      最后错误 = (e && e.message ? e.message : String(e)) + "（Referer=" + (ref || "无") + "）";
    }
  }
  throw new Error("下载视频失败：" + 最后错误.slice(0, 160));
}
function 校验值(buf) {
  return {
    md5: crypto.createHash("md5").update(buf).digest("hex"),
    sha1: crypto.createHash("sha1").update(buf).digest("hex"),
    md5_10m: crypto.createHash("md5").update(buf.subarray(0, 10002432)).digest("hex")
  };
}

function 上传路径(t, 后缀) {
  if (t.scope === "group") {
    if (!t.group_openid) throw new Error("缺少 group_openid");
    return "/v2/groups/" + t.group_openid + "/" + 后缀;
  }
  if (!t.user_openid) throw new Error("缺少 user_openid");
  return "/v2/users/" + t.user_openid + "/" + 后缀;
}

async function 调官方(ctx, path, body) {
  return ctx.actions.call(path, body, ctx.adapterName);
}

/* 小文件：二进制直传（file_data base64），返回 file_info */
async function 直传(ctx, t, buf, 名) {
  const up = await 调官方(ctx, 上传路径(t, "files"), {
    file_type: 2,
    srv_send_msg: false,
    file_name: 名,
    file_data: buf.toString("base64")
  });
  const info = S(up && up.file_info);
  if (!info) throw new Error("二进制直传未返回 file_info");
  return info;
}

/* 大文件：官方分片上传 */
async function 分片上传(ctx, t, buf, 名, 日志) {
  const h = 校验值(buf);
  const 准备 = await 调官方(ctx, 上传路径(t, "upload_prepare"), {
    file_type: 2,
    file_size: String(buf.length),
    file_name: 名,
    md5: h.md5,
    sha1: h.sha1,
    md5_10m: h.md5_10m
  });
  const uploadId = S(准备 && 准备.upload_id);
  const parts = (准备 && Array.isArray(准备.parts) && 准备.parts) || [];
  if (!uploadId || !parts.length) throw new Error("预上传未返回 upload_id / 分片信息");

  // 服务端下发的 block_size 仅作兜底；缺省用 5MB
  const 块大小 = Math.max(1, Number(准备.block_size) || 5 * 1024 * 1024);
  // 3.4.7：按 parts 顺序累加偏移定位，不用 idx * 顶层 block_size。
  // 官方每个 part 自带 block_size，顶层值可能不是单片大小；用乘法会让第 2 片起点越界切出空片
  // （实测报错「分片 1 信息不完整」）。
  let 偏移 = 0;
  for (const part of parts) {
    const idx = Number(part && part.index) || 0;
    const 声明大小 = Number(part && part.block_size) || 0;
    let 本片大小 = 声明大小 > 0 ? 声明大小 : Math.min(块大小, buf.length - 偏移);
    if (偏移 + 本片大小 > buf.length) 本片大小 = buf.length - 偏移;  // 末片不能超过剩余
    const 片 = buf.subarray(偏移, 偏移 + 本片大小);
    偏移 += 本片大小;
    const url = S(part && (part.presigned_url || part.url || part.upload_url));
    if (!url || !片.length) {
      const 详情 = JSON.stringify({ idx, 声明大小, 本片大小, 偏移, 总长: buf.length, 顶层块: 块大小, 有URL: !!url }).slice(0, 220);
      throw new Error("分片 " + idx + " 信息不完整：" + 详情);
    }
    // 预签名 URL 是裸 PUT，不经 ctx.actions.call（官方明确）
    const put = await fetch(url, { method: "PUT", body: 片, headers: { "Content-Type": "application/octet-stream" }, signal: AbortSignal.timeout(90000) });
    if (!put.ok) throw new Error("分片 " + idx + " PUT 失败 HTTP " + put.status);
    await 调官方(ctx, 上传路径(t, "upload_part_finish"), {
      upload_id: uploadId,
      part_index: idx,
      block_size: String(片.length),
      md5: crypto.createHash("md5").update(片).digest("hex")
    });
    if (日志) 日志("分片 " + (idx + 1) + "/" + parts.length + " 已上传");
  }
  // 合并：带 upload_id 调同一个 files 接口
  const up = await 调官方(ctx, 上传路径(t, "files"), {
    file_type: 2,
    srv_send_msg: false,
    file_name: 名,
    upload_id: uploadId
  });
  const info = S(up && up.file_info);
  if (!info) throw new Error("分片合并未返回 file_info");
  return info;
}

/**
 * 发送视频主入口：下载 → 按大小直传/分片 → 返回 file_info
 * @returns {Promise<string>} file_info（交给 sendMedia 用 msg_type=7 发送）
 */
export async function 上传视频取信息(ctx, t, url, platform, 日志) {
  const { buf } = await 下载视频(url, platform);
  const 名 = (url.match(/\/([^/?]+\.mp4)/i) || [])[1] || "video.mp4";
  if (buf.length <= 二进制直传上限) return await 直传(ctx, t, buf, 名);
  return await 分片上传(ctx, t, buf, 名, 日志);
}

export default 上传视频取信息;
