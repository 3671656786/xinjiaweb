// lib/content/banned-words.mjs —— 3.4.14：让 data/默认资源/text/违禁昵称.json 真正发挥作用
// 词库放在 data 里、玩家可自行编辑；代码每次读取，改完下次改名即时生效。
// 文件缺失 / 损坏时回退到内置最小集，绝不因资源问题让改名崩掉。
import fs from "node:fs";
import { S } from "./../core/base.mjs?v=v1797591139340";
import { 解析插件相对路径 } from "./../core/qq.mjs?v=v1797591139340";

const 内置保留名 = ["未设置", "管理员", "系统", "官方", "客服", "机器人", "bot", "admin", "root"];

function 读词库(ctx) {
  try {
    const p = 解析插件相对路径(ctx, "默认资源/text/违禁昵称.json");
    if (!p || !fs.existsSync(p)) return null;
    const o = JSON.parse(fs.readFileSync(p, "utf8"));
    if (!o || typeof o !== "object") return null;
    const 词 = [];
    for (const [类, v] of Object.entries(o)) {
      if (类 === "说明" || !Array.isArray(v)) continue;
      for (const w of v) if (S(w)) 词.push({ 类, 词: S(w) });
    }
    return 词.length ? 词 : null;
  } catch (e) { return null; }
}

/** 返回命中的 {类, 词}，未命中返回 null */
export function 检查昵称(ctx, 昵称) {
  const nm = S(昵称).trim();
  if (!nm) return { 类: "格式", 词: "空昵称" };
  const 词库 = 读词库(ctx) || 内置保留名.map((w) => ({ 类: "保留名", 词: w }));
  const lower = nm.toLowerCase();
  for (const item of 词库) {
    const w = item.词.toLowerCase();
    if (w && lower.includes(w)) return item;
  }
  return null;
}

/** 供面板显示词库规模 */
export function 词库规模(ctx) {
  const 词库 = 读词库(ctx);
  return 词库 ? 词库.length : 内置保留名.length;
}
