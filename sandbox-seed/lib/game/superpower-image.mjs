// lib/game/superpower-image.mjs —— 3.5.4：今日超能力图片（Sharp 叠字到背景图）
// 背景：data/默认资源/superpower_image/*.png|jpg（非文本，进数据包）；无 Sharp / 缺图 → null 降级文字。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { S } from "./../core/base.mjs?v=v1797591139340";
import { 取Sharp, escXml, 运势字体 } from "./../ui/card.mjs?v=v1797591139340";

const 自身目录 = path.dirname(fileURLToPath(import.meta.url));
const 插件根 = path.resolve(自身目录, "..", "..");

export function 列出超能力背景(ctx) {
  const 候选 = [];
  const 插件路径 = S(ctx && ctx.pluginPath);
  if (插件路径) 候选.push(path.join(插件路径, "data", "默认资源", "superpower_image"));
  候选.push(path.join(插件根, "data", "默认资源", "superpower_image"));
  for (const dir of 候选) {
    try {
      if (!dir || !fs.existsSync(dir)) continue;
      const 图 = fs.readdirSync(dir).filter((n) => /\.(png|jpe?g|webp)$/i.test(n)).sort().map((n) => path.join(dir, n));
      if (图.length) return 图;
    } catch (e) { /* next */ }
  }
  return [];
}

/** 超能力卡 SVG：问题 / 但是 / 投票数 */
export function 超能力卡SVG(w, h, 数) {
  const 粉 = "#a78bfa";
  const pad = Math.round(w * 0.06);
  const 卡宽 = w - pad * 2;
  const 行集 = [];
  const 断行 = (文本, 字数) => {
    const s = String(文本 || "");
    const n = Math.max(1, Math.ceil(s.length / 字数));
    return Array.from({ length: n }, (_, i) => s.slice(i * 字数, i * 字数 + 字数));
  };
  for (const x of 断行("假如 " + S(数.问题), 22)) 行集.push([x, "body"]);
  行集.push(["", "sep"]);
  for (const x of 断行("但是 " + S(数.结果), 22)) 行集.push([x, "good"]);
  行集.push(["", "sep"]);
  行集.push(["已有 " + Number(数.按下 || 0) + " 人按下 · " + Number(数.不按 || 0) + " 人不按", "foot"]);
  if (数.编号) 行集.push(["编号 #" + 数.编号 + " / " + (数.题库总数 || "?"), "foot"]);
  let 单位 = 0;
  for (const [, 型] of 行集) 单位 += (型 === "sep" ? 0.35 : 型 === "foot" ? 0.7 : 0.9);
  const 标题带 = 1.5, 需求 = 标题带 + 单位 + 0.6;
  const 上限 = h - pad;
  let 行高 = Math.round(h * 0.05);
  if (行高 * 需求 > 上限) 行高 = Math.max(14, Math.floor(上限 / 需求));
  const 卡高 = Math.min(上限, Math.round(行高 * 需求));
  const 卡Y = h - 卡高 - Math.round(pad * 0.5);
  const 左 = pad + Math.round(pad * 0.4);
  const p = [];
  p.push('<rect x="' + pad + '" y="' + 卡Y + '" width="' + 卡宽 + '" height="' + 卡高 + '" rx="26" ry="26" fill="rgba(10,8,26,0.82)" stroke="rgba(167,139,250,0.35)" stroke-width="1"/>');
  p.push('<text x="' + 左 + '" y="' + (卡Y + 行高 * 0.95) + '" font-family="' + 运势字体 + '" font-size="' + Math.round(行高 * 0.68) + '" font-weight="700" fill="#ffffff">🔮 今日超能力</text>');
  let y = 卡Y + 行高 * 1.7;
  for (const [文本, 型] of 行集) {
    if (型 === "sep") { y += 行高 * 0.35; continue; }
    const 色 = 型 === "good" ? 粉 : 型 === "foot" ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.95)";
    const 尺寸 = 型 === "foot" ? 0.4 : 0.5;
    p.push('<text x="' + 左 + '" y="' + y + '" font-family="' + 运势字体 + '" font-size="' + Math.round(行高 * 尺寸) + '" fill="' + 色 + '">' + escXml(文本) + '</text>');
    y += 行高 * (型 === "foot" ? 0.7 : 0.9);
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' + p.join("\n") + '</svg>';
}

/** 渲染 → base64 PNG；失败返回 null */
export async function 渲染超能力图(ctx, 数) {
  const sharp = await 取Sharp(ctx);
  if (!sharp) return null;
  const 图列 = 列出超能力背景(ctx);
  if (!图列.length) return null;
  const w = 720, h = 1280;
  try {
    const 底图 = 图列[Math.floor(Math.random() * 图列.length)];
    const 层 = await sharp(fs.readFileSync(底图)).resize(w, h, { fit: "cover", position: "centre" }).ensureAlpha().png().toBuffer();
    const 叠 = await sharp(Buffer.from(超能力卡SVG(w, h, 数 || {}))).png().toBuffer();
    const out = await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: 层, top: 0, left: 0 }, { input: 叠, top: 0, left: 0 }]).png().toBuffer();
    return out.toString("base64");
  } catch (e) {
    if (ctx.logger && ctx.logger.warn) ctx.logger.warn("[xjyl] 超能力图渲染失败:", e && e.message ? e.message : String(e));
    return null;
  }
}
